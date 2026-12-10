// Spike: generate a Vital preset by editing the state JSON and writing it back via vst_chunk. node preset.mjs
import { call, toUnc } from './client.mjs';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const repo = '/home/cristian-pc/proyectos/reaper_copilot/RCA';
const ws = `${repo}/workspace/spike-midi-vital`;
const py = `${repo}/python/analysis/.venv/bin/python`;
const T = { track: 0, fx: 0 };
const params = async (re) => (await call('fx_params', T)).result.params.filter((p) => re.test(p.name)).map((p) => `${p.i}:${p.name}=${p.text}`);
const peaks = (wav) => execFileSync(py, ['-I', '-c', `
import sys, numpy as np, soundfile as sf
y, sr = sf.read(sys.argv[1]); y = y.mean(axis=1)
seg = y[int(0.05*sr):int(0.45*sr)] * np.hanning(int(0.4*sr))
f = np.fft.rfftfreq(len(seg), 1/sr); m = np.abs(np.fft.rfft(seg))
out = []
for i in np.argsort(m)[::-1]:
    if all(abs(f[i]-p) > 10 for p in out): out.append(f[i])
    if len(out) == 3: break
print(sorted(round(float(p), 1) for p in out))`, wav]).toString().trim();
const render = async (name) => {
  const st = (await call('set_tempo', { bpm: 120 })).result;
  await call('render_selection', { guid: st.tracks[0].items[0].guid, dir: toUnc(ws), name }, 60000);
  return `${ws}/${name}.wav`;
};

const b64 = (await call('fx_named', { ...T, keys: ['vst_chunk'] })).result.vst_chunk;
const preset = JSON.parse(Buffer.from(b64, 'base64').toString('utf8').replace(/\0$/, ''));
writeFileSync('out/vital-init.json', JSON.stringify(preset, null, 1));
const s = preset.settings;
console.log('top keys', Object.keys(preset), 'settings', Object.keys(s).length, 'state bytes', b64.length);
console.log('osc_1_transpose', s.osc_1_transpose, 'osc_1_on', s.osc_1_on, 'filter_1_on', s.filter_1_on, 'wavetables', s.wavetables?.length);
console.log('before', await params(/^Oscillator 1 (Transpose|Switch)/));
const before = await render(`vital-init-${Date.now()}`);
console.log('peaks before', peaks(before));

preset.preset_name = 'spike-octave-up';
s.osc_1_transpose = 12;
const t0 = performance.now();
const set = await call('fx_named_set', { ...T, key: 'vst_chunk', value: Buffer.from(JSON.stringify(preset) + '\0').toString('base64') });
console.log('set', JSON.stringify(set.result ?? set.error), 'roundTrip ms', Math.round(performance.now() - t0));
console.log('after', await params(/^Oscillator 1 (Transpose|Switch)/));
const back = JSON.parse(Buffer.from((await call('fx_named', { ...T, keys: ['vst_chunk'] })).result.vst_chunk, 'base64').toString('utf8').replace(/\0$/, ''));
console.log('readback preset_name', back.preset_name, 'osc_1_transpose', back.settings.osc_1_transpose);
const after = await render(`vital-octave-${Date.now()}`);
console.log('peaks after', peaks(after));

await call('undo'); // the render's set_tempo
const u = await call('undo');
console.log('undo', u.result?.undone, 'transpose now', await params(/^Oscillator 1 Transpose/));

// Spike part A: MIDI item + ReaSynth, render, analyze. node run-a.mjs [synthName]
import { call, toUnc } from './client.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const synth = process.argv[2] ?? 'ReaSynth';
const repo = '/home/cristian-pc/proyectos/reaper_copilot/RCA';
const ws = `${repo}/workspace/spike-midi-vital`;
mkdirSync(ws, { recursive: true });
const py = `${repo}/python/analysis/.venv/bin/python`;
const must = (r, label) => { if (!r.ok) { console.log(label, JSON.stringify(r)); process.exit(1); } return r.result; };
const show = (label, v) => console.log(`${label}:`, JSON.stringify(v));
const short = (ps) => ps?.map((p) => `${p.i}:${p.name}=${p.text}`);

show('ping', must(await call('ping'), 'ping'));
must(await call('new_tab'), 'new_tab');
must(await call('set_tempo', { bpm: 120 }), 'tempo');
show('installed synth', must(await call('installed_fx', { filter: synth }), 'installed').matches);

// 4 bars at 120: C minor arpeggio on every beat + C2 bass per bar. Expect 8 s, 120 BPM, C minor.
const arp = [60, 63, 67, 72];
const notes = [];
for (let b = 0; b < 16; b++) notes.push({ beat: b, len: 0.9, pitch: arp[b % 4], vel: 100 });
for (let bar = 0; bar < 4; bar++) notes.push({ beat: bar * 4, len: 4, pitch: 48, vel: 90 });
const m = must(await call('midi_new', { name: 'arp', beats: 16, notes }), 'midi_new');
show('midi_new', m);
const back = must(await call('midi_notes', { guid: m.item.guid }), 'midi_notes').notes;
show('readback first 3', back.slice(0, 3));
show('readback ok', back.length === notes.length);

const fx = must(await call('fx_add', { track: m.track, name: synth }), 'fx_add');
console.log('fx', fx.name, short(fx.params).length, 'params:', short(fx.params).slice(0, 40).join(' | '));
show('presets', must(await call('fx_presets', { track: m.track, fx: fx.fx, list: 10 }), 'presets'));
show('named', must(await call('fx_named', { track: m.track, fx: fx.fx, keys: ['fx_ident', 'fx_type', 'fx_name', 'vst_chunk'] }), 'named'));
console.log('chunk head:\n' + must(await call('fx_chunk', { track: m.track, head: 400 }), 'chunk').head);

const name = `arp-${synth.replace(/\W+/g, '')}-${Date.now()}`;
show('render', must(await call('render_selection', { guid: m.item.guid, dir: toUnc(ws), name }, 60000), 'render'));
const wav = `${ws}/${name}.wav`;
const a = JSON.parse(execFileSync(py, ['-I', '-m', 'analysis', 'analyze', wav]).toString());
show('analysis', { durationSec: a.durationSec, tempo: a.tempo, key: a.key, peakDb: a.peakDb, integratedLufs: a.integratedLufs, sr: a.sampleRate });

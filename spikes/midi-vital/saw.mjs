// Spike: change ReaSynth timbre (saw mix) on track 0 fx 0 and re-render. node saw.mjs
import { call, toUnc } from './client.mjs';
import { execFileSync } from 'node:child_process';
const repo = '/home/cristian-pc/proyectos/reaper_copilot/RCA';
const ws = `${repo}/workspace/spike-midi-vital`;
const set = await call('fx_set_display', { track: 0, fx: 0, param: 3, value: 1 });
console.log('set saw mix', JSON.stringify(set.result ?? set.error));
const st = (await call('set_tempo', { bpm: 120 })).result; // returns project state
const name = `arp-saw-${Date.now()}`;
await call('render_selection', { guid: st.tracks[0].items[0].guid, dir: toUnc(ws), name }, 60000);
const a = JSON.parse(execFileSync(`${repo}/python/analysis/.venv/bin/python`, ['-I', '-m', 'analysis', 'analyze', `${ws}/${name}.wav`]).toString());
console.log(JSON.stringify({ bands: a.bands, loudness: a.loudness, crest: a.dynamics, key: a.key, bpm: a.tempo.bpm }));

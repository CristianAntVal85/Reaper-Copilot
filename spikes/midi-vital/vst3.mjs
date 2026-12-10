// Spike: VST3 Vital state format, and setting a Vital param by displayed value. node vst3.mjs
import { call } from './client.mjs';
const set = await call('fx_set_display', { track: 0, fx: 0, param: 391, value: 7 });
console.log('VST2 transpose by display:', JSON.stringify(set.result ?? set.error));
await call('undo');
for (const name of ['VST3: Vital', 'VST3:Vital (Vital Audio)', 'CLAP: Vital']) {
  const r = await call('fx_add', { track: 0, name });
  if (!r.ok) { console.log(name, '->', r.error.message); continue; }
  const n = await call('fx_named', { track: 0, fx: r.result.fx, keys: ['fx_ident', 'fx_type', 'vst_chunk', 'clap_chunk'] });
  const c = n.result.vst_chunk;
  const txt = c ? Buffer.from(c, 'base64').toString('latin1') : '';
  console.log(name, '->', r.result.name, 'params', r.result.params.length, 'type', n.result.fx_type,
    'vst_chunk bytes', c ? c.length : false, 'json at', txt.indexOf('{"author"'), 'head', JSON.stringify(txt.slice(0, 40)));
  await call('undo');
}

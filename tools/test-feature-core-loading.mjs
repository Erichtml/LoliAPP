import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const entry=readFileSync(new URL('../ui/src/pages/index.vue',import.meta.url),'utf8');
const manager=readFileSync(new URL('../ui/src/ports/manager.js',import.meta.url),'utf8');
assert.match(entry,/import \* as featureCores from 'labcores'/);
assert.ok(entry.indexOf('this._featureCores=featureCores')<entry.indexOf('new AppPages(this,bridgeModule)'));
assert.doesNotMatch(manager,/\brequire\s*\(/,'Runtime feature startup cannot depend on CommonJS require');
console.log('PASS native feature module statically loaded before CWS/AI manager startup');

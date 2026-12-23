import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import React from 'react';
import renderer from 'react-test-renderer';

const bundle = await build({
  stdin: { contents: `
    export { useDownloadConfirmation } from './components/ui/DownloadDialog';
    export { usePanelPermissions } from './components/hooks/usePanelPermissions';
    export { inspectModuleCache } from './utils/resources/moduleCache';
  `, resolveDir: process.cwd() },
  bundle: true, write: false, packages: 'external', platform: 'node', format: 'cjs'
});
const mod = { exports: {} };
new Function('module','require',bundle.outputFiles[0].text)(mod, createRequire(import.meta.url));
const { useDownloadConfirmation, usePanelPermissions, inspectModuleCache } = mod.exports;
let reads = 0, persist = 0, camera = 0, stops = 0;
globalThis.window = Object.assign(new EventTarget(), { location: { origin: 'https://test.local' } });
Object.assign(navigator, {
  permissions: { query: async () => ({ state: 'granted' }) },
  geolocation: { getCurrentPosition: success => { reads++; success(); } },
  storage: { estimate: async () => ({}), persist: async () => { persist++; return true; } },
  mediaDevices: { getUserMedia: async () => { camera++; return { getTracks: () => [{ stop: () => stops++ }] }; } }
});
let permission, download, root;
function View({ active }) {
  permission = usePanelPermissions();
  download = useDownloadConfirmation(active);
  return null;
}
const { act } = renderer;
await act(async () => { root = renderer.create(React.createElement(View, { active: true })); });
assert.deepEqual([reads,persist,camera], [0,0,0]);
await act(async () => { await permission.requestPermission('location'); await permission.requestPermission('camera'); });
assert.deepEqual([reads,persist,camera,stops], [1,0,1,1]);
let result;
act(() => { result = download.ask({ bytes: 42 }); });
assert.equal(download.request.bytes,42);
act(() => download.finish(true));
assert.equal(await result,true);
act(() => { result = download.ask({ bytes: 23 }); });
act(() => root.unmount());
assert.equal(await result,false);
globalThis.fetch = async () => Response.json({
  'components/MapView.tsx': { file: 'map.js', imports: ['common'] }, common: { file: 'common.js' }
});
const files = new Set(['https://test.local/map.js']);
globalThis.caches = { open: async () => ({ match: async url => files.has(url) }) };
const found = {};
await inspectModuleCache((id, ok) => found[id] = ok);
assert.equal(found.map,false);
files.add('https://test.local/common.js');
await inspectModuleCache((id, ok) => found[id] = ok);
assert.equal(found.map,true);
console.log('PASS permission actions, download confirmation and module dependency cache');

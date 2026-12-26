import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import React from 'react';
import renderer from 'react-test-renderer';

const result = await build({
  stdin: {
    contents: `
      export { setMotion } from './utils/preferences/store';
      export { mapMotionOptions } from './utils/map/mapMotion';
      export * from './utils/map/pendingMapLocate';
      export { ChromePresence } from './components/ui/ChromeSheetPresence';
      export { useMapNoteIntro } from './components/hooks/useMapNoteIntro';
      export { useBoardCardMotion } from './components/board/useBoardCardMotion';
    `,
    resolveDir: process.cwd()
  },
  bundle: true, write: false, format: 'cjs', platform: 'node', packages: 'external'
});
const mod = { exports: {} };
new Function('module', 'require', result.outputFiles[0].text)(mod, createRequire(import.meta.url));
const api = mod.exports;
const { act, create } = renderer;
globalThis.window = Object.assign(new EventTarget(), { setTimeout, clearTimeout });

let intro, cards, tree;
const events = [];
function Harness({ open }) {
  intro = api.useMapNoteIntro({
    onStageNote: () => events.push('stage'),
    onIntroComplete: () => events.push('editor')
  });
  cards = api.useBoardCardMotion();
  return React.createElement(api.ChromePresence, { open }, phase => phase);
}

api.setMotion('full');
act(() => { tree = create(React.createElement(Harness, { open: true })); });
assert.deepEqual(api.mapMotionOptions(1.5), { duration: 1.5 });
act(() => tree.update(React.createElement(Harness, { open: false })));
assert.equal(tree.toJSON(), 'exiting');
act(() => api.setMotion('reduce'));
assert.equal(tree.toJSON(), null);
assert.deepEqual(api.mapMotionOptions(1.5), { animate: false });
act(() => {
  intro.createMapNote({ lat: 1, lng: 2 });
  cards.markBoardNotesEntering(['n']);
});
assert.deepEqual(events, ['stage', 'editor']);
assert.equal(cards.enteringNoteIds.size, 0);
await act(async () => {
  const removed = [];
  cards.exitCards(['n', 'n'], async ids => removed.push(...ids));
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(removed, ['n']);
});
const coords = [];
const map = {
  getContainer: () => ({ isConnected: true }),
  getCenter: () => ({ lat: 0, lng: 0 }), getZoom: () => 4,
  setView: (...args) => coords.push(args),
  flyTo: () => assert.fail('Unexpected flight')
};
const id = api.beginPendingMapLocate('test');
api.completePendingMapLocate('test', id, 41, 23);
assert.equal(api.applyReadyMapLocate(map, 'test', true), true);
assert.equal(api.isMapLocatePending('test'), false);
assert.deepEqual(coords, [[[41, 23], 16, { animate: false }]]);
act(() => api.setMotion('full'));
assert.deepEqual(api.mapMotionOptions(1.5), { duration: 1.5 });
act(() => tree.unmount());
console.log('PASS motion changes, dialog exit, Board cards, map note creation and deferred locate');

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import React from 'react';
import renderer from 'react-test-renderer';

const result = await build({
  stdin: {
    contents: `
      export { useBoardImportController } from './components/board/useBoardImportController';
      export { usePointClipboard } from './components/hooks/usePointClipboard';
      export { useMapNoteCreation } from './components/hooks/useMapNoteCreation';
      export { shareText } from './utils/clipboard/pointCode';
      export { setLanguage } from './utils/preferences/store';
    `,
    resolveDir: process.cwd()
  },
  bundle: true, write: false, format: 'cjs', platform: 'node', packages: 'external'
});
const mod = { exports: {} };
new Function('module', 'require', result.outputFiles[0].text)(mod, createRequire(import.meta.url));
const api = mod.exports;
const { act, create } = renderer;
globalThis.window = new EventTarget();
globalThis.document = Object.assign(new EventTarget(), { documentElement: { dataset: {} } });
globalThis.Element = class {};
const link = 'https://maps.apple.com/place?coordinate=31.23,121.47&name=上海';
const expected = { lat:31.23, lng:121.47 };
const paste = (text, target = window) => {
  const event = new Event('paste', { cancelable:true });
  Object.assign(event, { clipboardData:{ getData: format => format === 'text/plain' ? text : '' } });
  act(() => { target.dispatchEvent(event); });
  return event.defaultPrevented;
};
let root;
const notes = [];
const project = { notes:[], name:'测试' };
function Table({ editing }) {
  api.usePointClipboard(project, next => notes.push(...next.notes), editing, new Set(), { acceptMapLinks:true });
  return null;
}
act(() => { root = create(React.createElement(Table, {editing:true})); });
assert.equal(paste(link), false);
act(() => root.update(React.createElement(Table, {editing:false})));
assert.equal(paste('31.23,121.47'), false);
assert.equal(paste('https://example.org/?x=1&y=2'), false);
assert.equal(paste(link), true);
assert.deepEqual(notes[0].coords, expected);
assert.equal(notes[0].text, '# 上海');
assert.equal(paste(api.shareText([{text:'设置', coords:expected}], 'https://example.org')), true);
assert.equal(notes.length, 2);
assert.equal(notes[1].text, '设置');
act(() => root.unmount());

function Board() {
  api.useBoardImportController({ notes:[], containerRef:{current:null}, transform:{x:0,y:0,scale:1},
    editingNote:null, onAddNote: note => notes.push(note) });
  return null;
}
act(() => { root = create(React.createElement(Board)); });
assert.equal(paste(link), true);
assert.deepEqual(notes.at(-1).coords, expected);
assert.equal(notes.at(-1).linkPreview.url, new URL(link).href);
assert.equal(paste('31.23,121.47'), true);
assert.deepEqual(notes.at(-1).coords, {lat:0,lng:0});
act(() => root.unmount());

const drafts = [];
function Mapping() {
  api.useMapNoteCreation({ mapInstanceRef:{ current:null }, mapViewMountedRef:{current:true},
    createMapNote: (...args) => drafts.push(args), isEditorOpen:false, handleCloseLocateAndCreateMenus() {} });
  return null;
}
act(() => { root = create(React.createElement(Mapping)); });
assert.equal(paste('分享地点 ' + link, document), true);
assert.deepEqual(drafts, [[expected, {text:'# 上海'}]]);
act(() => api.setLanguage('en'));
assert.equal(paste(link, document), true);
assert.deepEqual(drafts[0], drafts[1]);
act(() => root.unmount());
console.log('PASS map link paste in Mapping, Board and Table, editing guards and portable point priority');

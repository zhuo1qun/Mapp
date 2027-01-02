import assert from 'node:assert/strict';
import React from 'react';
import renderer from 'react-test-renderer';
import { fixture } from './lib/editor-fixture.mjs';

const { act, create } = renderer;
const { useMountedRef, useNoteSelection, useBoardNoteMotion, useBoardNoteCreation, useBoardNoteInteraction,
  useMapNoteSelection, useMapMarkerSelection, useMapNoteSession, useMapNoteCreation } = fixture;

// Drive window and global timers from one clock, including nested settle/exit phases.
let now = 1000;
Date.now = () => now;
const timers = new Map();
let serial = 0;
globalThis.setTimeout = (fn, delay) => {
  timers.set(++serial, { fn, at: now + delay });
  return serial;
};
globalThis.clearTimeout = id => timers.delete(id);
globalThis.window = { setTimeout, clearTimeout };
const listeners = new Map();
globalThis.document = {
  addEventListener(key, fn) { listeners.set(key, fn); },
  removeEventListener(key, fn) { if (listeners.get(key) === fn) listeners.delete(key); }
};
globalThis.Element = class {};
if (!globalThis.navigator) globalThis.navigator = {};
async function tick(ms) {
  const target = now + ms;
  while (timers.size) {
    const [id, timer] = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
    if (timer.at > target) break;
    now = timer.at;
    timers.delete(id);
    await act(async () => { timer.fn(); });
  }
  now = target;
}

const notes = ['a', 'b', 'c'].map(id => ({ id, text: id, images: [], coords: { lat: 35, lng: 115 } }));
const [a, b, c] = notes;
const toggles = [], added = [], removed = [], opened = [], flights = [];
const onToggleEditor = open => toggles.push(open);
let tree, selection, board, creation, clicks, map, markers, gpsRequests = 0;
function render(view, props = {}) {
  act(() => {
    const element = React.createElement(view, props);
    if (tree) tree.update(element);
    else tree = create(element);
  });
}
function unmount() {
  act(() => tree.unmount());
  tree = null;
  assert.equal(timers.size, 0);
}
function checkSelection(primary, ...ids) {
  assert.equal(selection.selectedNoteId, primary);
  assert.deepEqual([...selection.selectedNoteIds], ids);
}

function Board({ records = notes, edit = false }) {
  selection = useNoteSelection();
  board = useBoardNoteMotion({
    notes: records, displayNotes: records, onToggleEditor, filterSelection: selection.filterSelection,
    onDeleteNotesBatch: ids => removed.push(ids), onDeleteNote: id => removed.push(id)
  });
  creation = useBoardNoteCreation({
    ...board, setIsSelectingNotePosition() {}, onAddNote: note => added.push(note)
  });
  clicks = useBoardNoteInteraction({
    workspaceEditMode: edit, isZoomingRef: { current: false }, isShiftPressed: false,
    notes: records, selection, setSelectedFrameId() {}, onOpenNoteEditor: note => opened.push(note.id)
  });
  return null;
}
const click = (note, keys = {}) => act(() => clicks.handleNoteClick({ stopPropagation() {}, ...keys }, note));
render(Board);
click(a);
assert.deepEqual(opened, ['a']);
click(a, { shiftKey: true });
click(b, { shiftKey: true });
checkSelection('b', 'a', 'b');
click(b, { shiftKey: true });
checkSelection('a', 'a');
render(Board, { records: [a, b, c].map(n => ({ ...n, noteGroupId: 'group' })) });
click(b);
checkSelection('b', 'a', 'b', 'c');
click(c, { ctrlKey: true });
checkSelection('a', 'a', 'b');
click(c, { metaKey: true });
checkSelection('c', 'a', 'b', 'c');
render(Board, { edit: true });
click(c, { ctrlKey: true });
checkSelection('c', 'c');
click(a);
await tick(299);
checkSelection('c', 'c');
act(() => clicks.handleNoteDoubleClick({ stopPropagation() {} }, a));
await tick(1);
checkSelection('c', 'c');
assert.deepEqual(opened, ['a', 'a']);
click(b);
await tick(300);
checkSelection('b', 'b');
console.log('PASS Board group, Ctrl, Shift, deferred click and double click');

act(() => creation.createNoteAtPosition(1.25, 90));
assert.equal(board.introNote.boardX, -126.75);
assert.equal(board.introNote.boardY, -38);
assert.equal(board.introNote.color, '#FFFDF5');
assert.equal(board.enteringNoteIds.has(board.introNote.id), true);
await tick(279);
assert.deepEqual(toggles, []);
await tick(1);
assert.deepEqual(toggles, [true]);
assert.equal(board.isIntroPending, false);
act(() => board.closeEditor('discarded'));
await tick(559);
assert.equal(board.introNoteMotion, 'enter');
await tick(1);
assert.equal(board.introNoteMotion, 'exit');
const press = () => act(() => creation.scheduleBoardLongPress(
  { clientX: 1, clientY: 2, boardX: 21, boardY: 32 }, () => false, () => {}
));
act(() => creation.createNoteAtPosition(500, 500));
const nextCard = board.introNote;
await tick(220);
assert.equal(board.introNote, nextCard);
await tick(60);
act(() => board.closeEditor('saved'));
assert.equal(board.introNote, null);
press();
await tick(499);
assert.equal(board.introNote, null);
act(() => creation.clearBoardLongPress());
await tick(1);
assert.equal(board.introNote, null);
press();
await tick(500);
act(() => creation.cancelBoardLongPressPreview());
assert.equal(board.introNote, null);
for (const title of ['  ', '  title  ']) {
  press();
  await tick(500);
  assert.equal(board.isIntroPending, true);
  act(() => creation.commitBoardLongPressPreview());
  assert.equal(creation.isEditingInlineTitle(), true);
  assert.equal(board.editingNote, null);
  act(() => {
    creation.updateInlineTitle(title);
    creation.commitInlineTitle();
    creation.commitInlineTitle();
  });
  if (!title.trim()) assert.equal(board.introNote, null);
}
assert.equal(added.length, 1);
assert.equal(added[0].text, 'title');
assert.equal(board.introNote, added[0]);
render(Board, { records: [...notes, added[0]] });
assert.equal(board.introNote, null);
assert.equal(board.boardDisplayNotes.length, 4);
act(() => {
  selection.replaceSelection(new Set(['a', 'b', 'c']), 'b');
  board.deleteBoardNotesWithExit(['b', 'a', 'b']);
  board.deleteBoardNotesWithExit(['a']);
});
checkSelection(null, 'c');
await tick(219);
assert.deepEqual(removed, []);
await tick(1);
assert.deepEqual(removed.splice(0), [['b', 'a']]);
assert.equal(board.deletingNoteIds.size, 0);
press();
const beforeImageLoad = toggles.length;
act(() => board.openBoardNoteEditor(a));
unmount();
await act(async () => {});
assert.equal(toggles.length, beforeImageLoad, 'late image resolution must not reopen Board');
console.log('PASS Board placement, interrupted exit, inline commit, project handoff and batch deletion');

function Mapping({ records = notes, visible = true, labels = false, live = null }) {
  selection = useMapNoteSelection(records, visible, labels);
  map = useMapNoteSession({
    notes: records, selection, onToggleEditor, onDeleteNote: id => removed.push(id),
    canModifyNote: n => n.id !== 'c', denyEdit: n => opened.push('denied ' + n.id)
  });
  creation = useMapNoteCreation({
    ...map, mapViewMountedRef: useMountedRef(), currentLocation: live, setLocationError() {}, handleCloseLocateAndCreateMenus() {},
    mapInstanceRef: { current: { flyTo: (...args) => flights.push(args) } },
    requestLocation: async options => {
      gpsRequests++;
      assert.equal(options.requestOrientation, false);
      return a.coords;
    }
  });
  markers = useMapMarkerSelection({
    selection, isUIVisible: visible, mapInstance: null,
    ignoreNextMarkerClickRef: { current: false }, isMarkerDraggingRef: { current: false },
    closePanelsForPreview() {}, sortNotes: items => items.slice().reverse()
  });
  return null;
}
render(Mapping, { visible: false });
act(() => markers.handleMarkerClick(a));
await tick(49);
checkSelection(null);
await tick(1);
checkSelection('a');
act(() => markers.handleMarkerClick(b));
render(Mapping);
await tick(50);
checkSelection(null);
act(() => markers.handleMarkerClick(a));
act(() => map.closeMapNoteSlot());
checkSelection('a', 'a');
assert.equal(selection.previewedId, null);
act(() => markers.handleMarkerClick(a));
assert.equal(selection.previewedId, 'a');
for (const key of ['ctrlKey', 'shiftKey', 'metaKey']) {
  const event = { originalEvent: { [key]: true, stopPropagation() {}, stopImmediatePropagation() {} } };
  act(() => markers.handleMarkerClick(b, event));
  checkSelection('b', 'a', 'b');
  act(() => markers.handleMarkerClick(b, event));
  checkSelection('a', 'a');
}
render(Mapping, { visible: false });
render(Mapping);
checkSelection('a', 'a');
act(() => markers.handleClusterClick([a, b]));
checkSelection('a', 'a');
assert.deepEqual(selection.preSelectedNotes, [b, a]);
act(() => selection.selectOnly('a'));
assert.deepEqual(selection.preSelectedNotes, [b, a]);
render(Mapping, { labels: true });
render(Mapping);
assert.equal(selection.preSelectedNotes, null);
act(() => selection.handleMapBoxSelectCommit({ ids: ['a', 'b'], additive: false }));
checkSelection('b', 'a', 'b');
act(() => selection.selectForDrag('a'));
checkSelection('a', 'a', 'b');
act(() => markers.handleMarkerClick(c, { originalEvent: {
  shiftKey: true, stopPropagation() {}, stopImmediatePropagation() {}
} }));
checkSelection('c', 'a', 'b', 'c');
act(() => selection.setHoveredNoteId('b'));
act(() => selection.setCurrentPreviewImageIndex(2));
act(() => selection.setHoveredNoteId('a'));
assert.equal(selection.currentPreviewImageIndex, 0);
act(() => { void map.handleDeleteNoteWithExit('c'); });
assert.equal(opened.at(-1), 'denied c');
act(() => {
  void map.handleDeleteNoteWithExit('b');
  void map.handleDeleteNoteWithExit('b');
});
checkSelection('c', 'a', 'c');
await tick(219);
assert.deepEqual(removed, []);
await tick(1);
assert.deepEqual(removed, ['b']);
console.log('PASS Mapping preview timer, cluster list, box, drag, Shift and single exit');

act(() => map.handleLongPress(a.coords));
const pin = map.introNote;
assert.equal(pin.isInitialPosition, true);
assert.equal(pin.boardX, 0);
checkSelection('c', 'a', 'c');
assert.deepEqual(map.forceSingleNoteIds, ['a', 'c', pin.id]);
await tick(100);
act(() => map.handleLongPressRelease());
await tick(219);
assert.equal(map.noteMotionById[pin.id], 'enter');
await tick(1);
assert.equal(map.noteMotionById[pin.id], 'settle');
await tick(239);
assert.equal(map.isEditorOpen, false);
await tick(1);
assert.equal(map.isEditorOpen, true);
map.editorHost.editorProps.saveDraftRef.current = async () => {
  map.acceptSavedNote({ ...pin, text: 'written' }, true);
  return 'saved';
};
await act(async () => map.editorHost.editorProps.onRequestSave());
assert.equal(map.isEditorOpen, false);
assert.equal(map.introNote.text, 'written');
checkSelection('c', 'a', 'c');
render(Mapping, { records: [...notes, pin] });
assert.equal(map.introNote, null);
act(() => map.handleLongPress(a.coords));
act(() => map.handleLongPressCancel());
await tick(220);
assert.equal(map.introNote, null);
assert.deepEqual(removed, ['b']);
act(() => map.queuePersistedNoteEditor({ id: 'photo' }));
assert.equal(map.isEditorOpen, false);
const photo = { ...a, id: 'photo' };
render(Mapping, { records: [...notes, photo] });
assert.equal(map.editingNote, photo);
checkSelection('c', 'a', 'c');
assert.equal(map.isEditorOpen, true);
act(() => map.closeMapNoteSlot());
console.log('PASS Mapping long press, settle, save handoff, cancel and photo import');

await act(async () => creation.handleImportFromCamera());
assert.equal(gpsRequests, 1);
assert.deepEqual(flights.at(-1), [[35, 115], 16, { duration: 1.5 }]);
await tick(560);
assert.equal(creation.editorAutoOpenCamera, true);
act(() => map.closeMapNoteSlot());
await tick(220);
render(Mapping, { live: b.coords });
await act(async () => creation.handleCreateAtCurrentLocation());
assert.equal(gpsRequests, 1);
await tick(560);
assert.equal(creation.editorAutoOpenCamera, false);
act(() => map.closeMapNoteSlot());
await tick(220);
let prevented = false;
act(() => listeners.get('paste')({
  clipboardData: { getData: () => 'geo:31.2,121.5' }, preventDefault() { prevented = true; }
}));
assert.equal(prevented, true);
assert.deepEqual(map.introNote.coords, { lat: 31.2, lng: 121.5 });
unmount();
assert.equal(listeners.size, 0);
console.log('PASS Mapping GPS, camera, live location reuse, clipboard and unmount');

render(Mapping);
const flightCount = flights.length;
Object.defineProperty(navigator, 'clipboard', { value: { readText: async () => 'geo:15,95' }, configurable: true });
act(() => {
  creation.handleCreateAtCurrentLocation();
  void creation.handleCreateFromClipboard();
});
unmount();
await act(async () => {});
assert.equal(timers.size, 0);
assert.equal(flights.length, flightCount);
console.log('PASS unmount during GPS, clipboard and image reads');

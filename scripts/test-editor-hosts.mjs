import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import React from 'react';
import renderer from 'react-test-renderer';
import { fixture } from './lib/editor-fixture.mjs';

const { act, create } = renderer;
const { TableView, NoteEditor, MapNoteSlot, useNoteEditorHost, useBoardNoteMotion,
  noteEditorSlot, boardEditorInitialNote, saveBoardDraft } = fixture;
let wide = false;
const timers = new Map();
globalThis.window = {
addEventListener() {}, removeEventListener() {},
  matchMedia: query => ({ matches: query.includes('min-width') ? wide : !wide, addEventListener() {}, removeEventListener() {} }),
  setTimeout(fn, ms) { const id = Symbol(); timers.set(id, { fn, ms }); return id; },
  clearTimeout(id) { timers.delete(id); }
};
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};
const fire = ms => {
  const entry = [...timers].find(([, timer]) => timer.ms === ms);
  assert.ok(entry, 'expected timer ' + ms);
  timers.delete(entry[0]);
  act(() => entry[1].fn());
};
function latch() {
  let resolve, reject;
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}
const notes = ['a', 'b', 'c'].map(id => ({
  id, text: 'text ' + id, images: [], tags: [], coords: { lat: 28, lng: 112 }, boardX: 50, boardY: 30,
  variant: 'standard', createdAt: 1, emoji: ''
}));
const project = { id: 'test', notes, frames: [] };
let tree;
const props = name => tree.root.findByType(name).props;
const edit = text => act(() => props('ContentSection').onTextChange(text));
const select = async index => act(async () => props('ProjectNotesLayerPanel').onActivateNote(notes[index]));
const editor = () => props(NoteEditor);
const dialog = () => props('SaveBeforeCloseDialog');
for (wide of [false, true]) {
  const panels = new Map();
  const writes = [];
  const toggles = [];
  let gate = latch();
  await act(async () => {
    tree = create(React.createElement(TableView, {
      project, themeColor: '#000', onUpdateProject() {}, onToggleEditor: value => toggles.push(value),
      onUpdateNote(note) { writes.push(note); return gate.promise; }
    }), {
      createNodeMock({ props }) {
        if (props['aria-busy'] == null) return null;
        const panel = {};
        panels.set(props.className, panel);
        return panel;
      }
    });
  });
  await select(0);
  assert.equal(editor().presentation, wide ? 'canvas-window' : 'modal');
  assert.equal(toggles.at(-1), !wide);
  await select(1);
  assert.equal(editor().initialNote.id, 'b');
  assert.equal(writes.length, 0);
  edit('changed');
  edit('text b');
  await select(2);
  assert.equal(writes.length, 0, 'reverted text is clean');
  edit('keep me');
  await select(2);
  assert.equal(writes.length, 0, 'same row');
  await select(0);
  await select(1);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].text, 'keep me');
  assert.equal([...panels.values()].filter(panel => panel.inert).length, wide ? 2 : 1);
  act(() => editor().onRequestOutsideClose());
  assert.equal(dialog().open, false, 'outside click cannot interrupt a write');
  assert.equal(editor().initialNote.id, 'c', 'wait for storage');
  await act(async () => gate.reject(new Error('disk full')));
  assert.equal(editor().initialNote.id, 'c');
  assert.equal(props('ContentSection').text, 'keep me');
  assert.equal([...panels.values()].filter(panel => panel.inert).length, 0);
  assert.match(tree.root.findByProps({ role: 'alert' }).props.children, /保存失败/);
  gate = latch();
  await select(0);
  await act(async () => gate.resolve());
  assert.equal(writes.length, 2);
  assert.equal(editor().initialNote.id, 'a');
  assert.equal(editor().saveError, null);
  edit('outside');
  act(() => editor().onRequestOutsideClose());
  assert.equal(dialog().open, true);
  act(() => dialog().onCancel());
  assert.equal(dialog().open, false);
  assert.equal(props('ContentSection').text, 'outside');
  act(() => editor().onRequestOutsideClose());
  gate = latch();
  await act(async () => { void dialog().onSave(); });
  assert.equal(dialog().saving, true);
  await act(async () => gate.reject(new Error('failed')));
  assert.equal(dialog().open, true);
  assert.equal(dialog().saving, false);
  assert.match(dialog().error, /保存失败/);
  gate = latch();
  await act(async () => { void dialog().onSave(); });
  await act(async () => gate.resolve());
  assert.equal(editor().isOpen, false);
  assert.equal(dialog().open, false);
  assert.equal(toggles.at(-1), false);
  act(() => tree.unmount());
}
console.log('PASS Table narrow/wide, clean and dirty switching, slow writes, failure and retry');

let board, host;
let gate = latch();
const added = [];
const toggles = [];
function BoardHarness() {
  board = useBoardNoteMotion({
    notes: [], displayNotes: [], onToggleEditor: value => toggles.push(value),
    filterSelection() {}
  });
  const active = !!board.editingNote && !board.isIntroPending;
  host = useNoteEditorHost(active, board.editingNote?.id, board.closeEditor);
  if (!active) return null;
  return noteEditorSlot(false, {}, {
    ...host.editorProps, isOpen: true, initialNote: boardEditorInitialNote(board.editingNote),
    isNewNote: true,
    onSave: patch => saveBoardDraft(patch, board.editingNote, [], assert.fail, note => {
      added.push(note);
      return gate.promise;
    })
  }).children;
}
act(() => { tree = create(React.createElement(BoardHarness)); });
function openBoard() {
  act(() => { board.beginNewBoardNoteIntro({ ...notes[0], text: '' }); board.openNewBoardNoteEditorAfterIntro(); });
  assert.equal(board.isIntroPending, true);
  fire(280);
  fire(280);
}
openBoard();
edit('board');
await act(async () => props('NoteHeader').onSave());
assert.equal(added.length, 1);
assert.equal(added[0].boardX, 50);
assert.equal(board.introNote.id, 'a');
assert.equal(board.editingNote.id, 'a');
await act(async () => gate.reject(new Error('failed')));
assert.equal(props('ContentSection').text, 'board');
assert.match(editor().saveError, /保存失败/);
gate = latch();
await act(async () => props('NoteHeader').onSave());
await act(async () => gate.resolve());
assert.equal(board.editingNote, null);
assert.equal(board.introNote, null);
assert.deepEqual(toggles, [true, false]);
openBoard();
edit('discard');
act(() => host.editorProps.onRequestOutsideClose());
act(() => host.dialogProps.onDiscard());
assert.equal(board.introNoteMotion, 'enter');
fire(560);
assert.equal(board.introNoteMotion, 'exit');
fire(220);
assert.equal(board.introNote, null);
assert.equal(added.length, 2);
act(() => tree.unmount());
const stored = { ...notes[0], images: ['img-old'], sketch: 'img-drawing' };
const hydrated = { ...stored, images: ['data:image/png;base64,AA=='] };
assert.equal(boardEditorInitialNote(hydrated, stored).images, hydrated.images);
saveBoardDraft({ id: stored.id, images: [], sketch: undefined }, hydrated, [stored], updated => {
  assert.deepEqual(updated.images, []);
  assert.equal(updated.sketch, undefined);
});
console.log('PASS Board intro, delayed add, failure and retry, discard exit and media clearing');

const outcomes = [];
const anchor = { x: 10, y: 15 };
function MapHarness({ kind }) {
  host = useNoteEditorHost(kind === 'editor', 'a', result => outcomes.push(result));
  return React.createElement(MapNoteSlot, {
    kind, onClose: host.editorProps.onRequestOutsideClose, editorControls: host.editorProps,
    editingNote: notes[0], selectedNote: notes[0], notes, compactViewport: true,
    appearance: 'light', motionAnchor: anchor, contentSurfaceStyle: {}, canModifyNote: () => true,
    onSave() {}, onDelete() {}
  });
}
wide = false;
act(() => { tree = create(React.createElement(MapHarness, { kind: 'preview' })); });
assert.equal(props('ChromeWindow').compactBehavior, 'sheet');
act(() => tree.update(React.createElement(MapHarness, { kind: 'editor' })));
assert.equal(props('ChromeWindow').motion, 'note-editor');
assert.equal(props('ChromeWindow').motionAnchor, anchor);
assert.equal(editor().shell, false);
assert.equal(props('ChromeWindow').style.width, '100vw');
assert.equal(noteEditorSlot(false, {}, editor()).style.width, 'min(500px, calc(100vw - 2rem))');
assert.equal(tree.root.findAllByType('NotePreviewCard').length, 1);
fire(180);
assert.equal(tree.root.findAllByType('NotePreviewCard').length, 0);
act(() => props('ChromeWindow').onClose());
assert.deepEqual(outcomes, ['discarded']);
edit('new');
act(() => props('ChromeWindow').onClose());
assert.equal(host.dialogProps.open, true);
await act(async () => host.dialogProps.onSave());
assert.deepEqual(outcomes, ['discarded', 'saved']);
act(() => tree.unmount());
console.log('PASS Mapping preview crossfade, editor motion anchor and close outcomes');

function Session({ id }) {
  host = useNoteEditorHost(true, id, () => outcomes.push(id));
  return null;
}
const delayed = latch();
act(() => { tree = create(React.createElement(Session, { id: 'old' })); });
host.editorProps.saveDraftRef.current = () => delayed.promise;
act(() => { void host.editorProps.onRequestSave(); });
act(() => tree.update(React.createElement(Session, { id: 'new' })));
assert.equal(host.editorProps.saving, false);
const next = latch();
host.editorProps.saveDraftRef.current = () => next.promise;
act(() => { void host.editorProps.onRequestSave(); });
await act(async () => delayed.resolve('saved'));
assert.equal(host.editorProps.saving, true, 'old completion cannot release a new submission');
act(() => tree.unmount());
await act(async () => next.resolve('saved'));
assert.deepEqual(outcomes, ['discarded', 'saved']);
console.log('PASS late writes after switching sessions and unmounting');

import assert from 'node:assert/strict';
import { fixture } from './lib/editor-fixture.mjs';
import React from 'react';
import renderer from 'react-test-renderer';
import 'fake-indexeddb/auto';

const { NoteEditor } = fixture;
const { act } = renderer;
const saveDraftRef = { current: null };
const hasUnsavedChangesRef = { current: false };
const events = [];
let saved;
const base = {
  id: 'a', createdAt: 1, text: 'original', emoji: '🌳', tags: [], isFavorite: false,
  startYear: 0, endYear: 2024, boardX: 0, boardY: 0, isInitialPosition: true, unplacedOrder: 7,
  coords: { lat: 1, lng: 2 }, groupIds: ['g'], noteGroupId: 'n', images: []
};
let props = {
  shell: false, isOpen: true, initialNote: base, saveDraftRef, hasUnsavedChangesRef,
  onSave: note => { saved = note; events.push('save'); },
  onDelete: id => { events.push('delete:' + id); },
  onClose: () => events.push('close'), onSaveClose: () => events.push('saveClose')
};
let tree;
async function render(patch) {
  props = { ...props, ...patch };
  await act(async () => {
    const view = React.createElement(NoteEditor, props);
    if (tree) tree.update(view);
    else tree = renderer.create(view);
  });
}
const control = name => tree.root.findByType(name).props;
const setText = text => act(() => control('ContentSection').onTextChange(text));
const dirty = () => hasUnsavedChangesRef.current;
const submit = () => saveDraftRef.current();
await render({});
assert.equal(dirty(), false);
setText('changed');
assert.equal(dirty(), true);
await render({ initialNote: { ...base, text: 'server update' } });
assert.equal(control('ContentSection').text, 'changed');
setText('original');
assert.equal(dirty(), false, 'same note keeps its original baseline');
setText('🐦 new title');
act(() => control('NoteHeader').onToggleFavorite());
act(() => control('PropertySection').onTimeChange({ startYear: -4, endYear: 0 }));
assert.equal(await submit(), 'saved');
assert.deepEqual(events.splice(0), ['save'], 'host submission must not close the editor');
for (const key of ['id', 'createdAt', 'coords', 'boardX', 'boardY', 'isInitialPosition', 'unplacedOrder', 'groupIds', 'noteGroupId']) {
  assert.deepEqual(saved[key], base[key]);
}
assert.equal(saved.isFavorite, true);
assert.equal(saved.emoji, '🐦');
assert.equal(saved.startYear, -4);
assert.equal(saved.endYear, 0);
assert.equal(dirty(), true, 'host controls when the session ends');
const save = props.onSave;
await render({ onSave: async () => { throw new Error('save failed'); } });
await assert.rejects(submit(), /save failed/);
assert.equal(dirty(), true);
assert.deepEqual(events, []);
let complete;
await render({ onSave: note => new Promise(resolve => { save(note); complete = resolve; }) });
await act(async () => control('NoteHeader').onSave());
assert.deepEqual(events.splice(0), ['save']);
await act(async () => complete());
assert.deepEqual(events.splice(0), ['saveClose']);

const url = 'https://example.org/img.jpg';
const items = [
  { id: 's', kind: 'sketch', assetId: 'img-sketch' },
  { id: 'r', kind: 'image', assetId: url, source: { kind: 'remote', url }, variantId: 'mask', variantEnabled: false },
  { id: 's2', kind: 'sketch', assetId: 'img-second' },
  { id: 'p', kind: 'image', assetId: 'img-photo', variantId: 'active' }
];
await render({ initialNote: { id: 'b', media: items, variant: 'image' }, onSave: save });
assert.equal(dirty(), false);
assert.equal(control('ContentSection').text, '');
assert.equal(control('PropertySection').startYear, undefined);
assert.equal(control('NoteHeader').discardDraft, false);
act(() => control('MediaSection').onReorder([...items].reverse()));
assert.equal(dirty(), true);
await submit();
assert.deepEqual(saved.media, [...items].reverse());
assert.deepEqual(saved.images, ['img-photo', url]);
assert.equal(saved.imageRefs[1].variantEnabled, false);
assert.equal(saved.sketch, 'img-second');
assert.equal(saved.variant, 'standard');
events.length = 0;

await render({ initialNote: { id: 'c', text: 'old' } });
setText('');
assert.equal(control('NoteHeader').discardDraft, true);
await act(async () => control('NoteHeader').onDiscardDraft());
assert.deepEqual(events.splice(0), ['delete:c', 'close']);
await render({ initialNote: { id: 'd' }, isNewNote: true });
await act(async () => control('NoteHeader').onDiscardDraft());
assert.deepEqual(events.splice(0), ['close']);
setText('pending');
await render({ isOpen: false });
assert.equal(dirty(), false);
await render({ isOpen: true, initialNote: { id: 'd', text: 'reopened' } });
assert.equal(control('ContentSection').text, 'reopened');
assert.equal(dirty(), false);
await render({ shell: true, onRequestOutsideClose: () => events.push('outside') });
const outside = () => tree.root.findByProps({ className: 'absolute inset-0' }).props.onClick();
setText('request confirmation');
act(outside);
assert.deepEqual(events.splice(0), ['outside']);
assert.equal(dirty(), true);
await render({ onRequestOutsideClose: undefined, onSaveClose: undefined });
await act(async () => outside());
assert.deepEqual(events.splice(0), ['save', 'close']);
assert.equal(saved.text, 'request confirmation');
await render({ initialNote: { id: 'remote', images: [url] }, shell: false, isNewNote: false });
assert.equal(dirty(), false, 'legacy conversion may allocate new drag IDs');
await submit();
assert.deepEqual(saved.images, [url]);
assert.equal(saved.media[0].source.url, url);
assert.equal(saved.media[0].kind, 'image');
const remote = control('MediaSection').mediaItems[0];
const changeRemote = change => act(() => control('MediaSection').onReorder([
  { ...remote, source: { ...remote.source, ...change } }
]));
changeRemote({ cacheStatus: 'pending' });
assert.equal(dirty(), false);
changeRemote({ cachedAssetId: 'img-cached' });
assert.equal(dirty(), true);
changeRemote({});
assert.equal(dirty(), false);

await render({ initialNote: { id: 'sketch-only' }, isNewNote: true });
events.length = 0;
const sketchButton = React.Children.toArray(control('MediaSection').moreActionsSlot.props.children)
  .find(child => child.props.title === '添加涂鸦');
await act(async () => sketchButton.props.onClick());
act(() => control('DrawingCanvas').onSave('data:image/png;base64,Ag=='));
assert.equal(control('NoteHeader').discardDraft, false);
const put = IDBObjectStore.prototype.put;
try {
  IDBObjectStore.prototype.put = () => { throw new DOMException('quota exceeded', 'QuotaExceededError'); };
  await assert.rejects(submit(), /quota exceeded/);
} finally {
  IDBObjectStore.prototype.put = put;
}
assert.deepEqual(events, [], 'asset write failure must not save, close or delete');
assert.equal(dirty(), true);
assert.equal(control('MediaSection').displaySrcs[0], 'data:image/png;base64,Ag==');
assert.equal(await submit(), 'saved');
assert.deepEqual(events, ['save']);
assert.match(saved.sketch, /^img-/);
assert.equal(saved.media[0].assetId, saved.sketch);
act(() => tree.unmount());
assert.equal(saveDraftRef.current, null);
assert.equal(dirty(), false);
console.log('PASS editor baseline, submit, close, failure, retry, mixed media, empty drafts and reopen');

globalThis.FileReader = class {
  async readAsDataURL(blob) {
    this.result = `data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;
    this.onload();
  }
};
let media;
function MediaSession() {
  media = fixture.useMediaHandler({
    isOpen: true, text: '', setText() {}, textareaRef: { current: null },
    confirmDownload: async () => false
  });
  return null;
}
await act(async () => { tree = renderer.create(React.createElement(MediaSession)); });
act(() => {
  media.appendDisplayImages(['data:image/png;base64,AA==']);
  media.appendSketch('data:image/png;base64,AQ==');
});
const before = structuredClone(media.mediaItems);
const first = await media.persistMediaForSave();
assert.deepEqual(media.mediaItems, before, 'save cannot replace the live draft');
assert.equal(first.media.length, 2);
assert.match(first.images[0], /^img-/);
assert.match(first.sketch, /^img-/);
assert.equal(first.imageRefs[0].assetId, first.images[0]);
assert.notEqual(first.sketch, first.images[0]);
assert.deepEqual(await media.persistMediaForSave(), first, 'retry reuses the same stored assets');
act(() => media.removeMediaAt(1));
assert.equal((await media.persistMediaForSave()).sketch, undefined);
act(() => tree.unmount());
console.log('PASS media persistence leaves the live draft untouched and reuses saved assets');

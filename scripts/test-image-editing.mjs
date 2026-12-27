import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import React from 'react';
import renderer from 'react-test-renderer';

const result = await build({
  stdin: { contents: `
    export { useImageEditing, useEditorMediaPreview } from './components/hooks/useImageEditing';
    export { CutoutCancelled } from './utils/resources/cutoutAssets';
    export { rotateImageLeft } from './utils/media/imageOperations';
  `, resolveDir: process.cwd() },
  plugins: [{
    name: 'wasm-url',
    setup(build) {
      build.onResolve({ filter: /\.wasm\?url$/ }, () => ({ path: 'wasm', namespace: 'asset' }));
      build.onLoad({ filter: /.*/, namespace: 'asset' }, () => ({ contents: 'export default "/test.wasm";' }));
    }
  }],
  bundle: true, platform: 'node', format: 'cjs', packages: 'external', write: false
});
const mod = { exports: {} };
new Function('module', 'require', result.outputFiles[0].text)(mod, createRequire(import.meta.url));
const { useImageEditing, CutoutCancelled, rotateImageLeft } = mod.exports;
const { act } = renderer;
let state, root;
const media = {
  mediaItems: [{ id: 'a', source: { kind: 'remote', url: 'https://example.org/image' } }, { id: 'b' }],
  isVariantAppliedAt: () => false,
  materializeRemoteAt: async () => null,
  loadOriginalImageSrc: async () => 'original',
  replaceMediaWithLocalBlob: async () => ({ assetId: 'local', dataUrl: 'recovered' }),
  applyLassoSticker: async () => ({ width: 512, height: 256 }),
  applyAutoBackgroundRemoval: async (index, progress, local) => {
    if (!local) throw new Error('REMOTE_IMAGE_ACCESS_BLOCKED');
    assert.equal(local.imageSrc, 'recovered');
    return { width: 128, height: 256 };
  }
};
function View({ index }) {
  state = useImageEditing(media, index, 'note', true);
  return null;
}
const view = index => React.createElement(View, { index });
act(() => { root = renderer.create(view(0)); });
await act(() => state.detailProps.onAutoRemoveBackground());
assert.equal(state.detailProps.remoteAccessUrl, media.mediaItems[0].source.url);
await act(() => state.detailProps.onRecoverRemoteFromFile(new Blob()));
assert.deepEqual(state.stickerSize, { width: 128, height: 256 });
assert.equal(state.detailProps.remoteAccessUrl, undefined);
await act(() => state.detailProps.onStartLasso());
await act(() => state.detailProps.onRecoverRemoteFromFile(new Blob()));
assert.equal(state.detailProps.lassoImageSrc, 'recovered');
await act(() => state.detailProps.onConfirmLasso([]));
assert.deepEqual(state.stickerSize, { width: 256, height: 128 });
assert.equal(state.detailProps.lassoImageSrc, null);
media.applyAutoBackgroundRemoval = async () => { throw new CutoutCancelled(); };
await act(() => state.detailProps.onAutoRemoveBackground());
assert.equal(state.detailProps.editAction, null);
assert.equal(state.detailProps.editStatus, null);

let complete, signal, task;
media.applyAutoBackgroundRemoval = async (_, progress, local, current) => {
  signal = current;
  progress({ status: 'downloading', progress: 0.5 });
  return new Promise(done => { complete = done; });
};
act(() => { task = state.detailProps.onAutoRemoveBackground(); });
assert.equal(state.detailProps.editAction, 'auto');
assert.match(state.detailProps.editStatus, /50%/);
act(() => root.update(view(1)));
assert.equal(signal.aborted, true);
await act(async () => { complete({ width: 20, height: 30 }); await task; });
assert.equal(state.detailProps.editStatus, null);
assert.deepEqual(state.stickerSize, { width: 256, height: 128 });
act(() => root.unmount());

globalThis.Image = class {
  naturalWidth = 640;
  naturalHeight = 480;
  set src(value) { this.onload(); }
};
const calls = [];
globalThis.document = { createElement: () => ({
  getContext: () => ({
    translate: (...args) => calls.push(args), rotate: angle => calls.push(angle), drawImage() {}
  }),
  toDataURL: () => 'rotated'
}) };
assert.deepEqual(await rotateImageLeft('original'), { dataUrl: 'rotated', width: 480, height: 640 });
assert.deepEqual(calls, [[0, 640], -Math.PI / 2]);
console.log('PASS image edits, recovery, cancellation, stale result isolation and rotation');

let preview, removed, consumed = 0;
const detailEvents = [];
const options = {
  isOpen: true, isCanvasWindow: true, noteId: 'test',
  onCanvasMediaDetailOpenChange: (...args) => detailEvents.push(args),
  onInitialMediaPreviewConsumed: () => consumed++
};
function PreviewProbe({ ids, request }) {
  preview = mod.exports.useEditorMediaPreview({
    ...media, mediaItems: ids.map(id => ({ id })), displaySrcs: ids,
    removeMediaAt: index => { removed = index; }
  }, { ...options, initialMediaPreviewRequest: request });
  return null;
}
const probe = (ids, request) => React.createElement(PreviewProbe, { ids, request });
act(() => { root = renderer.create(probe(['a', 'b'])); });
assert.deepEqual(detailEvents.at(-1), [true, false]);
act(() => preview.openPreview(1));
assert.deepEqual(detailEvents.at(-1), [true, true]);
act(() => root.update(probe(['b', 'a'])));
assert.equal(preview.detailIndex, 0);
act(() => preview.removePreviewItem(0));
assert.equal(removed, 0);
act(() => root.update(probe(['a'])));
assert.equal(preview.mediaDetailOpen, true);
act(() => preview.closePreview());
const request = { key: 1, index: 1 };
act(() => root.update(probe([], request)));
assert.equal(consumed, 0);
act(() => root.update(probe(['a', 'b'], request)));
assert.equal(preview.detailIndex, 1);
act(() => preview.closePreview());
act(() => root.update(probe(['a', 'b'], request)));
assert.equal(preview.mediaDetailOpen, false);
assert.equal(consumed, 1);
act(() => root.unmount());
console.log('PASS media preview selection, reorder, deletion and one-shot requests');

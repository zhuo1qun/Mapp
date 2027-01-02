import React from 'react';
import renderer from 'react-test-renderer';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import 'fake-indexeddb/auto';

const result = await build({
  stdin: { contents: `
    export * from './utils/permissions/projectStorage';
    export { startProjectStorage } from './utils/persistence/storageMaintenance';
    export { useProjectState } from './components/hooks/useProjectState';
    export { saveProject, saveUserProject, loadProject } from './utils/persistence/storage';
  `, resolveDir: process.cwd() },
  bundle: true, platform: 'node', format: 'cjs', write: false, packages: 'external'
});
function reload() {
  const mod = { exports: {} };
  new Function('module', 'require', result.outputFiles[0].text)(mod, createRequire(import.meta.url));
  return mod.exports;
}

const decisions = new Map();
globalThis.localStorage = { getItem: key => decisions.get(key), setItem: (key, value) => decisions.set(key, value) };
let checks = 0;
let calls = 0;
let granted = false;
navigator.storage = {
  persisted: async () => { checks++; return granted; },
  persist: async () => { calls++; return granted; }
};
const project = { id: 'persistence', type: 'map', name: 'Local', createdAt: 1, notes: [], frames: [] };
const api = reload();
await api.saveProject(project);
assert.equal(checks, 0, 'maintenance saves stay silent');
await assert.rejects(api.saveUserProject(null));
assert.equal(checks, 0, 'failed saves stay silent');
await api.saveUserProject(project);
assert.equal((await api.loadProject(project.id)).name, 'Local');
await api.saveUserProject({...project, mapStyleId:'satellite'});
assert.equal((await api.loadProject(project.id)).mapStyleId, 'satellite');
assert.equal(api.storagePromptSnapshot(), 'hidden', 'saving does not open permission UI');
assert.equal(checks, 0, 'user saves do not query browser permissions');
const manual = reload();
assert.equal(await manual.requestPersistentProjectStorage(), false);
assert.equal(manual.storagePromptSnapshot(), 'hidden');
granted = true;
assert.equal(await manual.requestPersistentProjectStorage(), true);
assert.equal(calls, 2);
granted = false;
calls = 0;
decisions.clear();
// Keep testing the explicit offer flow separately from saving.
await api.offerStorageAfterSave();
assert.equal(api.storagePromptSnapshot(), 'offer');
assert.equal(calls, 0);
api.deferStoragePrompt();
await api.saveUserProject(project);
assert.equal(api.storagePromptSnapshot(), 'hidden');
const next = reload();
await next.offerStorageAfterSave();
assert.equal(next.storagePromptSnapshot(), 'hidden');
assert.equal(calls, 0);
decisions.clear();
const retry = reload();
await Promise.all([retry.offerStorageAfterSave(), retry.offerStorageAfterSave()]);
assert.equal(checks, 2);
const pending = retry.requestPersistentProjectStorage();
assert.equal(pending, retry.requestPersistentProjectStorage());
assert.equal(calls, 1);
assert.equal(await pending, false);
assert.equal(retry.storagePromptSnapshot(), 'declined');
retry.deferStoragePrompt();
granted = true;
assert.equal(await retry.requestPersistentProjectStorage(), true);
assert.equal(calls, 2);
decisions.clear();
const persisted = reload();
await persisted.offerStorageAfterSave();
assert.equal(persisted.storagePromptSnapshot(), 'hidden');
navigator.storage = {};
const unsupported = reload();
await unsupported.offerStorageAfterSave();
assert.equal(unsupported.storagePromptSnapshot(), 'hidden');
console.log('PASS first successful user save, deferral, reload, denial, retry and unsupported storage');

const { startProjectStorage } = reload();
const originalTimeout = globalThis.setTimeout;
const originalClear = globalThis.clearTimeout;
const queued = new Set();
try {
  globalThis.setTimeout = task => { queued.add(task); return task; };
  globalThis.clearTimeout = task => queued.delete(task);
  let loads = 0;
  const load = async () => { loads++; return true; };
  startProjectStorage(load)();
  const stop = startProjectStorage(load);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(loads, 1, 'StrictMode remount reads the list once');
  assert.equal(queued.size, 1);
  stop();
  assert.equal(queued.size, 0, 'unmount cancels pending maintenance');
  const cancel = startProjectStorage(async () => false);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(queued.size, 0, 'skip maintenance after a failed read');
  cancel();
} finally {
  globalThis.setTimeout = originalTimeout;
  globalThis.clearTimeout = originalClear;
}
console.log('PASS local project startup and cancellation');

const { act, create } = renderer;
let state, tree;
function Projects() {
  state = api.useProjectState();
  return null;
}
const other = { ...project, id: 'other', notes: [{
  id: 'pin', text: 'keep me', images: [], tags: [], coords: { lat: 28, lng: 112 }
}] };
await api.saveProject(other);
await act(async () => { tree = create(React.createElement(Projects)); });
await act(async () => { await state.loadProjects(); await state.selectProject(project.id); });
await act(async () => { await state.renameProject(other.id, 'renamed'); });
assert.equal(state.activeProject.id, project.id);
assert.equal(state.currentProjectId, project.id);
const summary = state.projectSummaries.find(p => p.id === other.id);
assert.equal(summary.name, 'renamed');
assert.equal(summary.notesCount, 1);
assert.equal('notes' in summary, false);
assert.equal((await api.loadProject(other.id)).notes[0].text, 'keep me');
await assert.rejects(state.renameProject('missing', 'never saved'), /Project not found/);
assert.equal(await api.loadProject('missing'), null);
await act(async () => { await state.renameProject(project.id, 'active'); });
assert.equal(state.activeProject.name, 'active');
console.log('PASS project rename keeps notes and selection, missing project is not recreated');

const { get, set } = await import('idb-keyval');
const asset = 'img-shared';
const key = 'mapp-image-' + asset;
await set(key, 'data:image/png;base64,YQ==');
await act(async () => {
  await state.updateProject({
    ...state.activeProject,
    notes: ['a', 'b', 'c'].map(id => ({ ...other.notes[0], id, images: [asset] }))
  });
});
let copyId;
await act(async () => { copyId = await state.duplicateProject(state.activeProject, 'Copy'); });
const before = state.activeProject;
await act(async () => {
  await state.deleteNotesFromProject(copyId, ['a']);
  await state.deleteNotesFromProject(project.id, ['missing']);
});
assert.equal(state.activeProject, before);
await act(async () => { await state.deleteNotesFromProject(project.id, ['a', 'b', 'b']); });
assert.deepEqual(state.activeProject.notes.map(note => note.id), ['c']);
assert.ok(await get(key));
await act(async () => { await state.deleteNotesFromProject(project.id, ['c']); });
assert.equal((await api.loadProject(project.id)).notes.length, 0);
assert.ok(await get(key), 'copy still uses the image');
await act(async () => { await state.selectProject(copyId); });
await act(async () => {
  await state.deleteNotesFromProject(copyId, state.activeProject.notes.map(note => note.id));
});
assert.equal(await get(key), undefined, 'last reference released');
act(() => tree.unmount());
console.log('PASS batch deletion and shared project media');

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import 'fake-indexeddb/auto';

const result = await build({
  stdin: { contents: `
    export * from './utils/permissions/projectStorage';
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

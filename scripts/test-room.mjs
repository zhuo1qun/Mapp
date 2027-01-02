import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import 'fake-indexeddb/auto';

const result = await build({
  stdin: { contents: `
    export * from './features/room/roomApi';
    export * from './features/room/roomProject';
    export * from './features/room/roomMedia';
    export * from './features/room/roomArchive';
    export { copyProject } from './utils/projectCopy';
    export * from './features/room/useRoomRealtime';
    export { loadImage, loadProject, saveUserProject } from './utils/persistence/storage';
  `, resolveDir: process.cwd() },
  define: { 'import.meta.env': JSON.stringify({ VITE_SUPABASE_URL: 'test', VITE_SUPABASE_PUBLISHABLE_KEY: 'test' }) },
  bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external'
});

const calls = [];
let signal, status, subscribed = false, remote = true, downloads = 0;
const photo = 'room/member/photo.webp';
const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
const snapshot = {
  id: 'room', name: 'Test', version: 3, owner: true, online: 2, capacity: 4,
  points: [{ id: 'pin', createdAt: 10, mine: true, revision: 2,
    body: { photos: [photo], text: 'X', emoji: '', tags: [], coords: { lat: 28, lng: 112 } } }]
};
const client = {
  auth: { getSession: async () => ({ data: { session: { user: { id: 'member' } } } }) },
  rpc: async (name, { action, args }) => {
    assert.equal(name, 'mapp_room');
    calls.push({ action, args });
    return { data: ['close', 'release', 'leave'].includes(action) ? null : snapshot };
  },
  storage: { from(name) {
    assert.equal(name, 'room-media');
    return { download: async path => {
      assert.equal(path, photo);
      assert.ok(remote);
      downloads++;
      return { data: new Blob([Buffer.from(pixel, 'base64')], { type: 'image/png' }) };
    } };
  } },
  channel: () => ({
    on(event, filter, fn) {
      assert.equal(filter.filter, 'id=eq.room');
      signal = fn;
      return this;
    },
    subscribe(fn) { subscribed = true; status = fn; return this; }
  }),
  removeChannel() { subscribed = false; }
};
const mod = { exports: {} };
const require = createRequire(import.meta.url);
new Function('module', 'require', result.outputFiles[0].text)(mod, name =>
  name === '@supabase/supabase-js' ? { createClient: () => client } : require(name));
const lib = mod.exports;
globalThis.FileReader = class {
  async readAsDataURL(blob) {
    this.result = 'data:' + blob.type + ';base64,' + Buffer.from(await blob.arrayBuffer()).toString('base64');
    this.onload();
  }
};
globalThis.Image = class {
  width = 1; height = 1;
  set src(value) { queueMicrotask(() => this.onload?.()); }
};
const api = lib.createRoomApi();
await assert.rejects(api.join('code', 'wrong'), /邀请已过期/);
assert.equal(calls.at(-1).action, 'leave');
assert.equal(downloads, 0);
const room = await api.restore({ id: 'room', owner: false });
const [note] = lib.projectOf(room).notes;
assert.equal(note.images[0], note.media[0].assetId);
assert.equal(note.images[0], note.imageRefs[0].assetId);
assert.equal(lib.mergeRoom(room, { ...room, version: 2 }), room);
assert.equal(lib.mergeRoom(room, { ...room, online: 1 }).online, 1);
const foreign = { ...room, points: [{ ...room.points[0], mine: false }] };
assert.equal(lib.roomPermissions(foreign).editable(note), false);
await assert.rejects(api.write(foreign, 'edit', note), /保存到本地/);
await api.write(room, 'edit', note);
assert.deepEqual(calls.at(-1).args.body.photos, [photo]);
assert.equal(calls.at(-1).args.revision, 2);
assert.deepEqual(await lib.pointPhotos(room, { ...note, media: [] }), []);
assert.equal(downloads, 1);

const save = project => lib.saveUserProject(project);
await assert.rejects(lib.archiveRoom(api, room.id, async () => {}, true), /本地保存校验失败/);
assert.equal(calls.at(-1).action, 'archive');
await assert.rejects(lib.archiveRoom(api, room.id, async () => { throw Error('quota'); }, true), /quota/);
assert.equal(calls.at(-1).action, 'archive');
const partial = await lib.saveRoomCopy(foreign, save, 'point', note.id);
assert.notEqual(partial.notes[0].id, note.id);
const member = await lib.archiveRoom(api, room.id, save, false, 'Member copy');
assert.equal(member.copy.name, 'Member copy');
const original = {
  ...member.copy, builtinExampleId: 'starter-board',
  notes: [{ ...member.copy.notes[0], groupId: 'frame', groupIds: ['frame'], boardX: 47 }],
  frames: [{ id: 'frame' }],
  graphFrameLayers: { order: ['frame'], hidden: ['frame'], weights: { frame: 0.5 } }
};
const duplicate = lib.copyProject(original, 'Personal');
assert.notEqual(duplicate.id, original.id);
assert.equal(duplicate.builtinExampleId, undefined);
const frameId = duplicate.frames[0].id;
assert.notEqual(frameId, 'frame');
assert.equal(duplicate.notes[0].groupId, frameId);
assert.deepEqual(duplicate.notes[0].groupIds, [frameId]);
assert.equal(duplicate.notes[0].boardX, 47);
assert.deepEqual(duplicate.graphFrameLayers, { order: [frameId], hidden: [frameId], weights: { [frameId]: 0.5 } });
assert.equal(original.notes[0].groupId, 'frame');
assert.equal(calls.at(-1).action, 'read');
const conflict = await lib.archiveRoom({ ...api, close: async () => { throw Error('version'); } }, room.id, save, true);
assert.equal(conflict.closeError, 'version');
const closed = await lib.archiveRoom(api, room.id, save, true);
assert.deepEqual(calls.at(-1), { action: 'close', args: { room: 'room', version: 3 } });
assert.equal(closed.closeError, null);
await api.release(room.id);
remote = false;
for (const project of [partial, member.copy, conflict.copy, closed.copy]) {
  const restored = await lib.loadProject(project.id);
  assert.equal(await lib.loadImage(restored.notes[0].images[0]), 'data:image/png;base64,' + pixel);
}

let heartbeat;
globalThis.window = Object.assign(new EventTarget(), {
  setInterval(fn, ms) { assert.equal(ms, 25000); heartbeat = fn; return 1; },
  clearInterval() { heartbeat = undefined; }
});
const reads = [], updates = [], errors = [];
const stop = lib.watchRoom({ read: () => new Promise((resolve, reject) => reads.push({ resolve, reject })) },
  room.id, { merge: r => updates.push(r), live() {}, fail: message => errors.push(message) });
status(true);
signal();
window.dispatchEvent(new Event('focus'));
assert.equal(reads.length, 1);
reads[0].resolve(room);
await Promise.resolve();
assert.equal(reads.length, 2);
reads[1].reject(Error('offline'));
await Promise.resolve();
assert.deepEqual(errors, ['offline']);
window.dispatchEvent(new Event('online'));
reads[2].resolve(room);
await Promise.resolve();
heartbeat();
stop();
reads[3].resolve(room);
await Promise.resolve();
window.dispatchEvent(new Event('focus'));
assert.equal(reads.length, 4);
assert.equal(updates.length, 2);
assert.equal(subscribed, false);
assert.equal(heartbeat, undefined);
console.log('PASS room access, photo reuse, local archive, close conflicts and reconnect cleanup');

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { createRequire } from 'node:module';

const wasm = readFileSync('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm');
const model = readFileSync('public/models/BritishWerewolf/U-2-Netp/onnx/model.onnx');
const source = stripTypeScriptTypes(readFileSync('utils/resources/cutoutAssets.ts', 'utf8')
  .replace(/^import wasmUrl .*;/m, "const wasmUrl = '/engine.wasm';"));
let id = 0;
const reload = () => import('data:text/javascript;base64,' + Buffer.from(source).toString('base64') + '#' + ++id);
const store = new Map();
globalThis.caches = { open: async () => ({
  match: async url => store.get(url)?.clone(),
  put: async (url, response) => store.set(url, response)
}) };
let requests = 0;
globalThis.fetch = async url => {
  requests++;
  return new Response(url.endsWith('.wasm') ? wasm : model);
};
const api = await reload();
const noop = () => {};
await assert.rejects(api.ensureCutoutAssets(noop, async () => false), api.CutoutCancelled);
assert.equal(requests, 0);
const progress = [];
const first = api.ensureCutoutAssets(n => progress.push(n), async request => request.bytes === 17517472);
assert.equal(first, api.ensureCutoutAssets(noop));
await first;
assert.equal(progress.at(-1), 99);
assert.equal(requests, 2);
const next = await reload();
await next.ensureCutoutAssets(noop, assert.fail);
assert.equal(requests, 2);
store.delete('/engine.wasm');
const partial = await reload();
const fetchAsset = globalThis.fetch;
globalThis.fetch = async () => new Response('truncated');
await assert.rejects(partial.ensureCutoutAssets(noop), /大小异常/);
globalThis.fetch = fetchAsset;
const files = await partial.ensureCutoutAssets(noop, async request => request.bytes === 12942611);
assert.equal(requests, 3);
delete globalThis.caches;
const privateTab = await reload();
await privateTab.ensureCutoutAssets(noop);
await privateTab.ensureCutoutAssets(noop, assert.fail);
assert.equal(requests, 5);
const ort = createRequire(import.meta.url)('onnxruntime-web/wasm');
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmBinary = await files.wasm.arrayBuffer();
const session = await ort.InferenceSession.create(await files.model.arrayBuffer(), { executionProviders: ['wasm'] });
const result = await session.run({ 'input.1': new ort.Tensor('float32', new Float32Array(3*320*320), [1,3,320,320]) }, ['1959']);
assert.equal(result['1959'].data.length, 320*320);
assert.ok(result['1959'].data.every(Number.isFinite));
await session.release();
console.log('PASS cutout download, cache, retry and WASM inference');

import type { ConfirmDownload } from './downloadRequest';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';

const assets = [
  { name: '抠图模型', url: '/models/BritishWerewolf/U-2-Netp/onnx/model.onnx', cache: 'ai-models', size: 4_574_861 },
  { name: '推理引擎', url: wasmUrl, cache: 'ai-runtime', size: 12_942_611 }
];
type Asset = typeof assets[number];
export type CutoutAssets = { model: Blob; wasm: Blob };
export class CutoutCancelled extends Error {}
let available: CutoutAssets | undefined;
let pending: Promise<CutoutAssets> | undefined;

async function cached(asset: Asset) {
  try {
    const response = await (await caches.open(asset.cache)).match(asset.url);
    const blob = await response?.blob();
    if (blob?.size === asset.size) return blob;
  } catch { /* Private browsing may disable Cache Storage. */ }
}

export async function hasCutoutAssets() {
  if (available) return true;
  // Inspect headers only. Opening the app must not read every model into memory.
  try {
    return (await Promise.all(assets.map(async asset => {
      const response = await (await caches.open(asset.cache)).match(asset.url);
      if (!response) return false;
      const size = response.headers.get('content-length');
      return size ? Number(size) === asset.size : (await response.blob()).size === asset.size;
    }))).every(Boolean);
  } catch { return false; }
}

async function download(asset: Asset, report: (bytes: number) => void) {
  const response = await fetch(asset.url);
  if (!response.ok || !response.body) throw new Error(asset.name + '下载失败，请检查网络后重试');
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value.slice());
    bytes += value.length;
    report(bytes);
  }
  if (bytes !== asset.size) throw new Error(asset.name + '大小异常，请重新下载');
  const blob = new Blob(chunks, { type: response.headers.get('content-type') || 'application/octet-stream' });
  try {
    await (await caches.open(asset.cache)).put(asset.url, new Response(blob, { headers: { "content-length": String(bytes) } }));
  } catch { /* Keep the session usable even when storage is full. */ }
  return blob;
}

export function ensureCutoutAssets(report: (percent: number) => void, confirmDownload?: ConfirmDownload) {
  if (available) return Promise.resolve(available);
  return pending ??= (async () => {
    const files = await Promise.all(assets.map(cached));
    const missing = assets.filter((_, i) => !files[i]);
    const total = missing.reduce((sum, file) => sum + file.size, 0);
    if (total) {
      const request = { feature: '抠图', names: missing.map(file => file.name), bytes: total, detail: '图片在本机处理。' };
      if (confirmDownload && !(await confirmDownload(request))) throw new CutoutCancelled();
      report(0);
      let loaded = 0;
      for (const [i, asset] of assets.entries()) {
        if (files[i]) continue;
        files[i] = await download(asset, bytes => report(Math.min(99, Math.floor(100 * (loaded + bytes) / total))));
        loaded += asset.size;
      }
    }
    return available = { model: files[0]!, wasm: files[1]! };
  })().finally(() => { pending = undefined; });
}

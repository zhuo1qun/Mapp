import { inspectModuleCache, persistModuleResource, resetManifest } from './moduleCache';
import type { ConfirmDownload } from './downloadRequest';
import { CutoutCancelled, ensureCutoutAssets, hasCutoutAssets } from './cutoutAssets';

export type FeatureResourceId = 'map' | 'board' | 'table' | 'editor' | 'media' | 'cutout';
export type FeatureResourceState = 'idle' | 'loading' | 'downloaded' | 'ready' | 'error';
export type FeatureResourceStage = 'waiting' | 'downloading' | 'loading' | 'initializing' | 'processing' | 'ready' | 'error';
export type FeatureResourceTask = { state: FeatureResourceState; stage: FeatureResourceStage; progress: number };

const ids: FeatureResourceId[] = ['map', 'board', 'table', 'editor', 'media', 'cutout'];
const tasks = Object.fromEntries(ids.map((id) => [id, { state: 'idle', stage: 'waiting', progress: 0 }])) as Record<FeatureResourceId, FeatureResourceTask>;
let snapshot: Record<FeatureResourceId, FeatureResourceTask> = { ...tasks };
const listeners = new Set<() => void>();
const pending = new Map<FeatureResourceId, Promise<unknown>>();
const progressTimers = new Map<FeatureResourceId, ReturnType<typeof setInterval>>();
const RESOURCE_INTENT_KEY = 'mapp-resource-download-intents-v1';
function downloadIntents(): Set<FeatureResourceId> {
  try {
    const parsed = JSON.parse(localStorage.getItem(RESOURCE_INTENT_KEY) || '[]');
    return new Set(Array.isArray(parsed) ? parsed.filter((id): id is FeatureResourceId => ids.includes(id)) : []);
  } catch { return new Set(); }
}

function setDownloadIntent(id: FeatureResourceId, active: boolean) {
  if (typeof localStorage === 'undefined') return;
  const intents = downloadIntents();
  if (active) intents.add(id); else intents.delete(id);
  try { localStorage.setItem(RESOURCE_INTENT_KEY, JSON.stringify([...intents])); } catch { /* Session only. */ }
}

function publish(id: FeatureResourceId, patch: Partial<FeatureResourceTask>) {
  tasks[id] = { ...tasks[id], ...patch };
  snapshot = { ...tasks };
  listeners.forEach((listener) => listener());
}

function stopProgress(id: FeatureResourceId) {
  const timer = progressTimers.get(id);
  if (timer) clearInterval(timer);
  progressTimers.delete(id);
}

/** 动态 import 没有字节进度；计时只属于全局任务，因此视图切换不会从头播放。 */
function startModuleProgress(id: FeatureResourceId) {
  stopProgress(id);
  const startedAt = performance.now();
  const initialProgress = tasks[id].state === 'downloaded' ? 92 : Math.max(8, tasks[id].progress);
  publish(id, { state: 'loading', stage: 'loading', progress: initialProgress });
  const timer = setInterval(() => {
    const elapsed = performance.now() - startedAt;
    publish(id, { progress: Math.max(tasks[id].progress, Math.min(92, Math.floor(8 + 84 * (1 - Math.exp(-elapsed / 1900))))) });
  }, 100);
  progressTimers.set(id, timer);
}

function tracked<T>(id: FeatureResourceId, loader: () => Promise<T>): Promise<T> {
  const existing = pending.get(id) as Promise<T> | undefined;
  if (existing) return existing;
  setDownloadIntent(id, true);
  startModuleProgress(id);
  const request = loader().then(async (value) => {
    stopProgress(id);
    // Explicit downloads should reach Cache Storage before the UI clears the intent.
    await persistModuleResource(id).catch(() => {});
    publish(id, { state: 'ready', stage: 'ready', progress: 100 });
    setDownloadIntent(id, false);
    return value;
  }).catch((error) => {
    pending.delete(id);
    stopProgress(id);
    publish(id, { state: 'error', stage: 'error' });
    throw error;
  });
  pending.set(id, request);
  return request;
}

export const loadMapResource = () => tracked('map', () => import('../../components/MapView'));
export const loadBoardResource = () => tracked('board', () => import('../../components/BoardView'));
export const loadTableResource = () => tracked('table', () => import('../../components/TableView'));
export const loadEditorResource = () => tracked('editor', () => import('../../components/NoteEditor'));
export const loadDrawingResource = () => import('../../components/DrawingCanvas');
export const loadCameraResource = () => import('../../components/map/overlays/CameraCaptureDialog');
export const loadMediaDetailResource = () => import('../../components/note-editor/MediaDetailWindow');
export const loadMediaToolsResource = () => tracked('media', () => Promise.all([import('../../components/DrawingCanvas'), import('../../components/map/overlays/CameraCaptureDialog'), import('../../components/note-editor/MediaDetailWindow')]));

export async function prepareCutout(confirmDownload?: ConfirmDownload) {
  try {
    const files = await ensureCutoutAssets(progress => {
      publish('cutout', { state: 'loading', stage: 'downloading', progress });
    }, confirmDownload);
    if (tasks.cutout.state !== 'ready') publish('cutout', { state: 'downloaded', stage: 'waiting', progress: 100 });
    return files;
  } catch (error) {
    if (!(error instanceof CutoutCancelled)) publish('cutout', { state: 'error', stage: 'error' });
    throw error;
  }
}

export async function loadCutoutResource() {
  await prepareCutout();
}

export function reportCutoutRuntime(stage: 'initializing' | 'processing' | 'ready' | 'error', progress?: number) {
  publish('cutout', {
    state: stage === 'ready' ? 'ready' : stage === 'error' ? 'error' : 'loading',
    stage,
    progress: progress == null ? tasks.cutout.progress : Math.max(0, Math.min(100, progress))
  });
}

/** 刷新后按当前构建的哈希清单恢复“已下载”；旧版本同名前缀不会被误判。 */
async function hydratePersistedResourceState() {
  if (typeof window !== 'undefined') {
    try { if (downloadIntents().has('cutout')) setDownloadIntent('cutout', false); } catch { /* Storage unavailable. */ }
    const found = await hasCutoutAssets();
    if (found && tasks.cutout.state === 'idle') publish('cutout', { state: 'downloaded', stage: 'waiting', progress: 100 });
    if (!found && tasks.cutout.state === 'downloaded') publish('cutout', { state: 'idle', stage: 'waiting', progress: 0 });
  }
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    await inspectModuleCache((id, found) => {
      if (found && tasks[id].state === 'idle') publish(id, { state: 'downloaded', stage: 'waiting', progress: 100 });
      if (!found && tasks[id].state === 'downloaded') publish(id, { state: 'idle', stage: 'waiting', progress: 0 });
    });

    // 页面或浏览器在下载中被关闭时，下次启动自动恢复未完成的用户请求。
    const resumeLoaders: Record<FeatureResourceId, () => Promise<unknown>> = {
      map: loadMapResource,
      board: loadBoardResource,
      table: loadTableResource,
      editor: loadEditorResource,
      media: loadMediaToolsResource,
      cutout: loadCutoutResource
    };
    for (const id of downloadIntents()) {
      if (id === 'cutout') continue;
      if (tasks[id].state === 'downloaded' || tasks[id].state === 'ready') {
        setDownloadIntent(id, false);
        continue;
      }
      void resumeLoaders[id]().catch(() => {});
    }
  } catch {
    // 未注册 Service Worker、开发环境或离线清单不可用时保持 idle，实际加载仍可正常进行。
  }
}

export const featureResourceSnapshot = () => snapshot;
export function subscribeFeatureResources(listener: () => void): () => void { listeners.add(listener); return () => listeners.delete(listener); }

/** Re-check actual Cache Storage whenever the resource window is opened or restored. */
export async function refreshFeatureResourceState() {
  resetManifest();
  await hydratePersistedResourceState();
}

void hydratePersistedResourceState();

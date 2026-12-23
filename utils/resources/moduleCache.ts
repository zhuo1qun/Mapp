import type { FeatureResourceId } from './featureResources';

type ViteManifestEntry = { file: string; imports?: string[]; dynamicImports?: string[] };
type ViteManifest = Record<string, ViteManifestEntry>;

const moduleSources: Partial<Record<FeatureResourceId, string[]>> = {
  map: ['components/MapView.tsx'],
  board: ['components/BoardView.tsx'],
  table: ['components/TableView.tsx'],
  editor: ['components/NoteEditor.tsx'],
  media: ['components/DrawingCanvas.tsx', 'components/map/overlays/CameraCaptureDialog.tsx', 'components/note-editor/MediaDetailWindow.tsx']
};

let manifestRequest: Promise<ViteManifest | null> | null = null;
function currentManifest(): Promise<ViteManifest | null> {
  manifestRequest ??= fetch('/.vite/manifest.json', { cache: 'no-cache' })
    .then((response) => response.ok ? response.json() as Promise<ViteManifest> : null)
    .catch(() => null);
  return manifestRequest;
}

function collectManifestFiles(manifest: ViteManifest, key: string, files: Set<string>) {
  const entry = manifest[key];
  if (!entry || files.has(entry.file)) return;
  files.add(entry.file);
  for (const importedKey of entry.imports || []) collectManifestFiles(manifest, importedKey, files);
}

function moduleFiles(manifest: ViteManifest, id: FeatureResourceId) {
  const files = new Set<string>();
  for (const source of moduleSources[id] || []) {
    const key = Object.keys(manifest).find(candidate => candidate.endsWith(source));
    if (!key) return new Set<string>();
    collectManifestFiles(manifest, key, files);
  }
  return files;
}

export async function persistModuleResource(id: FeatureResourceId) {
  const sources = moduleSources[id];
  if (!sources || !('caches' in window)) return;
  const manifest = await currentManifest();
  if (!manifest) return;
  const files = moduleFiles(manifest, id);
  const cache = await caches.open('app-modules');
  await Promise.all([...files].map(async (file) => {
    const url = new URL(file, window.location.origin).href;
    if (!(await cache.match(url))) await cache.add(url);
  }));
}

async function cacheContains(cache: Cache, file: string | null): Promise<boolean> {
  if (!file) return false;
  return !!(await cache.match(new URL(file, window.location.origin).href));
}


export function resetManifest() {
  manifestRequest = null;
}

export async function inspectModuleCache(report: (id: FeatureResourceId, found: boolean) => void) {
  const manifest = await currentManifest();
  if (!manifest) return;
  const cache = await caches.open('app-modules');
  await Promise.all((Object.keys(moduleSources) as FeatureResourceId[]).map(async id => {
    const files = moduleFiles(manifest, id);
    const found = files.size > 0 && (await Promise.all([...files].map(file => cacheContains(cache, file)))).every(Boolean);
    report(id, found);
  }));
}

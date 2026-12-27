import { checkStorageUsage, cleanupCorruptedImages, migrateFromOldFormat } from './storage';

/** Only run after the initial local read. Detailed media scans belong to storage diagnostics. */
export function startProjectStorage(loadProjects: () => Promise<boolean>) {
  const controller = new AbortController();
  const { signal } = controller;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function maintain() {
    await migrateFromOldFormat();
    if (signal.aborted) return;
    await cleanupCorruptedImages();
    if (signal.aborted) return;
    const usage = await checkStorageUsage();
    if (usage && usage.percentage > 80) console.warn('Browser storage usage exceeds 80%');
  }

  // Let StrictMode cancel its first mount before opening IndexedDB.
  void Promise.resolve().then(async () => {
    if (signal.aborted) return;
    if (await loadProjects() && !signal.aborted) {
      timer = setTimeout(() => {
        void maintain().catch(error => console.warn('Local storage maintenance failed:', error));
      }, 200);
    }
  }).catch(error => console.warn('Skipping storage maintenance:', error));

  return () => {
    controller.abort();
    clearTimeout(timer);
  };
}

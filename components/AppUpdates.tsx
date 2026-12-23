import React, { useSyncExternalStore } from 'react';
import { RefreshCw } from 'lucide-react';
import { registerSW } from 'virtual:pwa-register';

declare const __MAPP_BUILD__: string;
let registration: ServiceWorkerRegistration | undefined;
let deferred: ServiceWorker | null = null;
let state = { message: '', visible: false, checking: false, applying: false };
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
function publish(patch: Partial<typeof state>) {
  state = { ...state, ...patch };
  listeners.forEach(fn => fn());
}
const snapshot = () => state;
function ready(manual = false) {
  const worker = registration?.waiting;
  if (!worker) return false;
  publish({ message: '新版本已就绪', visible: manual || deferred !== worker });
  return true;
}
async function check(manual = false) {
  if (state.applying || ready(manual) || state.checking) return;
  if (!registration) {
    if (manual) publish({ message: import.meta.env.DEV ? '本地开发版使用热更新' : '更新服务尚不可用，请稍后重试' });
    return;
  }
  publish({ checking: true, message: '正在检查更新…' });
  try {
    await registration.update();
    const installing = registration.installing;
    if (installing) {
      const changed = () => {
        if (installing.state === 'redundant') publish({ message: '下载失败，请重试' });
        if (installing.state === 'activated') publish({ message: '已是最新版本' });
        if (installing.state === 'installed') ready(manual);
      };
      installing.addEventListener('statechange', changed);
      publish({ message: '正在下载更新…' });
    } else if (!ready(manual)) publish({ message: '已是最新版本' });
  } catch { publish({ message: '检查失败，请检查网络后重试' }); }
  finally { publish({ checking: false }); }
}
export function startUpdates() {
  registerSW({
    immediate: true,
    onRegisteredSW(_url, reg) {
      registration = reg;
      if (!reg) return;
      void check();
      const resume = () => { if (!document.hidden) void check(); };
      document.addEventListener('visibilitychange', resume);
      window.addEventListener('focus', resume);
      window.addEventListener('pageshow', resume);
      window.addEventListener('online', resume);
    },
    onNeedRefresh() { ready(); },
    onRegisterError() { publish({ message: '更新服务暂不可用' }); }
  });
}
function apply() {
  const worker = registration?.waiting;
  if (!worker) { location.reload(); return; }
  publish({ applying: true });
  const reload = () => location.reload();
  navigator.serviceWorker.addEventListener('controllerchange', reload, { once: true });
  worker.postMessage({ type: 'SKIP_WAITING' });
  window.setTimeout(() => {
    navigator.serviceWorker.removeEventListener('controllerchange', reload);
    publish({ applying: false, message: '更新超时，请重试' });
  }, 12000);
}
export function UpdateSettings() {
  const { message, checking, applying } = useSyncExternalStore(subscribe, snapshot);
  return <div className="mt-3 flex items-center justify-between gap-2 border-t border-gray-400/20 pt-3 text-xs">
    <div>当前版本 {__MAPP_BUILD__}<div role="status" className="mt-1 opacity-70">{message}</div></div>
    <button type="button" disabled={checking || applying} onClick={() => void check(true)} className="chrome-menu-item flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 hover:bg-black/5">
      <RefreshCw size={14} className={checking ? 'animate-spin' : ''} />检查更新
    </button>
  </div>;
}
export function UpdateNotice() {
  const { visible, applying } = useSyncExternalStore(subscribe, snapshot);
  if (!visible) return null;
  return <aside role="dialog" aria-label="Mapp 更新" data-workspace-transient className="fixed bottom-6 left-1/2 z-[200000] w-80 max-w-[92vw] -translate-x-1/2 rounded-2xl border border-white/60 bg-white/95 p-4 text-sm text-gray-800 shadow-xl backdrop-blur-xl">
    <strong>Mapp 新版本已就绪</strong>
    <p className="my-2 text-xs text-gray-600">更新会刷新页面，请先保存正在编辑的内容。</p>
    <div className="flex justify-end gap-2">
      <button type="button" disabled={applying} className="rounded-xl px-3 py-2 hover:bg-black/5" onClick={() => {
        deferred = registration?.waiting ?? null;
        publish({ visible: false });
      }}>稍后更新</button>
      <button type="button" disabled={applying} className="rounded-xl bg-gray-900 px-4 py-2 text-white" onClick={apply}>{applying ? '正在更新…' : '立即更新'}</button>
    </div>
  </aside>;
}

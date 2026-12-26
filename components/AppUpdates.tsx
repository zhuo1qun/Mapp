import { useMessages } from '../utils/i18n';
import React, { useSyncExternalStore } from 'react';
import { RefreshCw } from 'lucide-react';


declare const __MAPP_BUILD__: string;
let registration: ServiceWorkerRegistration | undefined;
let deferred = '';
let target = '';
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
async function inspectRelease() {
  const page = new URL(location.href);
  page.searchParams.set('_mapp', String(Date.now()));
  const res = await fetch(page, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw Error();
  const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
  const version = doc.querySelector<HTMLMetaElement>('meta[name="mapp-build"]')?.content;
  const entry = doc.querySelector<HTMLScriptElement>('script[type="module"][src]')?.getAttribute('src');
  if (!version || !entry) throw Error();
  return { version, entry: new URL(entry, res.url), page };
}
async function check(manual = false) {
  if (state.checking || state.applying) return;
  if (import.meta.env.DEV) return publish({ message: '本地开发版使用热更新' });
  publish({ checking: true, message: '正在检查更新…' });
  try {
    const { version } = await inspectRelease();
    target = version;
    const newer = version > __MAPP_BUILD__;
    publish({ visible: newer && (manual || deferred !== version), message: newer ? '新版本已就绪' : '已是最新版本' });
    if (registration && !registration.installing) void registration.update().catch(() => {});
  } catch { publish({ message: '检查失败，请检查网络后重试' }); }
  finally { publish({ checking: false }); }
}
export function startUpdates() {
  if (import.meta.env.DEV) return;
  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js', { updateViaCache: 'none' })
      .then(reg => { registration = reg; }).catch(() => {});
  }
  const resume = () => { if (!document.hidden) void check(); };
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('focus', resume);
  window.addEventListener('pageshow', resume);
  window.addEventListener('online', resume);
  resume();
}
async function apply() {
  if (state.applying) return;
  publish({ applying: true });
  try {
    const { version, entry, page } = await inspectRelease();
    if (version <= __MAPP_BUILD__) return publish({ applying: false, visible: false, message: '已是最新版本' });
    const js = await fetch(entry, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!js.ok || !js.headers.get('content-type')?.includes('javascript') || !(await js.text()).trim()) throw Error();
    registration?.waiting?.postMessage({ type: 'SKIP_WAITING' });
    page.searchParams.set('_mapp', version);
    location.replace(page.href);
  } catch { publish({ applying: false, message: '新版暂时无法加载，请稍后重试' }); }
}
export function UpdateSettings() {
  const msg = useMessages();
  const { message, checking, applying } = useSyncExternalStore(subscribe, snapshot);
  return <div className="mt-3 flex items-center justify-between gap-2 border-t border-gray-400/20 pt-3 text-xs">
    <div>{msg("当前版本")} {__MAPP_BUILD__}<div role="status" className="mt-1 opacity-70">{msg(message)}</div></div>
    <button type="button" disabled={checking || applying} onClick={() => void check(true)} className="chrome-menu-item flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 hover:bg-black/5">
      <RefreshCw size={14} className={checking ? 'animate-spin' : ''} />{msg("检查更新")}
    </button>
  </div>;
}
export function UpdateNotice() {
  const msg = useMessages();
  const { visible, applying, message } = useSyncExternalStore(subscribe, snapshot);
  if (!visible) return null;
  return <aside role="dialog" aria-label={msg("Mapp 更新")} data-workspace-transient className="fixed bottom-6 left-1/2 z-[200000] w-80 max-w-[92vw] -translate-x-1/2 rounded-2xl border border-white/60 bg-white/95 p-4 text-sm text-gray-800 shadow-xl backdrop-blur-xl">
    <strong>Mapp {msg(message)}</strong>
    <p className="my-2 text-xs text-gray-600">{msg("更新会刷新页面，请先保存正在编辑的内容。")}</p>
    <div className="flex justify-end gap-2">
      <button type="button" disabled={applying} className="rounded-xl px-3 py-2 hover:bg-black/5" onClick={() => {
        deferred = target;
        publish({ visible: false });
      }}>{msg("稍后更新")}</button>
      <button type="button" disabled={applying} className="rounded-xl bg-gray-900 px-4 py-2 text-white" onClick={apply}>{applying ? msg("正在更新…") : msg("立即更新")}</button>
    </div>
  </aside>;
}

import { useMessages } from '../utils/i18n';
import { usePanelPermissions, type PermissionState } from './hooks/usePanelPermissions';
import React, { useEffect, useSyncExternalStore } from 'react';
import { Camera, Check, ChevronRight, Clipboard, Compass, Download, HardDrive, Loader2, MapPin, PackageCheck } from 'lucide-react';
import {
  featureResourceSnapshot,
  loadBoardResource,
  loadCutoutResource,
  loadEditorResource,
  loadMapResource,
  loadMediaToolsResource,
  loadTableResource,
  refreshFeatureResourceState,
  subscribeFeatureResources,
  type FeatureResourceId,
  type FeatureResourceState
} from '../utils/resources/featureResources';
const resourceLoaders = {
  map: loadMapResource,
  board: loadBoardResource,
  table: loadTableResource,
  editor: loadEditorResource,
  media: loadMediaToolsResource,
  cutout: loadCutoutResource
} as const;

type ResourceId = FeatureResourceId;

const resources: Array<{ id: ResourceId; title: string; detail: string; optional?: boolean }> = [
  { id: 'map', title: 'Mapping 视图', detail: '地图、点位、聚类与位置工具' },
  { id: 'board', title: 'Board 视图', detail: '画布、便签、框选与待定框' },
  { id: 'table', title: 'Table 视图', detail: '表格、筛选与数据关联' },
  { id: 'editor', title: '编辑组件', detail: '正文、媒体栏与属性编辑' },
  { id: 'media', title: '高级媒体工具', detail: '涂鸦、相机与图片详情', optional: true },
  { id: 'cutout', title: 'AI 抠图组件', detail: '模型和推理引擎共约 17.5 MB，图片在本机处理', optional: true }
];

export function ResourcePermissionsPanel({ themeColor }: { themeColor: string }) {
  const msg = useMessages();
  const { permissions, storageText, locationAvailability, requestPermission } = usePanelPermissions();
  const resourceStates = useSyncExternalStore(subscribeFeatureResources, featureResourceSnapshot, featureResourceSnapshot);
  useEffect(() => {
    void refreshFeatureResourceState();
    const refreshResources = () => void refreshFeatureResourceState();
    const refreshVisibleResources = () => {
      if (document.visibilityState === 'visible') refreshResources();
    };
    window.addEventListener('focus', refreshResources);
    document.addEventListener('visibilitychange', refreshVisibleResources);
    return () => {
      window.removeEventListener('focus', refreshResources);
      document.removeEventListener('visibilitychange', refreshVisibleResources);
    };
  }, []);

  const loadResource = async (id: ResourceId) => {
    try { await resourceLoaders[id](); } catch { /* The resource row offers retry. */ }
  };
  const downloadAllResources = async () => {
    await Promise.all(resources.filter(({ id }) => ['idle', 'error'].includes(resourceStates[id].state))
      .map(({ id }) => loadResource(id)));
    await refreshFeatureResourceState();
  };

  const statusText = (state: FeatureResourceState) => state === 'ready' ? '已就绪' : state === 'downloaded' ? '已下载' : state === 'loading' ? '加载中' : state === 'error' ? '重试' : '加载';
  const permissionText = (state: PermissionState) => ({ granted: '已允许', denied: '已拒绝', prompt: '未授权', unsupported: '不支持', unknown: '待确认' }[state]);
  const permissionItems = [
    { id: 'location', title: msg("位置"), detail: '点击获取一次当前位置，检测定位是否可用', icon: MapPin },
    { id: 'orientation', title: msg("方向与运动"), detail: '当前位置标记的朝向指示', icon: Compass },
    { id: 'camera', title: msg("相机"), detail: '点击授权会短暂开启相机，不拍照', icon: Camera },
    { id: 'clipboard', title: msg("剪贴板读取"), detail: '点击将读取一次剪贴板，不保存内容', icon: Clipboard },
    { id: 'storage', title: msg("持久存储"), detail: storageText, icon: HardDrive }
  ];

  return <div className="space-y-5 pb-2">
    <section>
      <div className="mb-2 flex items-center justify-between gap-3 px-1">
        <div><h3 className="text-sm font-bold text-gray-800">{msg("功能资源")}</h3><p className="text-xs text-gray-500">{msg("全部下载包含可选抠图组件（约 17.5 MB）。")}</p></div>
        <button type="button" className="shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-theme-chrome-fg" style={{ backgroundColor: themeColor }} onClick={() => void downloadAllResources()}>{msg("下载全部")}</button>
      </div>
      <div>
        {resources.map((item, index) => {
          const task = resourceStates[item.id];
          const state = task.state;
          const stateDetail = state === 'loading' ? task.stage === 'downloading' ? `${task.progress}%` : task.stage === 'processing' ? '处理中' : '准备中' : state === 'downloaded' ? '已下载' : state === 'ready' ? '已就绪' : '';
          return <div key={item.id} className={`flex items-center gap-3 px-1 py-3 ${index ? 'border-t border-gray-300/35' : ''}`}>
            <span className="flex h-9 w-7 shrink-0 items-center justify-center text-gray-500"><PackageCheck size={18} /></span>
            <span className="min-w-0 flex-1"><span className="flex items-center gap-1.5 text-sm font-semibold text-gray-800">{msg(item.title)}{item.optional ? <span className="text-[10px] font-medium text-gray-400">{msg("可选")}</span> : null}</span><span className="block text-xs text-gray-500">{msg(item.detail)}{stateDetail ? ` · ${msg(stateDetail)}` : ''}</span></span>
            <button type="button" disabled={state === 'loading' || state === 'ready' || (item.id === 'cutout' && state === 'downloaded')} onClick={() => void loadResource(item.id)} className="flex min-w-[4.5rem] items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-100 disabled:opacity-70">{state === 'loading' ? <Loader2 size={13} className="animate-spin" /> : state === 'ready' || (item.id === 'cutout' && state === 'downloaded') ? <Check size={13} /> : <Download size={13} />}{state === 'downloaded' ? item.id === 'cutout' ? msg("已下载") : msg("加载") : msg(statusText(state))}</button>
          </div>;
        })}
      </div>
    </section>
    <section>
      <div className="mb-2 px-1"><h3 className="text-sm font-bold text-gray-800">{msg("权限")}</h3><p className="text-xs text-gray-500">{msg("点击对应项申请或检测。已拒绝的权限可在浏览器网站设置中修改。")}</p></div>
      <div>
        {permissionItems.map((item, index) => { const Icon = item.icon; const state = permissions[item.id]; const status = item.id === 'location' && state === 'granted' ? (locationAvailability === 'available' ? '定位可用' : locationAvailability === 'unavailable' ? '定位不可用' : locationAvailability === 'checking' ? '检测中…' : '已允许') : permissionText(state); const statusOk = state === 'granted' && (item.id !== 'location' || locationAvailability === 'available'); return <button key={item.id} type="button" disabled={(statusOk && item.id !== 'orientation') || state === 'unsupported' || (item.id === 'location' && locationAvailability === 'checking')} onClick={() => void requestPermission(item.id)} className={`flex w-full items-center gap-3 px-1 py-3 text-left hover:opacity-75 disabled:cursor-default ${index ? 'border-t border-gray-300/35' : ''}`}><span className="flex h-9 w-7 shrink-0 items-center justify-center text-gray-500"><Icon size={18} /></span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-gray-800">{item.title}</span><span className="block text-xs text-gray-500">{msg(item.detail)}</span></span><span className={`shrink-0 text-xs font-semibold ${statusOk ? 'text-emerald-600' : state === 'denied' || (item.id === 'location' && locationAvailability === 'unavailable') ? 'text-red-500' : 'text-gray-500'}`}>{msg(status)}</span><ChevronRight size={15} className="shrink-0 text-gray-300" /></button>; })}
      </div>
    </section>
  </div>;
}

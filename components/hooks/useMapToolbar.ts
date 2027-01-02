import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { WORKSPACE_TRANSIENT_DISMISS_EVENT } from '../../utils/ui/workspaceTransientDismiss';
import { useChromeMenuTop } from '../../utils/ui/chromeMenuPosition';

type LocalPanel = 'settings' | 'layer' | 'locate' | 'create';
type Options = {
  compactViewport: boolean;
  noteSlotOpen: boolean;
  previewOpen?: boolean;
  showBorderPanel?: boolean;
  setShowBorderPanel?: (show: boolean) => void;
  setShowImportMenu?: (show: boolean) => void;
};

/** 本地工具互斥。搜索由上层控制，导入仅在预览或工作区统一收起时关闭。 */
export function useMapToolbar({
  compactViewport, noteSlotOpen, previewOpen, showBorderPanel, setShowBorderPanel, setShowImportMenu
}: Options) {
  const [panel, setPanel] = useState<LocalPanel | null>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const mapToolbarRef = useRef<HTMLDivElement>(null);
  const frameLayerRef = useRef<HTMLDivElement>(null);

  const closeMapChrome = useCallback(() => {
    setPanel(null);
    setShowBorderPanel?.(false);
  }, [setShowBorderPanel]);

  const closePanelsForPreview = useCallback(() => {
    closeMapChrome();
    setShowImportMenu?.(false);
  }, [closeMapChrome, setShowImportMenu]);

  useEffect(() => {
    window.addEventListener(WORKSPACE_TRANSIENT_DISMISS_EVENT, closePanelsForPreview);
    return () => window.removeEventListener(WORKSPACE_TRANSIENT_DISMISS_EVENT, closePanelsForPreview);
  }, [closePanelsForPreview]);

  const toggle = useCallback((next: LocalPanel) => {
    setShowBorderPanel?.(false);
    setPanel(current => current === next ? null : next);
  }, [setShowBorderPanel]);

  const handleToggleSettings = useCallback(() => toggle('settings'), [toggle]);
  const handleToggleLayerPanel = useCallback(() => toggle('layer'), [toggle]);
  const handleToggleLocateMenu = useCallback(() => toggle('locate'), [toggle]);
  const handleToggleCreateMenu = useCallback(() => toggle('create'), [toggle]);
  const handleToggleBorderPanel = useCallback(() => {
    setPanel(null);
    setShowBorderPanel?.(!showBorderPanel);
  }, [setShowBorderPanel, showBorderPanel]);

  // 退场中的旧窗口可能仍会收到关闭事件，只关闭对应的工具。
  const handleCloseLocateAndCreateMenus = useCallback(() => {
    setPanel(current => current === 'locate' || current === 'create' ? null : current);
  }, []);
  const handleCloseLayerPanel = useCallback(() => {
    setPanel(current => current === 'layer' ? null : current);
  }, []);
  const handleCloseSettings = useCallback(() => {
    setPanel(current => current === 'settings' ? null : current);
  }, []);

  // 保留上层单独打开搜索时的原有优先级以及窄屏的新建扇形菜单。
  const kind = panel === 'settings' || panel === 'layer' ? panel : showBorderPanel ? 'search' : panel;
  const toolbarSlotKind = compactViewport && kind === 'create' ? null : kind;
  const toolbarPanelRef = useRef<HTMLDivElement>(null);
  const [panelHeight, setPanelHeight] = useState(0);
  const mapToolbarMenuTop = useChromeMenuTop(kind != null || noteSlotOpen, mapToolbarRef, 8);

  const stackPreview = !compactViewport && kind === 'layer' && !!previewOpen;
  useLayoutEffect(() => {
    const panel = toolbarPanelRef.current;
    if (!stackPreview || !panel) return;
    // 使用布局高度，避免把窗口进场时的缩放计入间距。
    const measure = () => setPanelHeight(panel.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    return () => observer.disconnect();
  }, [stackPreview, mapToolbarMenuTop]);

  const previewTop = stackPreview ? (mapToolbarMenuTop ?? 56) + panelHeight + 8 : mapToolbarMenuTop;
  return {
    toolbarPanelRef, previewTop, stackPreview,
    mapToolbarRef, settingsButtonRef, frameLayerRef, toolbarSlotKind, mapToolbarMenuTop,
    showSettingsPanel: panel === 'settings', showFrameLayerPanel: panel === 'layer',
    showLocateMenu: panel === 'locate', showCreateMenu: panel === 'create',
    handleToggleSettings, handleToggleLayerPanel, handleToggleLocateMenu, handleToggleCreateMenu,
    handleToggleBorderPanel, handleCloseLocateAndCreateMenus, handleCloseLayerPanel, handleCloseSettings,
    closeMapChrome, closePanelsForPreview
  };
}

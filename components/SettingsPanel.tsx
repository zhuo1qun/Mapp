import { GeneralSettingsWindow } from './settings/GeneralSettingsWindow';
import { BoardDisplaySettings } from './settings/BoardDisplaySettings';
import { MapDisplaySettings } from './settings/MapDisplaySettings';
import { useMessages } from '../utils/i18n';
import React, { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Check, ChevronDown, Settings } from 'lucide-react';
import { MAP_STYLE_OPTIONS, type MapStyleOption } from '../constants';
import { chromePanelFieldClass } from './ui/chromePanelField';
import {
  mapChromeContentStyle,
  type MapChromeAppearance
} from '../utils/map/mapChromeStyle';
import { useChromeAppearance } from './ui/chromeAppearanceContext';
import { PORTAL_TOOLTIP_Z } from './ui/PortalTooltip';
import { ChromeWindow } from './ui/ChromeWindow';
import { ChromeWindowHeader } from './ui/ChromeWindowHeader';
import { ChromePresence } from './ui/ChromeSheetPresence';
import { useCompactViewport } from '../utils/ui/useCompactViewport';
import { useChromeMenuTop } from '../utils/ui/chromeMenuPosition';
import { exportWorkspaceSnapshot } from '../utils';
import { ExportResolutionDialog } from './ExportResolutionDialog';

/** 由打开设置时所在的视图决定只展示哪一块 */
export type SettingsContextView = 'map' | 'board' | 'table';

const PANEL_WIDTH = 320;
const PANEL_GAP = 8;
const PANEL_PAD = 8;

const mapStylePreviewFallback: Record<string, string> = {
  blank: 'linear-gradient(135deg, rgb(248 250 252), rgb(226 232 240))',
  satellite: 'linear-gradient(135deg, #35543b, #a58e63)',
  'carto-light-nolabels': 'linear-gradient(135deg, #f6f7f5, #d8dee4)',
  'carto-light': 'linear-gradient(135deg, #dfe8c8, #c7d8e8)',
  'carto-dark': 'linear-gradient(135deg, #1f2937, #4b5563)',
  'osm-standard': 'linear-gradient(135deg, #d4e5be, #d8e4ed)'
};

type MapStylePreviewGridProps = {
  currentMapStyle: string;
  themeColor: string;
  onSelect: (styleId: string) => void;
};

function MapStylePreviewCard({
  style,
  selected,
  themeColor,
  onSelect
}: {
  style: MapStyleOption;
  selected: boolean;
  themeColor: string;
  onSelect: () => void;
}) {
  const msg = useMessages();
  const [imageFailed, setImageFailed] = useState(false);
  const showImage = Boolean(style.preview) && !imageFailed;

  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onSelect}
      className={`group w-full min-w-0 overflow-hidden rounded-lg text-left transition-[box-shadow,transform,background-color] hover:scale-[1.01] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
        selected
          ? 'shadow-sm'
          : 'hover:bg-white/10'
      }`}
      style={
        selected
          ? {
              boxShadow: `inset 0 0 0 2px ${themeColor}, 0 1px 2px rgb(15 23 42 / 0.10)`,
              ['--tw-ring-color' as string]: themeColor
            }
          : undefined
      }
    >
      <div
        className="relative aspect-[16/8.5] overflow-hidden"
        style={{ background: mapStylePreviewFallback[style.id] ?? mapStylePreviewFallback.blank }}
      >
        {showImage ? (
          <img
            src={style.preview}
            alt=""
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.035]"
            onError={() => setImageFailed(true)}
          />
        ) : null}
        {style.id === 'blank' ? (
          <div className="pointer-events-none absolute inset-0 opacity-45 [background-image:linear-gradient(90deg,transparent_49%,rgb(148_163_184_/_0.22)_50%,transparent_51%),linear-gradient(transparent_49%,rgb(148_163_184_/_0.18)_50%,transparent_51%)] [background-size:20px_20px]" />
        ) : null}
      </div>
      <div className="flex min-w-0 items-center justify-between gap-2 px-2.5 py-2">
        <span className="min-w-0 truncate text-xs font-medium text-gray-800">{msg(style.name)}</span>
        {selected ? (
          <span
            className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-theme-chrome-fg"
            style={{ backgroundColor: themeColor }}
            aria-label={msg("当前底图")}
          >
            <Check size={11} strokeWidth={2.75} aria-hidden />
          </span>
        ) : null}
      </div>
    </button>
  );
}

function MapStylePreviewGrid({ currentMapStyle, themeColor, onSelect }: MapStylePreviewGridProps) {
  const msg = useMessages();
  return (
    <div className="grid grid-cols-2 gap-2 p-2" role="listbox" aria-label={msg("选择底图")}>
      {MAP_STYLE_OPTIONS.map((style) => (
        <div key={style.id} className="min-w-0">
          <MapStylePreviewCard
            style={style}
            selected={style.id === currentMapStyle}
            themeColor={themeColor}
            onSelect={() => onSelect(style.id)}
          />
        </div>
      ))}
    </div>
  );
}

interface SettingsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  /** 锚定到左上角设置按钮；面板在其下方展开，左缘与页面顶栏左边距对齐 */
  anchorRef: RefObject<HTMLElement | null>;
  /** 当前一级视图：仅渲染该视图相关设置 */
  settingsContextView: SettingsContextView;
  themeColor: string;
  onThemeColorChange?: (color: string) => void | Promise<void>;
  uiDarkMode?: boolean;
  onUiDarkModeChange?: (dark: boolean) => void;
  mapUiChromeOpacity: number;
  onMapUiChromeOpacityChange: (opacity: number) => void;
  mapUiChromeOpacityBottom: number;
  onMapUiChromeOpacityBottomChange: (opacity: number) => void;
  mapUiChromeBlurPx: number;
  onMapUiChromeBlurPxChange: (blurPx: number) => void;
  currentMapStyle?: string;
  onMapStyleChange?: (styleId: string) => void;
  /** 快照窗口「导出 HTML」：与 Tab/预览态右上角导出一致 */
  onExportHtml?: () => void;
  /** 为 false 时只渲染内容，由顶栏槽提供 ChromeWindow。 */
  shell?: boolean;
  chromeAppearance?: MapChromeAppearance;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  isOpen,
  onClose,
  anchorRef,
  settingsContextView,
  themeColor,
  onThemeColorChange,
  uiDarkMode,
  onUiDarkModeChange,
  mapUiChromeOpacity,
  onMapUiChromeOpacityChange,
  mapUiChromeOpacityBottom,
  onMapUiChromeOpacityBottomChange,
  mapUiChromeBlurPx,
  onMapUiChromeBlurPxChange,
  currentMapStyle = 'carto-light-nolabels',
  onMapStyleChange,
  onExportHtml,
  shell = true,
  chromeAppearance: chromeAppearanceProp
}) => {
  const msg = useMessages();
  const panelRef = useRef<HTMLDivElement>(null);
  const [showGeneralSettings, setShowGeneralSettings] = useState(false);
  const [showExportDialog, setShowExportDialog] = useState(false);
  const [snapshotDimensions, setSnapshotDimensions] = useState({ width: 0, height: 0 });
  const [mapBgMenuOpen, setMapBgMenuOpen] = useState(false);
  const mapBgTriggerRef = useRef<HTMLButtonElement>(null);
  const mapBgMenuRef = useRef<HTMLDivElement>(null);
  const menuTop = useChromeMenuTop(isOpen, anchorRef, PANEL_GAP);
  const [panelSize, setPanelSize] = useState({ width: PANEL_WIDTH, maxHeight: 480 });
  const [mapBgMenuRect, setMapBgMenuRect] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  const isCompactViewport = useCompactViewport();
  const settingsAppearance = useChromeAppearance(chromeAppearanceProp);

  useEffect(() => {
    if (!isOpen) {
      setMapBgMenuOpen(false);
      setShowGeneralSettings(false);
      setShowExportDialog(false);
    }
  }, [isOpen]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const update = () => {
      const width = Math.min(PANEL_WIDTH, window.innerWidth - PANEL_PAD * 2);
      const top = menuTop ?? 0;
      const maxHeight = Math.max(160, window.innerHeight - top - PANEL_PAD);
      setPanelSize({ width, maxHeight });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [isOpen, menuTop]);

  useLayoutEffect(() => {
    if (!mapBgMenuOpen || !mapBgTriggerRef.current) {
      return;
    }
    const update = () => {
      const el = mapBgTriggerRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const gap = 6;
      const pad = 10;
      const width = Math.min(448, window.innerWidth - pad * 2);
      const belowTop = r.bottom + gap;
      const maxHeight = Math.max(120, window.innerHeight - belowTop - pad);
      setMapBgMenuRect({
        top: belowTop,
        left: Math.max(pad, Math.min(r.left, window.innerWidth - width - pad)),
        width,
        maxHeight
      });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [mapBgMenuOpen]);

  useEffect(() => {
    if (!mapBgMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (mapBgTriggerRef.current?.contains(t)) return;
      if (mapBgMenuRef.current?.contains(t)) return;
      setMapBgMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [mapBgMenuOpen]);

  if (typeof document === 'undefined') return null;

  const handleMapStyleSelect = (styleId: string) => {
    onMapStyleChange?.(styleId);
    setMapBgMenuOpen(false);
  };

  const currentMapStyleLabel =
    MAP_STYLE_OPTIONS.find((s) => s.id === currentMapStyle)?.name ?? currentMapStyle;

  const settingsCardChrome = mapChromeContentStyle(
    mapUiChromeOpacity,
    mapUiChromeBlurPx,
    settingsAppearance
  );
  const snapshotElementId = `${settingsContextView}-view-container`;
  const snapshotFileName = `project-${settingsContextView}`;
  const openSnapshotExport = () => {
    const rect = document.getElementById(snapshotElementId)?.getBoundingClientRect();
    setSnapshotDimensions({
      width: Math.max(1, Math.round(rect?.width ?? window.innerWidth)),
      height: Math.max(1, Math.round(rect?.height ?? window.innerHeight))
    });
    setShowExportDialog(true);
  };

  // Table has no view-specific controls, so its gear opens general settings directly.
  const generalOnly = settingsContextView === 'table';
  const viewTitle = settingsContextView === 'map' ? msg('地图设置') : msg('画布设置');
  const panelBody = (
    <>
        <ChromeWindowHeader title={viewTitle} onClose={onClose} />

        <div className="relative isolate min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-3 pt-2 pb-3 theme-surface-scrollbar">
          {settingsContextView === 'map' ? (
            <div className="flex flex-col gap-3">
              <div className="flex min-w-0 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
                <span className="shrink-0 text-xs font-medium text-gray-600">{msg("底图背景")}</span>
                <button
                  ref={mapBgTriggerRef}
                  type="button"
                  aria-expanded={mapBgMenuOpen}
                  aria-haspopup="listbox"
                  onClick={() => setMapBgMenuOpen((o) => !o)}
                  className={`${chromePanelFieldClass} min-w-0 w-full sm:flex-1`}
                >
                  <span className="truncate">{msg(currentMapStyleLabel)}</span>
                  <ChevronDown
                    size={16}
                    className={`shrink-0 text-gray-500 transition-transform ${mapBgMenuOpen ? 'rotate-180' : ''}`}
                  />
                </button>
              </div>
              {isCompactViewport ? (
                <ChromePresence open={mapBgMenuOpen} kind="menu">
                  {(menuPhase) => (
                <div
                  ref={mapBgMenuRef}
                  className={`overflow-hidden rounded-2xl chrome-menu-${menuPhase}`}
                >
                  <MapStylePreviewGrid
                    currentMapStyle={currentMapStyle}
                    themeColor={themeColor}
                    onSelect={handleMapStyleSelect}
                  />
                </div>
                  )}
                </ChromePresence>
              ) : null}
              <MapDisplaySettings themeColor={themeColor} />
            </div>
          ) : <BoardDisplaySettings themeColor={themeColor} />}
        </div>

        <div className="grid grid-cols-2 shrink-0 gap-2 px-3 py-2.5">
          <button
            type="button"
            onClick={() => setShowGeneralSettings(true)}
            className="chrome-field flex h-8 min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium text-gray-700 transition-colors"
          >
            <Settings size={14} strokeWidth={2} aria-hidden />
            <span className="truncate">{msg("常规设置")}</span>
          </button>
            <button
              type="button"
              onClick={openSnapshotExport}
              className="chrome-field flex h-8 min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium text-gray-700 transition-colors"
            >
              <Camera size={14} strokeWidth={2} aria-hidden />
              <span className="truncate">{msg("导出快照")}</span>
            </button>
        </div>
    </>
  );

  return (
    <>
    {generalOnly ? null : shell ? (
    <ChromeWindow
      open={isOpen}
      onClose={onClose}
      backdropLabel={msg("关闭设置")}
      surface="window"
      appearance={settingsAppearance}
      align="start"
      top={menuTop}
      panelRef={panelRef}
      dismissIgnoreRefs={[anchorRef, mapBgMenuRef]}
      data-graph-top-left-panel=""
      role="dialog"
      aria-label={viewTitle}
      className="flex flex-col"
      style={{
        width: panelSize.width,
        maxHeight: panelSize.maxHeight,
        ...settingsCardChrome
      }}
    >
      {panelBody}
    </ChromeWindow>
    ) : (
      panelBody
    )}

      <GeneralSettingsWindow
        open={generalOnly ? isOpen : showGeneralSettings}
        onClose={generalOnly ? onClose : () => setShowGeneralSettings(false)}
        surface={settingsCardChrome}
        themeColor={themeColor}
        onThemeColorChange={onThemeColorChange}
        uiDarkMode={uiDarkMode ?? settingsAppearance === 'dark'}
        onUiDarkModeChange={onUiDarkModeChange ?? (() => {})}
        mapUiChromeOpacity={mapUiChromeOpacity}
        onMapUiChromeOpacityChange={onMapUiChromeOpacityChange}
        mapUiChromeOpacityBottom={mapUiChromeOpacityBottom}
        onMapUiChromeOpacityBottomChange={onMapUiChromeOpacityBottomChange}
        mapUiChromeBlurPx={mapUiChromeBlurPx}
        onMapUiChromeBlurPxChange={onMapUiChromeBlurPxChange}
      />

      {settingsContextView !== 'table' ? (
        <ExportResolutionDialog
          isOpen={showExportDialog}
          onClose={() => setShowExportDialog(false)}
          onConfirm={(pixelRatio, options) => {
            void exportWorkspaceSnapshot(
              snapshotElementId,
              snapshotFileName,
              pixelRatio,
              options,
              settingsContextView
            );
          }}
          onExportHtml={onExportHtml}
          view={settingsContextView}
          currentDimensions={snapshotDimensions}
          themeColor={themeColor}
          mapUiChromeOpacity={mapUiChromeOpacity}
          mapUiChromeBlurPx={mapUiChromeBlurPx}
        />
      ) : null}

      {mapBgMenuRect &&
        !isCompactViewport &&
        createPortal(
          <ChromePresence open={mapBgMenuOpen} kind="menu">
            {(menuPhase) => (
          <div
            ref={mapBgMenuRef}
            data-chrome-window-nested=""
            data-workspace-transient=""
            role="listbox"
            className={`map-chrome-content-${settingsAppearance} chrome-menu-${menuPhase} fixed overflow-hidden rounded-2xl py-1 shadow-xl theme-surface-scrollbar`}
            style={{
              ...settingsCardChrome,
              zIndex: PORTAL_TOOLTIP_Z,
              top: mapBgMenuRect.top,
              left: mapBgMenuRect.left,
              width: mapBgMenuRect.width,
              maxHeight: mapBgMenuRect.maxHeight,
              overflowY: 'auto'
            }}
          >
            <MapStylePreviewGrid
              currentMapStyle={currentMapStyle}
              themeColor={themeColor}
              onSelect={handleMapStyleSelect}
            />
          </div>
            )}
          </ChromePresence>,
          document.body
        )}
    </>
  );
};

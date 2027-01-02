import React, { useEffect, useState } from 'react';
import { ArrowLeft, ChevronRight, Info, PackageCheck } from 'lucide-react';
import { GeneralSettings } from '../GeneralSettings';
import { AppearanceSettingsBlock, type AppearanceSettingsBlockProps } from '../AppearanceSettingsBlock';
import { ResourcePermissionsPanel } from '../ResourcePermissionsPanel';
import { UpdateSettings } from '../AppUpdates';
import { ThemeColorPicker } from '../ThemeColorPicker';
import { ChromeWindow } from '../ui/ChromeWindow';
import { ChromeWindowHeader } from '../ui/ChromeWindowHeader';
import { chromePanelGhostIconButtonClass } from '../ui/chromePanelIconButton';
import { useMessages } from '../../utils/i18n';

type Props = Omit<AppearanceSettingsBlockProps, 'onRequestThemeEdit'> & {
  open: boolean;
  onClose: () => void;
  resourcesOnly?: boolean;
  onThemeColorChange?: (color: string) => void;
  surface: React.CSSProperties;
};

export function GeneralSettingsWindow({ open, onClose, resourcesOnly, onThemeColorChange, surface, ...appearance }: Props) {
  const msg = useMessages();
  const [page, setPage] = useState<'general' | 'resources' | 'about'>('general');
  const [picker, setPicker] = useState(false);
  const current = resourcesOnly ? 'resources' : page;
  const nested = !resourcesOnly && current !== 'general';
  const title = current === 'resources' ? msg('资源与权限') : current === 'about' ? msg('关于 Mapp') : msg('常规设置');
  useEffect(() => {
    if (!open) { setPage('general'); setPicker(false); }
  }, [open]);
  const close = () => { if (!picker) onClose(); };
  return <>
    <ChromeWindow open={open} onClose={close} backdropLabel={msg('关闭')}
      placement="center" compactBehavior="none" presenceKind="dialog"
      role="dialog" aria-modal="true" aria-label={title} data-chrome-window-nested=""
      className="flex w-[calc(100vw-1.5rem)] max-h-[min(85dvh,85vh)] min-w-0 max-w-md flex-col sm:max-w-lg"
      style={surface}>
      <ChromeWindowHeader title={title} onClose={close} trailing={nested ? (
        <button type="button" className={chromePanelGhostIconButtonClass} aria-label={msg('返回常规设置')}
          onClick={() => setPage('general')}><ArrowLeft size={16} /></button>
      ) : undefined} />
      <div key={current} className="relative isolate min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-3 pt-2 pb-3 theme-surface-scrollbar">
        {current === 'resources' ? <ResourcePermissionsPanel themeColor={appearance.themeColor} />
          : current === 'about' ? <UpdateSettings /> : <>
            <GeneralSettings themeColor={appearance.themeColor} />
            <AppearanceSettingsBlock {...appearance} onRequestThemeEdit={() => setPicker(true)} />
            <div className="settings-detail-heading mt-3">{msg('应用')}</div>
            {(['resources', 'about'] as const).map(id => (
              <button key={id} type="button" onClick={() => setPage(id)}
                className="flex w-full items-center gap-2 rounded-lg px-1 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100">
                {id === 'resources' ? <PackageCheck size={16}/> : <Info size={16}/>}
                {id === 'resources' ? msg('资源与权限') : msg('关于 Mapp')}
                <ChevronRight size={14} className="ml-auto" />
              </button>
            ))}
          </>}
      </div>
    </ChromeWindow>
    <ThemeColorPicker isOpen={open && picker} onClose={() => setPicker(false)}
      currentColor={appearance.themeColor} panelChromeStyle={surface}
      onColorChange={color => onThemeColorChange?.(color)} />
  </>;
}

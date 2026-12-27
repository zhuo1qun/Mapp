import React, { useEffect, useState } from 'react';
import { Check, Copy, MapPinned, Share2 } from 'lucide-react';
import { THEME_COLOR } from '../../../constants';
import { useI18n } from '../../../utils/i18n';
import {
  externalMapShareUrl,
  listExternalMapApps,
  openExternalMapApp,
  type ExternalMapAppId
} from '../../../utils/map/openExternalNavigation';
import type { MapChromeAppearance } from '../../../utils/map/mapChromeStyle';
import { useChromeAppearance } from '../../ui/chromeAppearanceContext';
import { ChromeWindow } from '../../ui/ChromeWindow';
import { ChromeWindowHeader } from '../../ui/ChromeWindowHeader';
import { ChromeMenuItem } from '../../ui/ChromeMenuItem';
import { ChromeTextField } from '../../ui/ChromeTextField';
import { chromePanelGhostIconButtonClass } from '../../ui/chromePanelIconButton';

export type PointMapAction = 'open' | 'copy';

type Props = {
  action: PointMapAction | null;
  lat: number;
  lng: number;
  label?: string;
  themeColor?: string;
  onClose: () => void;
  panelChromeStyle?: React.CSSProperties;
  chromeAppearance?: MapChromeAppearance;
};

/** Copying and opening use the same provider list, but only opening may launch an app. */
export const ExternalNavigationSheet: React.FC<Props> = ({
  action, lat, lng, label, themeColor = THEME_COLOR, onClose, panelChromeStyle, chromeAppearance: appearance
}) => {
  const { t } = useI18n();
  const chromeAppearance = useChromeAppearance(appearance);
  const apps = listExternalMapApps(t);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const [copiedId, setCopiedId] = useState<ExternalMapAppId | null>(null);
  const [manualLink, setManualLink] = useState('');
  const copying = action === 'copy';
  const title = copying ? t('复制地图链接', 'Copy map link') : t('在地图中打开', 'Open in maps');
  const closeLabel = t('关闭地图服务列表', 'Close map list');
  const copiedLabel = t('链接已复制', 'Link copied');

  useEffect(() => {
    setManualLink('');
    setCopiedId(null);
  }, [action, lat, lng]);

  useEffect(() => {
    if (!copiedId) return;
    const timer = window.setTimeout(() => setCopiedId(null), 1500);
    return () => window.clearTimeout(timer);
  }, [copiedId]);

  const copyLink = async (id: ExternalMapAppId, url: string) => {
    setManualLink('');
    setCopiedId(null);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
    } catch {
      setManualLink(url);
    }
  };

  const share = async (url: string, text: string) => {
    setManualLink('');
    try {
      await navigator.share({ title: label || t('点位', 'Location'), text, url });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setManualLink(url);
    }
  };

  return (
    <ChromeWindow
      open={action !== null}
      onClose={onClose}
      backdropLabel={closeLabel}
      placement="center"
      surface="window"
      appearance={chromeAppearance}
      compactBehavior="sheet"
      showBackdrop={false}
      elevation="above-note-slot"
      data-chrome-window-nested=""
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className={`w-full max-h-[85dvh] overflow-y-auto sm:max-w-sm ${panelChromeStyle ? '' : 'bg-white'}`}
      style={panelChromeStyle}
    >
      <ChromeWindowHeader title={title} onClose={onClose} closeLabel={closeLabel} />
      <div role="status" className="sr-only">{copiedId && copiedLabel}</div>
      {manualLink && (
        <label className="mx-3 mt-2 block text-xs">
          {t('请手动复制地图链接', 'Copy this map link manually')}
          <ChromeTextField themeColor={themeColor} autoFocus readOnly value={manualLink}
            onFocus={event => event.currentTarget.select()} />
        </label>
      )}
      <ul className="pb-2 pt-1" aria-label={t('可用地图服务', 'Available maps')}>
        {apps.map(app => {
          const url = externalMapShareUrl(app.id, lat, lng, { label });
          if (!url) return null;
          const openLabel = t(`在${app.label}中查看此点`, `View location in ${app.label}`);
          const copyLabel = copiedId === app.id ? copiedLabel : t(`复制${app.label}点位链接`, `Copy ${app.label} link`);
          const shareLabel = canShare
            ? t(`分享${app.label}点位链接`, `Share ${app.label} link`)
            : t('当前浏览器不支持系统分享', 'Sharing unavailable in this browser');
          const CopyIcon = copiedId === app.id ? Check : Copy;
          const RowIcon = copying ? CopyIcon : MapPinned;
          return (
            <li key={app.id} className="mx-1 my-px flex items-center gap-1">
              <ChromeMenuItem
                onClick={() => {
                  if (copying) return void copyLink(app.id, url);
                  openExternalMapApp(app.id, lat, lng, { label });
                  onClose();
                }}
                icon={<RowIcon size={16} strokeWidth={1.8} aria-hidden />}
                aria-label={copying ? copyLabel : openLabel}
                className="!mx-0 !w-auto min-w-0 flex-1"
              >
                {app.label}
              </ChromeMenuItem>
              {!copying && (
                <button type="button" className={chromePanelGhostIconButtonClass}
                  onClick={() => void copyLink(app.id, url)} data-tooltip={copyLabel} aria-label={copyLabel}>
                  <CopyIcon size={15} strokeWidth={1.9} aria-hidden />
                </button>
              )}
              <button type="button" className={chromePanelGhostIconButtonClass}
                onClick={() => void share(url, openLabel)} data-tooltip={shareLabel} aria-label={shareLabel}
                disabled={!canShare}>
                <Share2 size={15} strokeWidth={1.9} aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
    </ChromeWindow>
  );
};

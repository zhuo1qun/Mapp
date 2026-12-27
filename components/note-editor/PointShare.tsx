import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Link, Navigation, Share2 } from 'lucide-react';
import type { SharePoint } from '../../utils/clipboard/pointCode';
import { NoteIconButton } from './NoteIconButton';
import { ChromeMenuShell } from '../ui/ChromeMenuShell';
import { ChromeMenuItem } from '../ui/ChromeMenuItem';
import { useChromeAppearance } from '../ui/chromeAppearanceContext';
import { mapChromeContentStyle, DEFAULT_MAP_UI_CHROME_BLUR_PX, DEFAULT_MAP_UI_CHROME_OPACITY } from '../../utils/map/mapChromeStyle';
import { useI18n } from '../../utils/i18n';
import { copyPoints } from '../../utils/clipboard/copyPoints';
import type { PointMapAction } from '../map/overlays/ExternalNavigationSheet';

export type { PointMapAction };

export function CopySelection({ notes, className }: { notes: SharePoint[]; className?: string }) {
  const [done, setDone] = useState(false);
  const { t } = useI18n();
  const label = notes.length === 1 ? t('分享为网址', 'Copy Mapp link') : t('复制点位代码', 'Copy point code');
  return <button type="button" className={className} data-tooltip={label} aria-label={label}
    onPointerDown={e => e.stopPropagation()} onClick={async e => {
      e.stopPropagation();
      if (await copyPoints(notes)) { setDone(true); setTimeout(() => setDone(false), 1500); }
    }}>{done ? <Check size={16} /> : <Copy size={16} />}</button>;
}

export function PointShare({ note, navigate, size = 22 }: { note: SharePoint; navigate?: (action: PointMapAction) => void; size?: number }) {
  const { t } = useI18n();
  const label = t('分享', 'Share');
  const appearance = useChromeAppearance();
  const [anchor, open] = useState<DOMRect | null>(null);
  const [done, setDone] = useState(false);
  const media = !!(note.media?.length || note.images?.length || note.sketch);
  return <>
    <NoteIconButton label={label} title={label} aria-label={label} aria-expanded={!!anchor}
      onPointerDown={e => e.stopPropagation()} onClick={e => {
        e.stopPropagation(); open(e.currentTarget.getBoundingClientRect());
      }}>{done ? <Check size={size} /> : <Share2 size={size} />}</NoteIconButton>
    {anchor && createPortal(<div data-workspace-transient data-chrome-window-nested="" className="fixed inset-0 z-[100000] pointer-events-auto"
      onPointerDown={e => { e.stopPropagation(); open(null); }} onClick={e => e.stopPropagation()}
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); open(null); } }}>
      <ChromeMenuShell className="absolute max-h-[calc(100dvh-1rem)] w-52 max-w-[calc(100vw-1rem)] overflow-y-auto" style={{
        ...mapChromeContentStyle(DEFAULT_MAP_UI_CHROME_OPACITY, DEFAULT_MAP_UI_CHROME_BLUR_PX, appearance),
        left: Math.max(8, Math.min(innerWidth - 216, anchor.right - 208)),
        ...(anchor.bottom + 184 < innerHeight
          ? { top: anchor.bottom + 4 }
          : { bottom: Math.max(8, innerHeight - Math.max(anchor.top, 184) + 4) })
      }}>
        <ChromeMenuItem autoFocus icon={<Copy size={16} />} onClick={async () => {
          open(null);
          if (await copyPoints([note])) { setDone(true); setTimeout(() => setDone(false), 1500); }
        }}>{t('复制 Mapp 网址', 'Copy Mapp link')}</ChromeMenuItem>
        {media && <p className="px-4 py-1 text-xs text-gray-500">{t('不含图片和涂鸦', 'Excludes images and sketches')}</p>}
        {navigate && <>
          <ChromeMenuItem icon={<Link size={16} />} onClick={() => { open(null); navigate('copy'); }}>
            {t('复制地图链接', 'Copy map link')}
          </ChromeMenuItem>
          <ChromeMenuItem icon={<Navigation size={16} />} onClick={() => { open(null); navigate('open'); }}>
            {t('出发', 'Open in maps')}
          </ChromeMenuItem>
        </>}
      </ChromeMenuShell>
    </div>, document.body)}
  </>;
}

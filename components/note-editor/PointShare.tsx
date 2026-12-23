import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Navigation, Share2 } from 'lucide-react';
import { encodePoints, type SharePoint } from '../../utils/clipboard/pointCode';
import { NoteIconButton } from './NoteIconButton';
import { ChromeMenuShell } from '../ui/ChromeMenuShell';
import { ChromeMenuItem } from '../ui/ChromeMenuItem';

export async function copyPoints(notes: SharePoint[]) {
  let code: string;
  try { code = encodePoints(notes); }
  catch (error) { alert((error as Error).message); return false; }
  try { await navigator.clipboard.writeText(code); return true; }
  catch { window.prompt('请手动复制点位代码', code); return false; }
}

export function CopySelection({ notes, className }: { notes: SharePoint[]; className?: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" className={className} title="复制到剪贴板" aria-label="复制到剪贴板"
    onPointerDown={e => e.stopPropagation()} onClick={async e => {
      e.stopPropagation();
      if (await copyPoints(notes)) { setDone(true); setTimeout(() => setDone(false), 1500); }
    }}>{done ? <Check size={16} /> : <Copy size={16} />}</button>;
}

export function PointShare({ note, navigate, size = 22 }: { note: SharePoint; navigate?: () => void; size?: number }) {
  const [anchor, open] = useState<DOMRect | null>(null);
  const [done, setDone] = useState(false);
  const media = !!(note.media?.length || note.images?.length || note.sketch);
  return <>
    <NoteIconButton label="分享" title="分享" aria-label="分享" aria-expanded={!!anchor}
      onPointerDown={e => e.stopPropagation()} onClick={e => {
        e.stopPropagation(); open(e.currentTarget.getBoundingClientRect());
      }}>{done ? <Check size={size} /> : <Share2 size={size} />}</NoteIconButton>
    {anchor && createPortal(<div data-workspace-transient className="fixed inset-0 z-[100000] pointer-events-auto"
      onPointerDown={e => { e.stopPropagation(); open(null); }} onClick={e => e.stopPropagation()}
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); open(null); } }}>
      <ChromeMenuShell className="absolute w-48 bg-white text-gray-800" style={{
        left: Math.max(8, Math.min(innerWidth - 200, anchor.right - 192)),
        top: anchor.bottom + 140 < innerHeight ? anchor.bottom + 4 : Math.max(8, anchor.top - 136)
      }}>
        <ChromeMenuItem autoFocus icon={<Copy size={16} />} onClick={async () => {
          open(null);
          if (await copyPoints([note])) { setDone(true); setTimeout(() => setDone(false), 1500); }
        }}>复制到剪贴板</ChromeMenuItem>
        {media && <p className="px-4 py-1 text-xs text-gray-500">不含图片和涂鸦</p>}
        {navigate && <ChromeMenuItem icon={<Navigation size={16} />} onClick={() => { open(null); navigate(); }}>出发</ChromeMenuItem>}
      </ChromeMenuShell>
    </div>, document.body)}
  </>;
}

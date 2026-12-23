import type { Note } from '../../types';
import { generateId } from '../../utils';

export type SharePoint = Partial<Note> & { address?: string; sourceUrl?: string };

// Only portable fields cross project boundaries. Local asset IDs and layer IDs stay behind.
function portable(n: SharePoint) {
  if (!n || typeof n !== 'object' || Array.isArray(n)) throw Error('点位格式无效');
  const c = n.coords;
  if (c != null && (!Number.isFinite(c.lat) || !Number.isFinite(c.lng) || Math.abs(c.lat)>90 || Math.abs(c.lng)>180)) throw Error('点位坐标无效');
  if (n.text != null && typeof n.text !== 'string') throw Error('点位正文无效');
  const address = typeof n.address === 'string' ? n.address : undefined;
  const source = n.sourceUrl ?? n.linkPreview?.url;
  const sourceUrl = typeof source === 'string' && /^https?:\/\//i.test(source) ? source : undefined;
  const text = n.text || address || sourceUrl || '';
  if (!text.trim() && !c?.lat && !c?.lng) throw Error('需要正文或坐标才能分享点位，图片和涂鸦请使用项目导出。');
  return {
    text, address, sourceUrl, coords: c && { lat: c.lat, lng: c.lng },
    emoji: typeof n.emoji === 'string' ? n.emoji : '',
    startYear: Number.isFinite(n.startYear) ? n.startYear : undefined,
    endYear: Number.isFinite(n.endYear) ? n.endYear : undefined,
    tags: Array.isArray(n.tags) ? n.tags.filter(t => typeof t?.label === 'string').map(t => ({
      label: t.label, color: typeof t.color === 'string' ? t.color : '#64748b'
    })) : []
  };
}

export function encodePoints(notes: SharePoint[]) {
  return JSON.stringify({ format: 'mapp-points', version: 1, notes: notes.map(portable) });
}

export function isPointCode(text: string) {
  return /^\s*[\[{]/.test(text) && /"(?:notes|mapp-points|coords)"/.test(text);
}

export function decodePoints(data: unknown): Partial<Note>[] {
  const root = data as { format?: string; version?: number; notes?: unknown; project?: { notes?: unknown } };
  if (root?.format === 'mapp-points' && root.version !== 1) throw Error('暂不支持此版本的点位代码');
  const rows = Array.isArray(data) ? data : root?.project?.notes ?? root?.notes ?? [data];
  if (!Array.isArray(rows) || !rows.length) throw Error('没有可添加的点位');
  return rows.map(row => {
    const p = portable(row);
    return { ...p, tags: p.tags.map(t => ({ ...t, id: generateId() })) };
  });
}

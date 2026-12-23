export function desktopMarkdown(raw: string, filename: string, fallback: {lat:number;lng:number}) {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const header = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text);
  const meta: Record<string, any> = Object.create(null);
  for (const line of header?.[1].split('\n') ?? []) {
    const match = /^(title|coords|address|id): (.*)$/.exec(line);
    if (match) { try { meta[match[1]] = JSON.parse(match[2]); } catch { /* Plain Markdown */ } }
  }
  const point = meta.coords;
  const coords = Number.isFinite(point?.lat) && Number.isFinite(point?.lng) && Math.abs(point.lat)<=90 && Math.abs(point.lng)<=180
    ? {lat:point.lat,lng:point.lng} : {lat:fallback.lat,lng:fallback.lng};
  return {
    boardX: 0,
    boardY: 0,
    variant: 'standard' as const,
    id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`, createdAt: Date.now(), tags: [], images: [], emoji: '', fontSize: 3 as const,
    title: typeof meta.title === 'string' ? meta.title : filename.replace(/\.md$/i,''),
    address: typeof meta.address === 'string' ? meta.address : '', coords,
    text: header && typeof meta.id === 'string' ? text.slice(header[0].length) : text
  };
}

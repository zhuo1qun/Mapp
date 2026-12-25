export function getLabelText(rawText: string): string {
  if (!rawText) return '';
  const separators = ['\n', ', '];
  let endIndex = rawText.length;
  for (const sep of separators) {
    const idx = rawText.indexOf(sep);
    if (idx !== -1) endIndex = Math.min(endIndex, idx);
  }
  const firstChunk = rawText.slice(0, endIndex).trim();
  if (!firstChunk) return '';
  return firstChunk.replace(/^#{1,6}\s+/, '').trim();
}
export function chromeLabelShellStyle(opts: {
  chromeCss: string;
  color: string;
  paddingY: number;
  paddingX: number;
  fontSize: number;
  fontWeight: string | number;
  pointerEvents: string;
  display?: string;
  extra?: string;
}): string {
  return [
    opts.chromeCss,
    `color:${opts.color}`,
    `padding:${opts.paddingY}px ${opts.paddingX}px`,
    `font-size:${opts.fontSize}px`,
    `font-weight:${opts.fontWeight}`,
    'white-space:nowrap',
    'overflow:hidden',
    'text-overflow:ellipsis',
    `pointer-events:${opts.pointerEvents}`,
    `display:${opts.display ?? 'inline-flex'}`,
    'align-items:flex-start',
    'width:fit-content',
    opts.extra ?? ''
  ]
    .filter(Boolean)
    .join(';');
}

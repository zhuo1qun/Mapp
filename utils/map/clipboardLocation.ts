import { coords, DECIMAL, parseExternalMapUrl, type ParsedClipboardLocation } from './externalMapImport';
export type { ClipboardLocationSource, ParsedClipboardLocation } from './externalMapImport';

function parseLink(raw: string): ParsedClipboardLocation | null {
  try {
    return parseExternalMapUrl(new URL(raw));
  } catch {
    return null;
  }
}

/** 只处理剪贴板包装；网站链接的坐标顺序、坐标系和字段在各服务适配器内处理。 */
export function parseClipboardLocation(rawText: string): ParsedClipboardLocation | null {
  const text = rawText
    .replace(/&(?:amp|#0*38|#x0*26);/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/\\([:/?.&=])/g, '$1')
    .replace(/(["'])\/\//g, '$1https://')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '')
    .trim();
  if (!text) return null;

  // Apple share sheets can introduce line breaks or escape individual query separators.
  const apple = text.match(/(?:^|[\s"'(：]|https?:\/\/)(maps\.apple\.com\/[^<>"']*)/i)?.[1];
  if (apple) {
    const link = apple.split(/\s+https?:\/\//i)[0]
      .replace(/[\r\n\t]\s*(?=[?&=,\d])/g, '')
      .replace(/\s*([?&=,])\s*/g, '$1')
      .replace(/%26(?=(?:coordinate|name|address|place-id|map|center)(?:=|%3d))/ig, '&')
      .replace(/([?&](?:coordinate|name|address|center))%3d/ig, '$1=')
      .split(/[\r\n\t]/)[0];
    const location = parseLink('https://' + link);
    if (location) return location;
  }

  const links = /(?:https?:\/\/|\bgeo:|\b(?:maps|comgooglemaps|iosamap|androidamap|baidumap|qqmap):\/\/)[^\s<>"']+/ig;
  for (const match of text.matchAll(links)) {
    const raw = match[0].replace(/[\]}>，。；;）]+$/, '');
    const parsed = parseLink(raw.endsWith(')') && !raw.includes('(') ? raw.slice(0, -1) : raw);
    if (parsed) return parsed;
  }

  const value = '(' + DECIMAL + ')';
  const lat = '(?:纬度|latitude|lat)\\s*[:：=]?\\s*' + value;
  const lng = '(?:经度|longitude|long|lng|lon)\\s*[:：=]?\\s*' + value;
  const separator = '[\\s,，;；]+';
  const forward = text.match(new RegExp('(?:^|[^a-z])' + lat + separator + lng + '(?![\\w.])', 'i')) ??
    text.match(new RegExp('^[（(]?\\s*' + value + '\\s*[,，]\\s*' + value + '\\s*[）)]?$'));
  const reverse = text.match(new RegExp('(?:^|[^a-z])' + lng + separator + lat + '(?![\\w.])', 'i'));
  const point = forward ? coords(forward[1], forward[2]) : reverse && coords(reverse[2], reverse[1]);
  return point && { coords: point, source: 'coordinates' };
}

/** Outside Mapping, never reinterpret prose, bare numbers, or unrelated website parameters as a point. */
export function parseSingleMapLink(text: string): ParsedClipboardLocation | null {
  const raw = text.trim();
  if (!raw || /\s/.test(raw)) return null;
  const point = parseLink(raw.replace(/&amp;/gi, '&'));
  return point && point.source !== 'url' ? point : null;
}

export function locationNoteText({ title, body }: ParsedClipboardLocation) {
  return [title ? `# ${title}` : '', body || ''].filter(Boolean).join('\n\n');
}

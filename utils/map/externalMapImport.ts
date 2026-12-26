import type { Coordinates } from '../../types';
import type { ExternalMapServiceId } from './externalMapLinks';
import { bd09ToWgs84, gcj02ToWgs84 } from './chinaCoords';

export type ClipboardLocationSource =
  | 'coordinates' | 'geo-uri' | 'url'
  | 'google-maps' | 'apple-maps' | 'amap' | 'baidu-maps'
  | 'tencent-maps' | 'openstreetmap' | 'bing-maps';

export type ParsedClipboardLocation = {
  coords: Coordinates;
  source: ClipboardLocationSource;
  title?: string;
  body?: string;
};

export const DECIMAL = '[-+]?\\d{1,3}(?:\\.\\d+)?(?:[eE][+-]?\\d{1,3})?';
const numberToken = new RegExp('^' + DECIMAL + '$');

export function coords(latText?: string | null, lngText?: string | null): Coordinates | null {
  if (!numberToken.test(latText?.trim() ?? '') || !numberToken.test(lngText?.trim() ?? '')) return null;
  const lat = Number(latText);
  const lng = Number(lngText);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

function pair(value?: string | null, lngFirst = false): Coordinates | null {
  const parts = value?.trim().split(/[,，]/);
  if (parts?.length !== 2) return null;
  return lngFirst ? coords(parts[1], parts[0]) : coords(parts[0], parts[1]);
}

function text(params: URLSearchParams, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = params.get(key)?.replace(/\s+/g, ' ').trim();
    if (value) return value;
  }
}

function queryPoint(params: URLSearchParams) {
  return coords(text(params, 'lat', 'latitude', 'y'), text(params, 'lng', 'lon', 'long', 'longitude', 'x'));
}

function namedPoint(value?: string | null) {
  // geo:0,0?q=lat,lng(label), Google q=loc:lat,lng and Apple daddr.
  const raw = value?.replace(/^loc:\s*/i, '');
  const label = raw?.match(/\s*\((.*)\)$/);
  const point = pair(label ? raw?.slice(0, label.index) : raw);
  return point ? { coords: point, title: label?.[1].trim() || undefined } : null;
}

function gcj(point: Coordinates) {
  return gcj02ToWgs84(point.lat, point.lng);
}

function decodePath(value: string) {
  try { return decodeURIComponent(value); } catch { return value; }
}

type Point = Omit<ParsedClipboardLocation, 'source'>;
type Adapter = {
  host: RegExp;
  source: ClipboardLocationSource;
  read: (url: URL) => Point | null;
};

// Each outbound map service needs an inbound adapter. Explicit pins and
// destinations take priority over the center of the viewport in a shared URL.
const adapters: Record<ExternalMapServiceId | 'bing', Adapter> = {
  apple: {
    host: /(^|\.)maps\.apple\.com$/,
    source: 'apple-maps',
    read({ searchParams: p }) {
      const q = text(p, 'q');
      const applePin = pair(p.get('coordinate')) ?? pair(p.get('destination'));
      // Preserve the GCJ-02 convention of Mapp's legacy Apple ll links.
      const legacy = namedPoint(p.get('daddr')) ?? namedPoint(p.get('ll')) ?? namedPoint(q);
      const fallback = pair(p.get('saddr')) ?? pair(p.get('sll'));
      const point = applePin ?? (legacy && gcj(legacy.coords)) ?? pair(p.get('center')) ??
        (fallback && gcj(fallback)) ?? queryPoint(p);
      const title = text(p, 'name') ?? legacy?.title ?? (p.has('ll') && !namedPoint(q) ? q : undefined);
      return point && { coords: point, title, body: text(p, 'address') };
    }
  },
  google: {
    host: /(^|\.)google\.(?:com|[a-z]{2}|(?:co|com)\.[a-z]{2})$/,
    source: 'google-maps',
    read(url) {
      if (!url.hostname.startsWith('maps.') && !/^\/maps(?:\/|$)/.test(url.pathname)) return null;
      const p = url.searchParams;
      const path = decodePath(url.pathname.replace(/\+/g, ' '));
      const query = namedPoint(p.get('destination')) ?? namedPoint(p.get('query')) ??
        namedPoint(p.get('q')) ?? namedPoint(p.get('daddr'));
      if (query) return query;
      const place = path.match(/\/maps\/(?:place|search)\/([^/]+)/)?.[1];
      const data = decodePath(url.pathname + url.search);
      const pin = data.match(new RegExp('!3d(' + DECIMAL + ')!4d(' + DECIMAL + ')(?=!|[?&/]|$)'));
      const destination = /\/maps\/dir\//.test(path)
        ? path.split('/').filter(part => part && !part.startsWith('@') && !part.startsWith('data=')).at(-1)
        : undefined;
      const center = path.match(new RegExp('@(' + DECIMAL + '),\\s*(' + DECIMAL + ')(?=,|/|$)'));
      const embedded = path.includes('/maps/embed') && data.match(
        new RegExp('!2d(' + DECIMAL + ')!3d(' + DECIMAL + ')(?=!|[?&/]|$)')
      );
      const point = pair(destination) ?? (pin && coords(pin[1], pin[2])) ?? pair(place) ??
        (embedded ? coords(embedded[2], embedded[1]) : null) ??
        pair(p.get('viewpoint')) ?? pair(p.get('center')) ?? pair(p.get('ll')) ??
        (center && coords(center[1], center[2])) ?? pair(p.get('origin')) ?? queryPoint(p);
      return point && { coords: point, title: place && !pair(place) ? place : undefined };
    }
  },
  amap: {
    host: /(^|\.)amap\.com$/,
    source: 'amap',
    read({ searchParams: p }) {
      const [lng, lat, ...label] = p.get('to')?.split(',') ?? [];
      const point = pair(p.get('position'), true) ?? coords(lat, lng) ?? queryPoint(p) ?? pair(p.get('center'), true);
      const wgs = p.get('coordinate')?.toLowerCase() === 'wgs84' || p.get('dev') === '1';
      return point && {
        coords: wgs ? point : gcj(point),
        title: text(p, 'name', 'poiname') ?? (label.join(',').trim() || undefined),
        body: text(p, 'address')
      };
    }
  },
  baidu: {
    host: /(^|\.)baidu\.com$/,
    source: 'baidu-maps',
    read({ searchParams: p }) {
      const destination = text(p, 'destination')?.split('|');
      const target = destination?.find(field => field.startsWith('latlng:'))?.slice(7) ?? destination?.[0];
      const point = pair(p.get('location')) ?? pair(target) ?? queryPoint(p);
      if (!point) return null;
      const type = text(p, 'coord_type', 'coordtype')?.toLowerCase() ?? 'bd09ll';
      if (type === 'bd09mc') return null;
      return {
        coords: type === 'wgs84' ? point : type === 'gcj02' ? gcj(point) : bd09ToWgs84(point.lat, point.lng),
        title: text(p, 'title', 'name') ?? destination?.find(field => field.startsWith('name:'))?.slice(5),
        body: text(p, 'content', 'address')
      };
    }
  },
  tencent: {
    host: /(^|\.)map\.qq\.com$/,
    source: 'tencent-maps',
    read({ searchParams: p }) {
      const marker = p.get('marker')?.split('|')[0].split(';');
      const field = (key: string) => marker?.find(part => part.startsWith(key + ':'))?.slice(key.length + 1).trim();
      const point = pair(field('coord')) ?? pair(p.get('coord')) ?? pair(p.get('tocoord')) ??
        queryPoint(p) ?? pair(p.get('center'));
      return point && {
        coords: gcj(point),
        title: field('title') || text(p, 'title', 'name', 'to'),
        body: field('addr') || text(p, 'addr', 'address')
      };
    }
  },
  osm: {
    host: /(^|\.)(?:openstreetmap|osm)\.org$/,
    source: 'openstreetmap',
    read({ searchParams: p, hash }) {
      const center = hash.match(/(?:^#|[?&])map=\d+(?:\.\d+)?\/([^/]+)\/([^/&]+)/i);
      const point = coords(p.get('mlat'), p.get('mlon')) ?? pair(p.get('marker')) ??
        queryPoint(p) ?? (center && coords(center[1], center[2]));
      return point && { coords: point };
    }
  },
  bing: {
    host: /(^|\.)bing\.com$/,
    source: 'bing-maps',
    read({ searchParams: p }) {
      const [lat, lng] = p.get('cp')?.split('~') ?? [];
      const point = coords(lat, lng) ?? queryPoint(p);
      return point && { coords: point };
    }
  }
};

const nativeHosts: Record<string, string> = {
  'maps:': 'maps.apple.com',
  'comgooglemaps:': 'maps.google.com',
  'iosamap:': 'uri.amap.com',
  'androidamap:': 'uri.amap.com',
  'baidumap:': 'api.map.baidu.com',
  'qqmap:': 'apis.map.qq.com'
};

export function parseExternalMapUrl(url: URL): ParsedClipboardLocation | null {
  if (url.protocol === 'geo:') {
    const query = namedPoint(url.searchParams.get('q'));
    if (query) return { source: 'geo-uri', ...query };
    const [lat, lng] = url.pathname.split(';')[0].split(',');
    const point = coords(lat, lng);
    // A text-only geo query uses 0,0 as a placeholder, not a destination.
    if (!point || (url.searchParams.has('q') && !point.lat && !point.lng)) return null;
    return { source: 'geo-uri', coords: point };
  }
  // Read custom schemes locally. Never open the pasted URL or follow redirects.
  const host = nativeHosts[url.protocol];
  if (host) url = new URL('https://' + host + '/' + url.search);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  for (const adapter of Object.values(adapters)) {
    if (!adapter.host.test(url.hostname)) continue;
    const result = adapter.read(url);
    return result && { source: adapter.source, ...result };
  }
  const generic = queryPoint(url.searchParams);
  return generic && { source: 'url', coords: generic };
}

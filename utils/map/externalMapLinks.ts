import { wgs84ToGcj02 } from './chinaCoords';

type Pin = { lat: number; lng: number; label: string };

/** Each provider owns the coordinate system and parameter order of its public link. */
export const EXTERNAL_MAP_SERVICES = [
  {
    id: 'apple', label: 'Apple 地图', englishLabel: 'Apple Maps',
    url: ({ lat, lng, label }: Pin) => {
      const gcj = wgs84ToGcj02(lat, lng);
      return `https://maps.apple.com/?ll=${gcj.lat},${gcj.lng}&q=${encodeURIComponent(label)}`;
    }
  },
  {
    id: 'amap', label: '高德地图', englishLabel: 'Amap',
    url: ({ lat, lng, label }: Pin) => {
      const gcj = wgs84ToGcj02(lat, lng);
      const point = encodeURIComponent(`${gcj.lng},${gcj.lat}`);
      return `https://uri.amap.com/marker?position=${point}&name=${encodeURIComponent(label)}&src=Mapp&callnative=0`;
    }
  },
  {
    id: 'baidu', label: '百度地图', englishLabel: 'Baidu Maps',
    url: ({ lat, lng, label }: Pin) =>
      `https://api.map.baidu.com/marker?location=${encodeURIComponent(`${lat},${lng}`)}&title=${encodeURIComponent(label)}&coord_type=wgs84&output=html&src=Mapp`
  },
  {
    id: 'google', label: 'Google 地图', englishLabel: 'Google Maps',
    url: ({ lat, lng }: Pin) =>
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`
  },
  {
    id: 'tencent', label: '腾讯地图', englishLabel: 'Tencent Maps',
    url: ({ lat, lng, label }: Pin) => {
      const gcj = wgs84ToGcj02(lat, lng);
      // Semicolons and pipes delimit fields and additional markers even after URL decoding.
      const title = Array.from(label.replace(/[;|:]/g, ' ')).slice(0, 10).join('');
      return `https://apis.map.qq.com/uri/v1/marker?marker=coord:${gcj.lat},${gcj.lng};title:${encodeURIComponent(title)}&referer=Mapp`;
    }
  },
  {
    id: 'osm', label: 'OpenStreetMap', englishLabel: 'OpenStreetMap',
    url: ({ lat, lng }: Pin) =>
      `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`
  }
] as const;

export type ExternalMapServiceId = typeof EXTERNAL_MAP_SERVICES[number]['id'];
export type ExternalMapAppId = ExternalMapServiceId | 'system';

export function hasNavigableGpsCoords(coords: { lat: number; lng: number } | null | undefined): boolean {
  if (!coords) return false;
  const { lat, lng } = coords;
  return Number.isFinite(lat) && Number.isFinite(lng) &&
    Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0);
}

/** App schemes are device-local. Shared links must work across devices. */
export function externalMapShareUrl(
  appId: ExternalMapAppId,
  lat: number,
  lng: number,
  opts?: { label?: string }
): string | null {
  if (!hasNavigableGpsCoords({ lat, lng })) return null;
  const id = appId === 'system' ? 'google' : appId;
  const provider = EXTERNAL_MAP_SERVICES.find(service => service.id === id);
  const label = opts?.label?.trim() || 'mark';
  return provider?.url({ lat, lng, label }) ?? null;
}

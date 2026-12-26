/**
 * 外部地图导航：优先用 geo: / 原生 App scheme 唤起系统「用何应用打开」，
 * 避免 window.open(https://…) 直接进网页。
 *
 * 应用内坐标为 WGS-84；Apple / 高德等国内图源按需转 GCJ-02。
 */

import { wgs84ToGcj02 } from './chinaCoords';

import {
  EXTERNAL_MAP_SERVICES, externalMapShareUrl, hasNavigableGpsCoords,
  type ExternalMapAppId
} from './externalMapLinks';

export { externalMapShareUrl, hasNavigableGpsCoords, type ExternalMapAppId };

export function isLikelyIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  return navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1;
}

export function isLikelyAndroid(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent || '');
}

function isLikelyMobile(): boolean {
  if (typeof navigator === 'undefined') return false;
  if (isLikelyIOS() || isLikelyAndroid()) return true;
  return /Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent || '');
}

/** 同页跳转 scheme（供一键导航的原生 App 路径使用）。 */
function assignUrl(url: string): void {
  window.location.assign(url);
}

/** 用户从地图服务列表明确选择后，网页端在新窗口打开点位。 */
function openWebMap(url: string): void {
  window.open(url, '_blank', 'noopener,noreferrer');
}

/**
 * 网页无法可靠侦测某个地图 App 是否已安装。移动端先尝试它的 scheme；
 * 若页面没有离开，再以该服务的网页点位页兜底，且永远不传路线参数。
 */
function openNativeMapWithFallback(nativeUrl: string, fallbackUrl: string): void {
  assignUrl(nativeUrl);
  window.setTimeout(() => {
    if (document.visibilityState === 'visible') openWebMap(fallbackUrl);
  }, 900);
}

export type ExternalMapAppChoice = { id: ExternalMapAppId; label: string };

export function listExternalMapApps(
  translate: (zh: string, en: string) => string = zh => zh
): ExternalMapAppChoice[] {
  return EXTERNAL_MAP_SERVICES.map(({ id, label, englishLabel }) => ({
    id, label: translate(label, englishLabel)
  }));
}

function geoUri(lat: number, lng: number, label: string): string {
  // geo: 为通用意图；多数地图 App 会自行处理 WGS-84
  const q = label ? `${lat},${lng}(${label})` : `${lat},${lng}`;
  return `geo:${lat},${lng}?q=${encodeURIComponent(q)}`;
}

function appleMapsAppUri(lat: number, lng: number, label: string): string {
  const gcj = wgs84ToGcj02(lat, lng);
  let url = `maps://?ll=${gcj.lat},${gcj.lng}`;
  if (label) url += `&q=${encodeURIComponent(label)}`;
  return url;
}

function amapAppUri(lat: number, lng: number, label: string): string {
  const gcj = wgs84ToGcj02(lat, lng);
  const scheme = isLikelyIOS() ? 'iosamap' : 'androidamap';
  return `${scheme}://viewMap?sourceApplication=Mapp&poiname=${encodeURIComponent(label || '点位')}&lat=${gcj.lat}&lon=${gcj.lng}&dev=0`;
}

function baiduAppUri(lat: number, lng: number, label: string): string {
  return `baidumap://map/marker?location=${lat},${lng}&title=${encodeURIComponent(label || '点位')}&coord_type=wgs84&src=Mapp`;
}

/** 打开指定地图服务并标出点位；不发起路线导航。 */
export function openExternalMapApp(
  appId: ExternalMapAppId,
  lat: number,
  lng: number,
  opts?: { label?: string }
): void {
  const url = externalMapShareUrl(appId, lat, lng, opts);
  if (!url) return;
  const label = opts?.label?.trim() || 'mark';

  if (appId === 'system' && isLikelyMobile()) return assignUrl(geoUri(lat, lng, label));
  if (appId === 'apple' && isLikelyIOS()) return openNativeMapWithFallback(appleMapsAppUri(lat, lng, label), url);
  if (appId === 'amap' && isLikelyMobile()) return openNativeMapWithFallback(amapAppUri(lat, lng, label), url);
  if (appId === 'baidu' && isLikelyMobile()) return openNativeMapWithFallback(baiduAppUri(lat, lng, label), url);
  if (appId === 'google' && isLikelyIOS()) {
    return openNativeMapWithFallback('comgooglemaps://?q=' + encodeURIComponent(`${lat},${lng}`) + '&zoom=16', url);
  }
  // Universal links also let Android open the selected service instead of an unrelated default app.
  openWebMap(url);
}

/**
 * 旧的一键路线导航入口：移动端优先 geo:（系统询问用何应用）；
 * iOS 无多应用选择器时退到 Apple 地图 App（maps://，非网页）；
 * 桌面打开 Google 网页版。
 *
 * 新界面中的「在地图中打开」请使用 ExternalNavigationSheet + openExternalMapApp，
 * 该路径只会标出点位，不会创建路线。
 */
export function openExternalNavigation(
  lat: number,
  lng: number,
  opts?: { label?: string }
): void {
  openExternalMapApp(isLikelyIOS() ? 'apple' : 'system', lat, lng, opts);
}

/** @deprecated 保留兼容；中国境内判断见 chinaCoords */
export { isCoordInChina } from './chinaCoords';

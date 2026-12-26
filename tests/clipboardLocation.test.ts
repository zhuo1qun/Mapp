import './externalMapLinks.test';
import assert from 'node:assert/strict';
import { locationNoteText, parseClipboardLocation, parseSingleMapLink } from '../utils/map/clipboardLocation';
import {
  EXTERNAL_MAP_SERVICES,
  externalMapShareUrl
} from '../utils/map/externalMapLinks';
import { bd09ToWgs84, gcj02ToWgs84 } from '../utils/map/chinaCoords';

const shanghai = { lat: 31.230416, lng: 121.473701 };

function assertNear(actual: number, expected: number, label: string) {
  assert.ok(Math.abs(actual - expected) < 0.00002, `${label}: expected ${expected}, got ${actual}`);
}

for (const { id: appId } of EXTERNAL_MAP_SERVICES) {
  for (const point of [shanghai, { lat: -33.865, lng: 151.209 }, { lat: 51.51, lng: -0.123 }]) {
    const label = 'A & B 你好';
    const url = externalMapShareUrl(appId, point.lat, point.lng, { label });
    assert.ok(url, `${appId} should create a share URL`);
    const parsed = parseClipboardLocation(`朋友分享了一个点位：${url}\n请在地图中查看`);
    assert.ok(parsed, `${appId} share URL should be recognized from surrounding text`);
    assert.deepEqual(parseSingleMapLink(url), parsed, appId + ' shared with Board and Table');
    assertNear(parsed.coords.lat, point.lat, `${appId} latitude`);
    assertNear(parsed.coords.lng, point.lng, `${appId} longitude`);
    if (appId !== 'google' && appId !== 'osm') assert.equal(parsed.title, label);
  }
}

assert.equal(parseSingleMapLink('31.23,121.47'), null);
assert.equal(parseSingleMapLink('See https://maps.apple.com/?ll=31,121'), null);
assert.equal(parseSingleMapLink('https://example.org/?x=113&y=27'), null);
assert.equal(parseSingleMapLink('https://maps.app.goo.gl/shortlink'), null);
assert.equal(locationNoteText({source:'coordinates', coords: shanghai, title:'上海', body:'Body'}), '# 上海\n\nBody');

const osm = parseClipboardLocation('https://www.openstreetmap.org/?mlat=48.85837&mlon=2.294481#map=18/48.85837/2.294481');
assert.deepEqual(osm?.coords, { lat: 48.85837, lng: 2.294481 });

const generic = parseClipboardLocation('查看网页 https://example.com/place?latitude=35.65858&longitude=139.745433');
assert.deepEqual(generic?.coords, { lat: 35.65858, lng: 139.745433 });

const appleUnified = parseClipboardLocation('https://maps.apple.com/place?coordinate=31.230416,121.473701&name=上海');
assert.deepEqual(appleUnified?.coords, shanghai);

const amapWgs84 = parseClipboardLocation('https://uri.amap.com/marker?position=121.473701,31.230416&coordinate=wgs84');
assert.deepEqual(amapWgs84?.coords, shanghai);

const baiduDefault = parseClipboardLocation('https://api.map.baidu.com/marker?location=31.237,121.484&output=html');
const expectedBaidu = bd09ToWgs84(31.237, 121.484);
assertNear(baiduDefault!.coords.lat, expectedBaidu.lat, 'Baidu default BD-09 latitude');
assertNear(baiduDefault!.coords.lng, expectedBaidu.lng, 'Baidu default BD-09 longitude');

const googlePlaceData = parseClipboardLocation('https://www.google.com/maps/place/Test/data=!3d31.230416!4d121.473701!16s');
assert.deepEqual(googlePlaceData?.coords, shanghai);

const amapIframe = parseClipboardLocation(
  '<iframe src="https://www.amap.com/ssr/embed/place?id=B0KDY9SGRX&amp;name=Good+Lab&amp;lng=114.150868&amp;lat=22.335088&amp;address=Kowloon&amp;zoom=16"></iframe>'
);
assert.ok(amapIframe, 'Amap iframe embed HTML should be recognized');
assert.equal(amapIframe.source, 'amap');
assert.equal(amapIframe.title, 'Good Lab');
assert.equal(amapIframe.body, 'Kowloon');
const expectedAmapIframe = gcj02ToWgs84(22.335088, 114.150868);
assertNear(amapIframe.coords.lat, expectedAmapIframe.lat, 'Amap iframe latitude');
assertNear(amapIframe.coords.lng, expectedAmapIframe.lng, 'Amap iframe longitude');

const escapedAmapIframe = parseClipboardLocation(
  '<iframe src="https\\://www\\.amap.com/ssr/embed/place?lng=114.150868&amp;lat=22.335088"></iframe>'
);
assert.ok(escapedAmapIframe, 'escaped Amap iframe text should be recognized');

assert.equal(parseClipboardLocation('https://example.com/article-without-location'), null);

// A shared page often contains both a pin and a different viewport center.
const place = parseClipboardLocation('https://www.google.co.uk/maps/place/People%27s+Square/@30,120,15z/data=!3d31.230416!4d121.473701?hl=en');
assert.equal(place?.title, "People's Square");
assert.deepEqual(place?.coords, shanghai);
for (const raw of [
  '<iframe src="//www.google.com/maps/embed?pb=!1m2!2d121.473701!3d31.230416!4f0"></iframe>',
  'https://maps.google.com/maps?q=loc:31.230416%2C121.473701',
  'https://www.google.com/maps/search/31.230416,+121.473701/@30,120,15z',
  'https://www.google.com/maps/dir/30,120/31.230416,121.473701/@29,119,12z',
  'https://www.google.com/maps/dir/?api=1&origin=1,2&destination=31.230416,121.473701',
  'comgooglemaps://?center=31.230416%2C121.473701&zoom=16',
  'https://maps.apple.com/directions?source=1,2&destination=31.230416,121.473701&center=3,4',
  'maps.apple.com/place?coordinate%3D31.230416%2C\n121.473701%26name%3D上海',
  'https://www.amap.com/ssr/embed/place?lng=121.473701&lat=31.230416&coordinate=WGS84&center=1,2',
  'https://uri.amap.com/navigation?from=120,30&to=121.473701,31.230416,Park&coordinate=wgs84',
  'https://api.map.baidu.com/direction?destination=latlng:31.230416,121.473701|name:上海&coord_type=wgs84',
  'baidumap://map/marker?location=31.230416,121.473701&coord_type=wgs84',
  'https://www.openstreetmap.org/export/embed.html?marker=31.230416%2C121.473701',
  'https://osm.org/#map=16/31.230416/121.473701',
  'https://www.bing.com/maps?cp=31.230416~121.473701',
  'geo:0,0?q=31.230416%2C121.473701(Shanghai)',
  '经度：121.473701，纬度：31.230416',
  'lat:31.230416 lng:121.473701',
  '（31.230416，121.473701）'
]) {
  assert.deepEqual(parseClipboardLocation(raw)?.coords, shanghai, raw);
}

const tencent = parseClipboardLocation('https://apis.map.qq.com/uri/v1/marker?marker=coord:31.23,121.47;title:Park;addr:Street&center=30,120');
assert.deepEqual(tencent, {
  coords: gcj02ToWgs84(31.23, 121.47), title: 'Park', body: 'Street', source: 'tencent-maps'
});
for (const raw of [
  'qqmap://map/routeplan?fromcoord=1,2&tocoord=31.23,121.47',
  'androidamap://viewMap?lat=31.23&lon=121.47&dev=0',
  'maps://?ll=31.23%2C121.47&q=Park',
  'https://api.map.baidu.com/marker?location=31.23,121.47&coord_type=gcj02'
]) {
  assert.deepEqual(parseClipboardLocation(raw)?.coords, gcj02ToWgs84(31.23, 121.47), raw);
}

for (const raw of [
  'https://maps.app.goo.gl/example',
  'https://www.google.com/search?q=1,2',
  'https://maps.google.com/?q=Times%20Square',
  'https://notgoogle.com/maps/@1,2,12z',
  'https://www.google.com/maps/search/?query=31.23,121.47broken',
  'https://example.org/?lat=&lng=1',
  'https://example.org/?lat=31.23meters&lng=121.47',
  'https://apis.map.qq.com/uri/v1/marker?marker=coord:91,30',
  'https://maps.apple.com/place?coordinate=1,181',
  'geo:0,0?q=coffee',
  'flat:1 lng:2',
  '95,-130'
]) {
  assert.equal(parseClipboardLocation(raw), null, raw);
}

console.log('PASS: map link round trips, clipboard wrappers, coordinate systems, marker priority and invalid coordinates');

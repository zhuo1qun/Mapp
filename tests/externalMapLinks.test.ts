import assert from 'node:assert/strict';
import { externalMapShareUrl, hasNavigableGpsCoords, listExternalMapApps } from '../utils/map/openExternalNavigation';

const badCoords = [[0, 0], [NaN, 0], [0, Infinity], [-90.01, 1], [1, 180.01]];
const providers = listExternalMapApps();
const english = listExternalMapApps((_, en) => en);
assert.deepEqual(english.map(app => app.id), providers.map(app => app.id));
assert.equal(english[0].label, 'Apple Maps');
assert.equal(providers[0].label, 'Apple 地图');

for (const { id } of providers) {
  for (const [lat, lng] of badCoords) assert.equal(externalMapShareUrl(id, lat, lng), null);
  const url = new URL(externalMapShareUrl(id, 51.503, -0.117, { label: 'A&B + #地点' })!);
  assert.equal(url.protocol, 'https:');
  assert.equal(url.searchParams.has('B'), false, id);
  assert.equal(url.hash !== '', id === 'osm', id);
  assert.equal(url.searchParams.has('destination'), false, 'open a point, never a route');
}
assert.equal(hasNavigableGpsCoords({ lat: 0, lng: 120 }), true);
assert.equal(hasNavigableGpsCoords({ lat: 90, lng: 0 }), true);
assert.equal(new URL(externalMapShareUrl('amap', 51.503, -0.117)!).searchParams.get('position'), '-0.117,51.503');
assert.equal(new URL(externalMapShareUrl('baidu', 51.503, -0.117)!).searchParams.get('coord_type'), 'wgs84');
assert.equal(new URL(externalMapShareUrl('google', 51.503, -0.117)!).searchParams.get('query'), '51.503,-0.117');
assert.equal(new URL(externalMapShareUrl('tencent', 51.503, -0.117, { label: 'X;Y|Z' })!).searchParams.get('marker'), 'coord:51.503,-0.117;title:X Y Z');
assert.equal(externalMapShareUrl('system', 1, 2), externalMapShareUrl('google', 1, 2));

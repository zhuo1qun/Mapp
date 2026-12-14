import assert from 'node:assert/strict';
import {
  MAP_ELEMENT_PANE_Z,
  mapPinZIndexOffset,
  mapTextLabelAnchorY,
  mapTextLabelZIndexOffset
} from '../utils/map/mapElementZOrder';

assert.ok(MAP_ELEMENT_PANE_Z.pins < MAP_ELEMENT_PANE_Z.labels);

assert.equal(mapTextLabelZIndexOffset({}), 0);
assert.ok(mapTextLabelZIndexOffset({ favorite: true }) < mapTextLabelZIndexOffset({ selected: true }));
assert.ok(mapTextLabelZIndexOffset({ selected: true }) < mapTextLabelZIndexOffset({ hovered: true }));
assert.equal(mapTextLabelAnchorY(32, 40, 5), 77);
assert.ok(mapTextLabelAnchorY(32, 96, 5) > mapTextLabelAnchorY(32, 40, 5));

const plainPin = mapPinZIndexOffset({ stackRank: 2 });
const mediaEquivalentPin = mapPinZIndexOffset({ stackRank: 2 });
assert.equal(plainPin, mediaEquivalentPin);
assert.ok(mapPinZIndexOffset({ favorite: true }) > mapPinZIndexOffset({}));
assert.ok(mapPinZIndexOffset({ selected: true }) > mapPinZIndexOffset({ favorite: true, stackRank: 100 }));

console.log('PASS: Mapping panes and semantic z-order stay deterministic');

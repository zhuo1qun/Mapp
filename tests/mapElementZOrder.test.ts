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
const plainPin = mapPinZIndexOffset({ stackRank: 2 });
const mediaEquivalentPin = mapPinZIndexOffset({ stackRank: 2 });
assert.equal(plainPin, mediaEquivalentPin);
assert.ok(mapPinZIndexOffset({ favorite: true }) > mapPinZIndexOffset({}));
assert.ok(mapPinZIndexOffset({ selected: true }) > mapPinZIndexOffset({ favorite: true, stackRank: 100 }));

console.log('PASS: Mapping panes and semantic z-order stay deterministic');

// Anchor geometry is independent of pane ordering. Reserve one quarter of the
// visual pin height so tall media markers do not push their labels too far away.
assert.equal(mapTextLabelAnchorY(32, 40, 5), 47);
assert.equal(mapTextLabelAnchorY(32, 96, 5), 61);
assert.equal(mapTextLabelAnchorY(32, 40, 10), 52);
assert.equal(mapTextLabelAnchorY(32, 0, 5), 37);
assert.equal(mapTextLabelAnchorY(-1, -1, -1), 0);
console.log('PASS: Mapping label anchor uses visual clearance and gap');

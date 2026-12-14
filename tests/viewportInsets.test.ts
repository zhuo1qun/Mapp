import assert from 'node:assert/strict';
import { calculateVisualViewportInsets } from '../utils/ui/visualViewportInsets';
import { resolveAppViewportSurface, viewportSurfaceMetaColor } from '../utils/ui/viewportSurface';

assert.deepEqual(
  calculateVisualViewportInsets(
    { width: 390, height: 844 },
    { offsetTop: 47, offsetLeft: 0, width: 390, height: 714 }
  ),
  { top: 47, right: 0, bottom: 83, left: 0 }
);

assert.deepEqual(
  calculateVisualViewportInsets(
    { width: 844, height: 390 },
    { offsetTop: 0, offsetLeft: 47, width: 750, height: 369 }
  ),
  { top: 0, right: 47, bottom: 21, left: 47 }
);

assert.deepEqual(
  calculateVisualViewportInsets(
    { width: 744, height: 1024 },
    { offsetTop: 24, offsetLeft: 0, width: 744, height: 976 }
  ),
  { top: 24, right: 0, bottom: 24, left: 0 }
);

assert.deepEqual(
  calculateVisualViewportInsets(
    { width: 1024, height: 744 },
    { offsetTop: 24, offsetLeft: 0, width: 1024, height: 696 }
  ),
  { top: 24, right: 0, bottom: 24, left: 0 },
  'iPad landscape keeps its status-bar inset at the top instead of treating it like iPhone landscape'
);

assert.equal(
  calculateVisualViewportInsets(
    { width: 390, height: 844 },
    { offsetTop: 0, offsetLeft: 0, width: 390, height: 390 }
  ).bottom,
  0,
  'the software keyboard is not treated as a bottom safe area'
);

assert.equal(
  resolveAppViewportSurface({ hasActiveProject: true, viewMode: 'map', mapStyleId: 'blank' }),
  'map-blank'
);
assert.equal(
  resolveAppViewportSurface({ hasActiveProject: true, viewMode: 'board', mapStyleId: 'blank' }),
  'board'
);
assert.equal(
  resolveAppViewportSurface({ hasActiveProject: false, viewMode: 'table', mapStyleId: 'blank' }),
  'home'
);
assert.equal(viewportSurfaceMetaColor('map', '#ffdd00'), '#dddddd');
assert.equal(viewportSurfaceMetaColor('home', '#ffdd00'), '#ffdd00');

console.log('PASS: iPhone/iPad viewport insets and PWA surface backgrounds stay deterministic');

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import React from 'react';
import renderer from 'react-test-renderer';

const result = await build({
  stdin: { contents: `
    export * from './components/hooks/useFileDropZone';
    export * from './components/hooks/useWorkspaceTransition';
    export { workspaceLayout } from './components/hooks/useWorkspaceLayout';
    export * from './components/hooks/useBoardInteractionMachine';
    export * from './components/hooks/useBoardPointerCapture';
    export * from './components/hooks/useNoteSelection';
    export * from './components/ProjectSelection';
    export { display } from './utils/preferences/viewDisplay';
    export * from './components/board/useBoardGesturePreviews';
    export * from './components/board/useBoardViewport';
    export * from './components/board/useBoardCanvasTools';
    export * from "./components/board/useBoardBrowseFilters";
    export * from "./components/layer/useProjectLayers";
    export * from './components/board/useBoardResizeHandles';
    export * from './components/board/useBoardGestureLifecycle';
    export * from './components/board/createBoardPointerDownHandler';
    export * from './components/board/createBoardPointerMoveHandler';
    export * from './components/board/createBoardPointerUpHandler';
    export * from './components/hooks/useMapToolbar';
    export * from './components/hooks/useMapDisplayControls';
    export * from './components/hooks/useMapSpatialTransfer';
    export * from './components/hooks/useMapMarkerDrag';
    export * from './components/hooks/useMapNoteSelection';
    export * from './components/hooks/useMapLocationControls';
    export * from './components/hooks/useMapViewportSize';
    export * from './utils/map/pendingMapLocate';
    export * from './utils/board/boardEditModeFit';
    export * from './utils/ui/workspaceTransientDismiss';
    export * from './utils/ui/workspacePageLifecycle';
  `, resolveDir: process.cwd() },
  jsx: 'automatic', bundle: true, platform: 'node', format: 'cjs', write: false, packages: 'external'
});
const mod = { exports: {} };
new Function('module', 'require', result.outputFiles[0].text)(mod, createRequire(import.meta.url));
const api = mod.exports;
const { act, create } = renderer;

// Each test is its own node process. Advance animation frames separately from delayed tasks.
let time = 1000, serial = 0, tree;
const timers = new Map(), raf = new Map(), cache = new Map();
Date.now = () => time;
globalThis.setTimeout = (fn, ms) => { timers.set(++serial, { at: time + ms, fn }); return serial; };
globalThis.clearTimeout = id => timers.delete(id);
globalThis.requestAnimationFrame = fn => { raf.set(++serial, fn); return serial; };
globalThis.cancelAnimationFrame = id => raf.delete(id);
globalThis.sessionStorage = { getItem: key => cache.get(key), setItem: (key, value) => cache.set(key, value) };
globalThis.window = Object.assign(new EventTarget(), {
  setTimeout, clearTimeout, requestAnimationFrame, cancelAnimationFrame,
  getComputedStyle: () => ({ zIndex: 'auto' })
});
globalThis.HTMLInputElement = class {};
globalThis.HTMLTextAreaElement = class {};
function tick(ms) {
  const end = time + ms;
  while (timers.size) {
    const [id, timer] = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
    if (timer.at > end) break;
    timers.delete(id);
    time = timer.at;
    act(() => { timer.fn(); });
  }
  time = end;
}
function paint() {
  const pending = [...raf.values()];
  raf.clear();
  act(() => { pending.forEach(fn => fn(time)); });
}
function render(Component, props = {}) {
  act(() => {
    const element = React.createElement(Component, props);
    if (tree) tree.update(element);
    else tree = create(element);
  });
}
function unmount() {
  act(() => tree.unmount());
  tree = null;
  assert.equal(timers.size, 0);
  assert.equal(raf.size, 0);
}

// Workspace transitions share a clock for local loads and room restoration.
{
  let workspace, pending, loads = 0, home = 0;
  function Workspace({ active = false, reduced = false }) {
    workspace = api.useWorkspaceTransition(active, reduced);
    return null;
  }
  const advance = async ms => act(async () => { tick(ms); });
  const frames = async () => act(async () => { paint(); paint(); });
  const start = async fn => act(async () => { pending = fn(); });
  const load = async () => { loads++; return true; };
  const local = { kind: 'local', id: 'a' };
  render(Workspace);
  await start(() => workspace.enter(local, load));
  assert.equal(workspace.pendingEnterWorkspaceFromHome, true);
  assert.equal(await workspace.enter(local, load), false);
  assert.equal(loads, 0);
  await frames();
  await advance(300);
  assert.equal(loads, 1);
  render(Workspace, { active: true });
  await advance(380);
  assert.equal(workspace.isProjectEnterFullWidth, false);
  assert.equal(workspace.isProjectEnterTransition, true);
  await frames();
  await advance(300);
  assert.equal(await pending, true);
  assert.equal(workspace.inProjectHomeTransition, false);
  await start(() => workspace.enterRoom('room', () => loads++));
  await frames();
  await advance(300);
  assert.equal(workspace.openingRoom, 'room');
  await act(async () => workspace.finishRoomRestore('room', false));
  assert.equal(await pending, false);
  assert.equal(workspace.openingRoom, undefined);
  await start(() => workspace.enterRoom('other', () => loads++));
  await frames();
  await advance(300);
  await act(async () => workspace.finishRoomRestore('other', true));
  const interrupted = pending;
  await start(() => workspace.returnHome(() => home++));
  assert.equal(await interrupted, false);
  assert.equal(workspace.returnHomeClearingSelection, true);
  await advance(220);
  assert.equal(workspace.sidebarExpandingToHome, true);
  await advance(680);
  assert.equal(home, 1);
  render(Workspace);
  await frames();
  await pending;
  assert.equal(workspace.atSteadyProjectHome, true);
  await start(() => workspace.enter({ id: 'default', kind: 'preview' }, load));
  render(Workspace, { active: true });
  assert.equal(workspace.isSidebarOpen, false);
  render(Workspace, { active: true, reduced: true });
  await start(() => workspace.enter(local, load));
  assert.equal(await pending, true);
  await start(() => workspace.returnHome(() => home++));
  assert.equal(home, 2);
  render(Workspace);
  await start(() => workspace.enter(local, load));
  unmount();
  assert.equal(await pending, false);
  assert.equal(api.workspaceLayout(1280, 800, true, true).expanded.width, 794);
  assert.equal(api.workspaceLayout(390, 800, true, true).expanded.height, 496);
  assert.equal(api.workspaceLayout(390, 800, false, false).leftInset, 0);
  assert.equal(api.workspaceLayout(1280, 800, false, false).leftInset, 360);
  console.log('PASS workspace transitions, cancellation, reduced motion and responsive layout');
}

// Opening the create dialog must disarm the home drop zone and clear its overlay.
{
  let zone;
  const received = [];
  function DropZone({ enabled }) {
    zone = api.useFileDropZone(data => received.push(data), enabled);
    return null;
  }
  const event = { preventDefault() {}, stopPropagation() {}, dataTransfer: { types: ['Files'] } };
  render(DropZone, { enabled: true });
  act(() => zone.rootProps.onDragEnter(event));
  assert.equal(zone.isDragging, true);
  render(DropZone, { enabled: false });
  assert.equal(zone.isDragging, false);
  act(() => zone.rootProps.onDrop(event));
  assert.equal(received.length, 0);
  render(DropZone, { enabled: true });
  act(() => zone.rootProps.onDrop(event));
  assert.deepEqual(received, [event.dataTransfer]);
  unmount();
}

const notes = ['a', 'b', 'c'].map((id, index) => ({
  id, text: index ? id : '', boardX: index * 400, boardY: 0,
  images: index ? [] : ['img-a'], variant: index ? 'standard' : 'image',
  coords: { lat: 20 + index, lng: 115 }, tags: []
}));
const rect = { left: 10, top: 20, width: 900, height: 600 };
const pointers = new Set();
const canvas = {
  getBoundingClientRect: () => rect, tagName: 'DIV', closest: () => null,
  classList: { contains: () => false },
  setPointerCapture(id) { pointers.add(id); },
  releasePointerCapture(id) { pointers.delete(id); },
  hasPointerCapture: id => pointers.has(id)
};
const containerRef = { current: canvas };
const event = (clientX, clientY, pointerId = 1) => ({
  currentTarget: canvas, target: canvas, clientX, clientY, pointerId,
  button: 0, shiftKey: false, stopPropagation() {}, preventDefault() {}
});
const noop = () => {};
const frames = [{ id: 'f', x: 0, y: 0, width: 300, height: 200 }];
const frameWrites = [], noteWrites = [], batchWrites = [];
let machine, selection, tools, previews, viewport, handles, lifecycle, down, move, up;
function Board({ edit = false, records = notes, groups = frames }) {
  machine = api.useBoardInteractionMachine();
  const capture = api.useBoardPointerCapture(containerRef);
  selection = api.useNoteSelection();
  viewport = api.useBoardViewport({ containerRef, notes: records, workspaceEditMode: edit });
  previews = api.useBoardGesturePreviews(records, groups, selection.selectedNoteIds.size, machine.interactionKind);
  tools = api.useBoardCanvasTools({
    workspaceEditMode: edit, onWorkspaceEditModeChange: noop, clearSelection: selection.clearSelection,
    clearLocalPreviews: previews.clearLocalPreviews, resetInteraction: machine.resetInteraction, isZooming: false
  });
  const options = {
    ...machine, ...selection, ...viewport, ...tools, ...capture, ...previews, containerRef,
    notes: records, frames: groups, workspaceEditMode: edit, startBoardLongPress: noop, cancelBrowseLongPress: noop,
    clearLongPress: noop, longPressStartRef: React.useRef(null), boardLongPressTriggeredRef: React.useRef(false),
    clearBoardLongPress: noop, onUpdateFrames: value => frameWrites.push(value),
    onUpdateNote: value => noteWrites.push(value), applyProjectNotes: value => batchWrites.push(value)
  };
  down = api.createBoardPointerDownHandler(options);
  move = api.createBoardPointerMoveHandler(options);
  up = api.createBoardPointerUpHandler(options);
  lifecycle = api.useBoardGestureLifecycle({
    machine, capture, creation: options, clearGestureBounds: tools.clearGestureBounds,
    cancelPreviews: previews.cancelPreviews, dragRectRef: viewport.dragRectRef, handleBoardPointerUpController: up
  });
  handles = api.useBoardResizeHandles({ ...options, machine, viewport, previews });
  return null;
}
render(Board);
viewport.skipNextEditModeZoomRef.current = true;
render(Board, { edit: true });
assert.equal(raf.size, 0, 'touch long press skips auto-fit');
act(() => { tools.toggleBoxSelect(); down(event(10, 20)); });
assert.equal(machine.interactionKind, 'box-selecting');
act(() => move(event(110, 120)));
assert.deepEqual([...selection.selectedNoteIds], ['a']);
act(() => lifecycle.handleBoxSelectPointerCancelCapture(event(0, 0, 2)));
assert.equal(machine.interactionKind, 'box-selecting', 'unrelated pointer');
act(() => lifecycle.handleBoxSelectPointerUpCapture(event(110, 120)));
assert.equal(tools.isBoxSelecting, true);
assert.equal(tools.boxSelectEnd, null);
assert.equal(pointers.size, 0);
act(() => down(event(10, 20)));
act(() => lifecycle.handleBoxSelectLostPointerCapture(event(10, 20)));
assert.equal(machine.interactionKind, 'idle');
act(() => tools.toggleSelectNotePosition());
assert.equal(tools.isBoxSelecting, false);
act(() => tools.enableDrawFrame());
assert.equal(tools.isSelectingNotePosition, false);
act(() => down(event(110, 120)));
act(() => move(event(260, 160)));
act(() => up(event(260, 160)));
const drawn = frameWrites.pop().at(-1);
assert.deepEqual([drawn.x, drawn.y, drawn.width, drawn.height], [100, 100, 150, 100]);
assert.equal(tools.editingFrameId, drawn.id);
assert.equal(tools.isDrawingFrame, false);
act(() => handles.handleFrameDragStart(event(30, 40), frames[0]));
act(() => move(event(45, 65)));
act(() => up(event(45, 65)));
assert.deepEqual(previews.localDraggingFramePos, { x: 15, y: 25 });
tick(499);
assert.ok(previews.localDraggingFramePos);
render(Board, { edit: true, groups: frameWrites.pop() });
assert.equal(previews.localDraggingFramePos, null);
act(() => handles.handleFrameResizeStart(event(310, 220), frames[0], 'bottom-right'));
act(() => move(event(410, 320)));
act(() => up(event(410, 320)));
assert.equal(frameWrites.pop()[0].width, 400);
tick(499);
assert.equal(previews.localResizingFrameSize.height, 300);
tick(1);
assert.equal(previews.localResizingFrameSize, null);
console.log('PASS Board instant tool selection, capture, frame creation, drag and resize');

act(() => selection.selectOnly('a'));
act(() => handles.handleSelectionChromeHandleStart(event(266, 276), 'br'));
act(() => move(event(330, 340)));
act(() => up(event(330, 340)));
const resized = noteWrites.pop();
assert.equal(resized.imageWidth, 320);
assert.ok(previews.localResizingImageSize);
render(Board, { edit: true, records: [resized, ...notes.slice(1)] });
assert.equal(previews.localResizingImageSize, null);
act(() => selection.toggleSelection('b'));
act(() => handles.handleSelectionChromeHandleStart(event(666, 340), 'br'));
act(() => move(event(790, 420)));
act(() => up(event(790, 420)));
assert.ok(previews.selectionScalePreview);
assert.equal(batchWrites.length, 1);
render(Board, { edit: true, records: batchWrites[0] });
assert.equal(previews.selectionScalePreview, null);
act(() => down(event(10, 20)));
act(() => move(event(60, 45)));
assert.deepEqual(viewport.transform, { x: 50, y: 25, scale: 1 });
act(() => { window.dispatchEvent(new Event('blur')); });
assert.equal(machine.interactionKind, 'idle');
assert.equal(viewport.dragRectRef.current, null);
assert.equal(pointers.size, 0);
unmount();

render(Board);
render(Board, { edit: true });
paint();
tick(49);
assert.equal(raf.size, 0);
tick(1);
const fit = api.fitBoardNotesForEditMode(notes, rect);
tick(200);
paint();
assert.equal(viewport.transform.x, fit.x * 0.875);
tick(200);
paint();
assert.deepEqual(viewport.transform, fit);
unmount();
console.log('PASS Board image and group previews, blur and 400ms edit-mode transition');

let toolbar, display, importOpen = true;
function Toolbar({ compact = false, editor = false }) {
  const [search, setSearch] = React.useState(false);
  toolbar = api.useMapToolbar({
    compactViewport: compact, noteSlotOpen: editor, showBorderPanel: search, setShowBorderPanel: setSearch,
    setShowImportMenu: open => { importOpen = open; }
  });
  display = api.useMapDisplayControls();
  api.useMapLabelShortcut(editor, display.setShowTextLabels);
  return null;
}
render(Toolbar);
let bottom = 56;
toolbar.mapToolbarRef.current = { getBoundingClientRect: () => ({ bottom }) };
act(() => toolbar.handleToggleSettings());
assert.equal(toolbar.mapToolbarMenuTop, 64);
assert.equal(toolbar.toolbarSlotKind, 'settings');
act(() => toolbar.handleToggleLayerPanel());
act(() => toolbar.handleCloseSettings());
assert.equal(toolbar.toolbarSlotKind, 'layer', 'old window closing');
act(() => toolbar.handleToggleBorderPanel());
assert.equal(toolbar.toolbarSlotKind, 'search');
act(() => toolbar.handleToggleLocateMenu());
assert.equal(toolbar.toolbarSlotKind, 'locate');
act(() => toolbar.handleToggleCreateMenu());
assert.equal(toolbar.toolbarSlotKind, 'create');
assert.equal(toolbar.showLocateMenu, false);
render(Toolbar, { compact: true });
assert.equal(toolbar.toolbarSlotKind, null);
assert.equal(toolbar.showCreateMenu, true, 'only the compact fan opens');
act(() => api.dismissWorkspaceTransients());
assert.equal(importOpen, false);
assert.equal(toolbar.showCreateMenu, false);
assert.equal(toolbar.mapToolbarMenuTop, 64, 'exit anchor retained');
const keyT = () => act(() => { window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'T' })); });
keyT();
assert.equal(display.showTextLabels, true);
bottom = 80;
render(Toolbar, { editor: true });
assert.equal(toolbar.mapToolbarMenuTop, 88);
keyT();
assert.equal(display.showTextLabels, true, 'editor owns keyboard input');
unmount();
console.log('PASS Mapping toolbar exclusivity, compact create, close anchors and keyboard shortcut');

const coords = { lat: 40.1, lng: 110.8 };
const tray = { left: 100, top: 40, right: 280, bottom: 340 };
const edge = { clientX: 80, clientY: 20 };
const projects = [], updates = [], deleted = [];
let transfer, drag;
function Mapping({ batch }) {
  selection = api.useMapNoteSelection(notes, true, false);
  const onUpdateNote = note => updates.push(note);
  transfer = api.useMapSpatialTransfer({
    project: { id: 'test', notes }, selection,
    onUpdateProject: batch ? project => projects.push(project) : undefined,
    onUpdateNote, onDeleteNote: id => deleted.push(id)
  });
  drag = api.useMapMarkerDrag({
    ...transfer.drag, onUpdateNote, canModifyNote: () => true, denyEdit: assert.fail,
    isMarkerDraggingRef: React.useRef(false), ignoreNextMarkerClickRef: React.useRef(false),
    closeMapChrome: noop, onWorkspaceEditModeChange: noop, selectForDrag: selection.selectForDrag
  });
  return null;
}
for (const batch of [true, false]) {
  render(Mapping, { batch });
  transfer.unplacedSidebarRef.current = { getBoundingClientRect: () => tray };
  act(() => transfer.placeUnlocatedNotes(['b', 'a', 'b', 'missing'], coords));
  assert.deepEqual([...selection.selectedNoteIds], ['a', 'b']);
  assert.equal(selection.selectedNoteId, 'a');
  const placed = batch ? projects.pop().notes.slice(0, 2) : updates.splice(0);
  assert.deepEqual(placed, notes.slice(0, 2).map(note => ({ ...note, coords })));
  act(() => drag.handleMarkerLongPressDragStart(notes[1]));
  act(() => drag.handleMarkerLongPressDrag(notes[1], coords, { ...edge, clientX: 79 }));
  assert.equal(transfer.isUnplacedSidebarDropTarget, false);
  act(() => drag.handleMarkerLongPressDrag(notes[1], coords, edge));
  assert.equal(transfer.unplacedSidebarDropCount, 2);
  assert.deepEqual(transfer.noteCoordOverrides.b, coords);
  act(() => drag.handleMarkerLongPressDragEnd(notes[1], coords, edge));
  tick(0);
  const moved = batch ? projects.pop().notes.slice(0, 2) : updates.splice(0);
  assert.deepEqual(moved, notes.slice(0, 2).map(note => ({
    ...note, coords: { lat: 0, lng: 0 }, unplacedOrder: time
  })));
  assert.equal(transfer.unplacedSidebarDropCount, 0);
  assert.deepEqual(transfer.noteCoordOverrides, {});
  assert.equal(selection.selectedNoteIds.size, 0);
  window.confirm = () => false;
  act(() => transfer.deleteUnplacedMapNotes(['a']));
  assert.equal(projects.length + deleted.length, 0);
  window.confirm = () => true;
  act(() => transfer.deleteUnplacedMapNotes(['a', 'b']));
  if (batch) assert.deepEqual(projects.pop().notes, [notes[2]]);
  else assert.deepEqual(deleted.splice(0), ['a', 'b']);
  unmount();
}
console.log('PASS Mapping multi-drag, 20px tray tolerance, both write paths and delete confirmation');

const flights = [], invalidations = [];
let connected = true, moveEnd, locate, resolveLocation, orientations = 0;
const map = {
  getContainer: () => ({ isConnected: connected }),
  getCenter: () => ({ lat: 0, lng: 0 }), getZoom: () => 6,
  flyTo: (...args) => flights.push(args),
  once: (event, fn) => { assert.equal(event, 'moveend'); moveEnd = fn; },
  invalidateSize: args => invalidations.push(args)
};
const mapInstanceRef = { current: map };
const location = {
  requestLocation: options => {
    assert.deepEqual(options, { requestOrientation: true });
    return new Promise(resolve => { resolveLocation = resolve; });
  },
  setLocationError: noop,
  requestOrientationPermission() { orientations++; }
};
function Location({ live }) {
  const mapViewMountedRef = React.useRef(true);
  React.useLayoutEffect(() => () => { mapViewMountedRef.current = false; }, []);
  locate = api.useMapLocationControls({
    projectId: 'p', mapInstance: map, mapInstanceRef, mapViewMountedRef,
    location: { ...location, currentLocation: live }
  });
  api.useMapViewportSize(map, 'p');
  return null;
}
render(Location, { live: coords });
assert.equal(flights.length, 0);
await act(async () => locate.handleLocateCurrentPosition());
assert.equal(orientations, 1);
assert.deepEqual(flights.pop(), [[40.1, 110.8], 16, { duration: 0.9 }]);
act(() => api.dispatchWorkspacePageResume('bfcache'));
paint();
tick(140);
assert.equal(invalidations.filter(item => item.pan === false && item.animate === false).length, 2);
render(Location);
act(() => { void locate.handleLocateCurrentPosition(); });
assert.equal(locate.locatingActive, true);
connected = false;
unmount();
await act(async () => resolveLocation(coords));
assert.equal(flights.length, 0);
assert.deepEqual(api.peekReadyMapLocate('p'), { ...coords, zoom: 16 });
connected = true;
render(Location);
assert.deepEqual(flights.pop(), [[40.1, 110.8], 16, { duration: 1.5 }]);
act(() => moveEnd());
assert.equal(api.getPendingMapLocate('p'), null);
act(() => locate.handleEnableLocation());
unmount();
await act(async () => resolveLocation(coords));
assert.equal(flights.length, 0);
console.log('PASS Mapping orientation, warm GPS, deferred fly-to, permission retry and resume');

{
  const notes = [
    { id: 'a', tags: [], startYear: 2000 },
    { id: 'b', tags: [{ label: 'B' }], startYear: 1999, endYear: 2001 },
    { id: 'outside', tags: [], startYear: 2000 }
  ];
  const changes = [];
  let filters, layers, mounted, applied;
  function Probe({ project }) {
    filters = api.useBoardBrowseFilters({
      notes, selectedNoteIds: new Set(['a', 'b']), filterFrameIds: new Set(),
      replaceSelection: ids => { applied = [...ids]; }
    });
    layers = api.useProjectLayers(notes, project, next => changes.push(next));
    return null;
  }
  act(() => { mounted = create(React.createElement(Probe, { project: { id: "p", notes } })); });
  assert.equal(layers.standard, 'tag');
  layers.changeStandard('frame');
  act(() => mounted.update(React.createElement(Probe, { project: changes[0] })));
  layers.changeLayers(layers.layers);
  assert.deepEqual(changes[1], { ...changes[0], graphFrameLayers: layers.layers });
  act(() => filters.toggleTagFilter());
  act(() => {
    filters.setBrowseTagFilterPendingDefault(false);
    filters.setBrowseTagFilterPendingUntagged(true);
  });
  assert.deepEqual(notes.filter(filters.notePassesBoardVisibilityFilters), [notes[0]]);
  act(() => filters.setBrowseTagFilterPanelOpen(false));
  assert.equal(applied, undefined);
  assert.equal(notes.filter(filters.notePassesBoardVisibilityFilters).length, 3);
  act(() => filters.toggleTimeFilter());
  act(() => {
    filters.setBrowseTimeFilterPendingMin(2000);
    filters.setBrowseTimeFilterPendingMax(2000);
  });
  act(() => filters.applyBrowseTimeFilterFromPanel());
  assert.deepEqual(applied, ['a']);
  act(() => mounted.unmount());
}

// Remount the view as the workspace does, keeping only eligible project selections.
{
  let picked, preference, mounted;
  function Consumer() {
    picked = api.useWorkspaceSelection();
    preference = api.display.retainSelection.useValue();
    return null;
  }
  const note = { id: 'a', variant: 'standard', coords: { lat: 1, lng: 2 }, boardX: 1, boardY: 1, text: 'A', tags: [], emoji: '' };
  const notes = [note, { ...note, id: 'b', isInitialPosition: true },
    { ...note, id: 'c', coords: { lat: 0, lng: 0 } }, { ...note, id: 'hidden', layerItemHidden: true },
    { ...note, id: 'img', variant: 'image' }];
  function show(view, key = 'one') {
    const el = React.createElement(api.ProjectSelection, { key, project: { id: key, notes }, view },
      React.createElement(Consumer, { key: view }));
    act(() => { if (mounted) mounted.update(el); else mounted = create(el); });
  }
  show('table');
  assert.equal(preference[0], false);
  act(() => picked.selectOnly('a'));
  show('board');
  assert.equal(picked.selectedNoteIds.size, 0);
  act(() => preference[1](true));
  show('table');
  act(() => picked.replaceSelection(new Set(['a', 'b', 'c', 'hidden'])));
  show('board');
  assert.deepEqual([...picked.selectedNoteIds], ['a', 'c']);
  show('map');
  assert.deepEqual([...picked.selectedNoteIds], ['a']);
  act(() => picked.toggleSelection('hidden'));
  assert.deepEqual([...picked.selectedNoteIds], ['a', 'hidden']);
  act(() => picked.toggleSelection('hidden'));
  act(() => picked.toggleSelection('img'));
  show('table');
  assert.deepEqual([...picked.selectedNoteIds], ['a']);
  show('map', 'two');
  assert.equal(picked.selectedNoteIds.size, 0);
  act(() => mounted.unmount());
}

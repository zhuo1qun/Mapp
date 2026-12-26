import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import React from 'react';
import renderer from 'react-test-renderer';

const motion = Object.assign(new EventTarget(), { matches: true });
const languageKey = 'mapp.ui.language.v1';
const motionKey = 'mapp.ui.motion.v1';
const data = new Map([[languageKey, 'outdated']]);
globalThis.window = Object.assign(new EventTarget(), { matchMedia: () => motion });
globalThis.document = { documentElement: { dataset: {} } };
Object.defineProperty(globalThis, 'navigator', { value: { language: 'en-GB' }, configurable: true });
globalThis.localStorage = {
  getItem: key => data.get(key) ?? null,
  setItem: (key, value) => data.set(key, value)
};

const bundle = await build({
  stdin: {
    contents: `
      export * from './utils/preferences/store';
      export * from './utils/messages';
      export * from './utils/preferences/viewDisplay';
      export { useMapDisplayControls } from './components/hooks/useMapDisplayControls';
      export { GeneralSettings } from './components/GeneralSettings';
      export { shareText } from './utils/clipboard/pointCode';
    `,
    resolveDir: process.cwd()
  },
  bundle: true, write: false, format: 'cjs', platform: 'node', packages: 'external'
});
function load() {
  const mod = { exports: {} };
  new Function('module', 'require', bundle.outputFiles[0].text)(mod, createRequire(import.meta.url));
  return mod.exports;
}
const api = load();
const stop = api.startPreferences();
const html = document.documentElement;
const { act, create } = renderer;
assert.deepEqual(api.getPreferences(), { language:'zh-CN', motion:'system', locale:'zh-CN', reduced:true });
assert.equal(html.lang, 'zh-CN');
assert.equal(html.dataset.motion, 'reduce');
const point = { text: '新建项目', coords: {lat: 28, lng: 112}, tags: [{label:'设置', color:'#fff'}] };
const link = () => api.shareText([point], 'https://example.com/');
const original = link();
let tree;
act(() => { tree = create(React.createElement(api.GeneralSettings)); });
const groups = () => tree.root.findAllByProps({ role: 'radiogroup' });
const buttons = i => groups()[i].findAllByProps({ role: 'radio' });
assert.equal(groups()[0].props['aria-label'], '界面语言');
assert.deepEqual(buttons(0).map(b => b.props.tabIndex), [-1, 0, -1]);
let focused;
const fakeButtons = buttons(0).map((_, i) => ({ focus: () => { focused = i; } }));
act(() => buttons(0)[1].props.onKeyDown({
  key: 'ArrowRight', preventDefault() {}, stopPropagation() {},
  currentTarget: { parentElement: { querySelectorAll: () => fakeButtons } }
}));
assert.equal(focused, 2);
assert.equal(groups()[0].props['aria-label'], 'Language');
assert.equal(groups()[1].props['aria-label'], 'Motion');
assert.equal(html.lang, 'en');
assert.equal(link(), original);
act(() => buttons(1)[2].props.onClick());
assert.equal(html.dataset.motion, 'full');
assert.deepEqual(load().getPreferences(), { language:'en', motion:'full', locale:'en', reduced:false });
assert.deepEqual([...data.keys()], [languageKey, motionKey]);
act(() => {
  api.setLanguage('system');
  navigator.language = 'zh-TW';
  window.dispatchEvent(new Event('languagechange'));
});
assert.equal(html.lang, 'zh-CN');
act(() => {
  api.setMotion('system');
  motion.matches = false;
  motion.dispatchEvent(new Event('change'));
});
assert.equal(html.dataset.motion, 'full');
act(() => { motion.matches = true; motion.dispatchEvent(new Event('change')); });
assert.equal(html.dataset.motion, 'reduce');
act(() => {
  data.set(languageKey, 'en');
  window.dispatchEvent(Object.assign(new Event('storage'), { key: languageKey }));
});
assert.equal(html.lang, 'en');
act(() => {
  data.clear();
  window.dispatchEvent(Object.assign(new Event('storage'), { key: null }));
});
assert.equal(html.lang, 'zh-CN');
const unsubscribeDisplay = api.startDisplayPreferences();
let map, board;
function View({ settings }) {
  map = settings.useMapDisplayControls();
  board = settings.display.boardMedia.useValue();
  return null;
}
let view;
act(() => { view = create(React.createElement(View, {settings:api})); });
assert.equal(map.showTextLabels, false);
act(() => {
  map.setShowTextLabels(value => !value);
  map.setImageSize(1.7);
  map.setImageSize(5);
  map.setClusterThreshold(65);
  board[1](false);
});
assert.equal(map.showMapMedia, true);
assert.equal(board[0], false);
act(() => view.unmount());
data.set('mapp.display.map.pinSize.v1', 'null');
const reloaded = load();
act(() => { view = create(React.createElement(View, {settings:reloaded})); });
assert.equal(map.pinSize, 1);
assert.equal(map.imageSize, 1.7);
assert.equal(map.clusterThreshold, 65);
assert.equal(map.showTextLabels, true);
assert.equal(board[0], false);
act(() => view.unmount());
act(() => { view = create(React.createElement(View, {settings:api})); });
act(() => {
  const key = 'mapp.display.board.media.v1';
  data.set(key, 'true');
  window.dispatchEvent(Object.assign(new Event('storage'), {key}));
});
assert.equal(board[0], true);
unsubscribeDisplay();
localStorage.setItem = localStorage.getItem = () => { throw new Error('Storage disabled'); };
assert.equal(load().getPreferences().language, 'zh-CN');
act(() => map.setShowMapScale(false));
assert.equal(map.showMapScale, false);
act(() => view.unmount());
act(() => { api.setLanguage('en'); api.setMotion('full'); });
assert.equal(html.lang, 'en');
assert.equal(html.dataset.motion, 'full');
assert.equal(api.translateEnglish('constructor'), 'constructor');
act(() => tree.unmount());
stop();

// Detect missing literal labels. Runtime strings such as resource percentages pass through.
for (const file of ['App.tsx', ...readdirSync('components', {recursive:true})
  .filter(path => /\.tsx?$/.test(path)).map(path => 'components/' + path)]) {
  for (const [, key] of readFileSync(file, 'utf8').matchAll(/\bmsg\(['"]([^'"\n]+)['"]\)/g)) {
    assert.ok(Object.hasOwn(api.english, key), file + ' missing translation for ' + key);
  }
}
console.log('PASS UI language, keyboard selection, motion, system and storage changes, portable data and label coverage');

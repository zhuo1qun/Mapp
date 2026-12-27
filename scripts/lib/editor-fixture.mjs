import { createRequire } from 'node:module';
import { build } from 'esbuild';
// Exercise the editor's actual callbacks, hooks, draft and IndexedDB code.
// Replace only the visual controls, TipTap instance and lazy resource entry points.
const result = await build({
  stdin: { contents: `
    export { TableView } from './components/TableView';
    export { MapNoteSlot } from './components/map/overlays/MapNoteSlot';
    export { useNoteEditorHost } from './components/hooks/useNoteEditorHost';
    export { noteEditorSlot } from './components/note-editor/noteEditorSlot';
    export { useBoardNoteMotion } from './components/board/useBoardNoteMotion';
    export * from './components/board/boardEditorNote';
    export { useBoardNoteCreation } from './components/board/useBoardNoteCreation';
    export { useBoardNoteInteraction } from './components/hooks/useBoardNoteInteraction';
    export { useMountedRef } from './components/hooks/useMountedRef';
    export { useNoteSelection } from './components/hooks/useNoteSelection';
    export { useMapNoteSession } from './components/hooks/useMapNoteSession';
    export { useMapNoteCreation } from './components/hooks/useMapNoteCreation';
    export { useMapNoteSelection } from './components/hooks/useMapNoteSelection';
    export { useMapMarkerSelection } from './components/hooks/useMapMarkerSelection';
    export { NoteEditor } from './components/NoteEditor';
    export { useMediaHandler } from './components/hooks/useMediaHandler';
  `, resolveDir: process.cwd() },
  platform: 'node', bundle: true, format: 'cjs', packages: 'external', write: false,
  define: { 'import.meta.url': '"file:///test/"' },
  plugins: [{
    name: 'editor-controls',
    setup(build) {
      // Tests use marker events without mounting Leaflet's browser renderer.
      build.onResolve({ filter: /^leaflet$/ }, () => ({ path: 'leaflet', namespace: 'control' }));
      build.onResolve({ filter: /\/DeferredNoteEditor$/ }, () => ({ path: 'DeferredNoteEditor', namespace: 'control' }));
      build.onResolve({ filter: /\/(ProjectNotesLayerPanel|WorkspaceWindowLinkOverlay|SaveBeforeCloseDialog|SettingsPanel|TableTopLeftSettingsButton|TableTopRightDownloadButton|TableWindowNavigator|ChromeWindow|NotePreviewCard)$/ }, args =>
        ({ path: args.path.split('/').pop(), namespace: 'control' }));
      build.onResolve({ filter: /\/(note-editor\/(?:NoteHeader|ContentSection|PropertySection|MediaSection|MetadataSection|NoteLocationPreview|PointShare)|DeleteConfirmDialog|ExternalNavigationSheet|useTiptapEditor|featureResources)$|\.wasm\?url$/ }, args =>
        ({ path: args.path.split('/').pop(), namespace: 'control' }));
build.onLoad({ filter: /^PointShare$/, namespace: "control" }, () => ({ contents: "export const PointShare = () => null, CopySelection = () => null, copyPoints = async () => true;" }));
      build.onLoad({ filter: /.*/, namespace: 'control' }, ({ path }) => {
        if (path === 'MediaSection') return {
          resolveDir: process.cwd(),
          contents: 'export const MediaSection = props => require("react").createElement("MediaSection", props, props.moreActionsSlot);'
        };
        if (path === 'leaflet') return { contents: 'export default {};' };
        if (path === 'DeferredNoteEditor') return {
          resolveDir: process.cwd(),
          contents: 'export { NoteEditor as DeferredNoteEditor } from "./components/NoteEditor";'
        };
        if (path === 'useTiptapEditor') return { contents: 'export const useTiptapEditor = () => ({editor:null});' };
        if (path === 'featureResources') return {
          resolveDir: process.cwd(),
          contents: 'module.exports = { loadDrawingResource: async () => ({DrawingCanvas: props => require("react").createElement("DrawingCanvas", props)}) };'
        };
        if (path.endsWith('?url')) return { contents: 'export default "/test.wasm";' };
        return { contents: `export const ${path} = "${path}"; export const NOTE_LOCATION_NAVIGATION_ZOOM = 1;` };
      });
    }
  }]
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', result.outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url));
export const fixture = mod.exports;

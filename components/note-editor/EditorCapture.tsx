import { Suspense, lazy } from 'react';
import { blobToDataUrl } from '../../utils/persistence/imageAssetStore';
import { loadCameraResource, loadDrawingResource } from '../../utils/resources/featureResources';
import type { NoteEditorOptions } from '../NoteEditor';
import type { EditorSession } from './useEditorSession';
import type { EditorMedia } from './useEditorMedia';

const LazyDrawingCanvas = lazy(async () => {
  const module = await loadDrawingResource();
  return { default: module.DrawingCanvas };
});
const LazyCameraCaptureDialog = lazy(async () => {
  const module = await loadCameraResource();
  return { default: module.CameraCaptureDialog };
});

type Props = {
  options: NoteEditorOptions;
  session: EditorSession;
  mediaState: EditorMedia;
};

export function EditorCapture({ options, session, mediaState }: Props) {
  const { themeColor } = options;
  const { chromeAppearance, editorChromeStyle } = session;
  const { mediaOverlay, setMediaOverlay } = mediaState;
  const { appendSketch, appendDisplayImages } = mediaState.media;

  return (
    <>
      {mediaOverlay === 'sketch' ? (
        <div className="absolute inset-0 z-50" onPointerDown={(e) => e.stopPropagation()}>
          <Suspense fallback={null}>
          <LazyDrawingCanvas
            backgroundColor="#FFFFFF"
            themeColor={themeColor}
            chromeAppearance={chromeAppearance}
            chromeSurfaceStyle={editorChromeStyle}
            onSave={(data) => {
              if (data && data !== '') appendSketch(data);
              setMediaOverlay(null);
            }}
            onCancel={() => setMediaOverlay(null)}
          />
          </Suspense>
        </div>
      ) : null}

      {mediaOverlay === 'camera' ? (
        <Suspense fallback={null}>
        <LazyCameraCaptureDialog
          open
          variant="overlay"
          themeColor={themeColor}
          chromeAppearance={chromeAppearance}
          chromeSurfaceStyle={editorChromeStyle}
          onClose={() => setMediaOverlay(null)}
          onCapture={async (blob) => {
            const dataUrl = await blobToDataUrl(blob);
            appendDisplayImages([dataUrl]);
            setMediaOverlay(null);
          }}
        />
        </Suspense>
      ) : null}
    </>
  );
}

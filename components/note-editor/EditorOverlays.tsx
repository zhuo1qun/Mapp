import { DownloadDialog } from '../ui/DownloadDialog';
import { Suspense, lazy } from 'react';
import { parseNoteContent } from '../../utils';
import { DeleteConfirmDialog } from '../ui/DeleteConfirmDialog';
import { hasNavigableGpsCoords } from '../../utils/map/openExternalNavigation';
import { ExternalNavigationSheet } from '../map/overlays/ExternalNavigationSheet';
import { loadMediaDetailResource } from '../../utils/resources/featureResources';
import type { NoteEditorOptions } from '../NoteEditor';
import type { EditorSession } from './useEditorSession';
import type { EditorMedia } from './useEditorMedia';
import type { EditorActions } from './useEditorActions';

const LazyMediaDetailWindow = lazy(async () => {
  const module = await loadMediaDetailResource();
  return { default: module.MediaDetailWindow };
});

type Props = {
  options: NoteEditorOptions;
  session: EditorSession;
  mediaState: EditorMedia;
  actions: EditorActions;
};

export function EditorOverlays({ options, session, mediaState, actions }: Props) {
  const { initialNote, themeColor } = options;
  const { chromeAppearance, isCanvasWindow, deleteConfirmOpen, setDeleteConfirmOpen, editorChromeStyle,
    deleteConfirming, mapAction, setMapAction } = session;
  const { text } = session.noteState;
  const { download } = mediaState;
  const { displaySrcs } = mediaState.media;
  const { detailProps, detailIndex, mediaDetailOpen, openPreview, closePreview } = mediaState.preview;
  const { deleteTitleHint, executeDeleteNote } = actions;

  return (
    <>
      {download.request && <DownloadDialog request={download.request} finish={download.finish}
        themeColor={themeColor} surfaceStyle={editorChromeStyle} />}
      {mediaDetailOpen ? (
      <Suspense fallback={null}>
      <LazyMediaDetailWindow
        images={displaySrcs}
        previewIndex={detailIndex}
        open={mediaDetailOpen}
        onClose={closePreview}
        onChangeIndex={openPreview}
        themeColor={themeColor}
        {...detailProps}
        presentation={isCanvasWindow ? 'canvas-window' : 'modal'}
        panelChromeStyle={editorChromeStyle}
        chromeAppearance={chromeAppearance}
      />
      </Suspense>
      ) : null}

      <DeleteConfirmDialog
        open={deleteConfirmOpen}
        variant="note"
        titleHint={deleteTitleHint}
        confirming={deleteConfirming}
        onCancel={() => !deleteConfirming && setDeleteConfirmOpen(false)}
        onConfirm={executeDeleteNote}
        themeColor={themeColor}
        panelChromeStyle={editorChromeStyle}
      />
      {hasNavigableGpsCoords(initialNote?.coords) && initialNote?.coords ? (
        <ExternalNavigationSheet
          action={mapAction}
          themeColor={themeColor}
          lat={initialNote.coords.lat}
          lng={initialNote.coords.lng}
          label={parseNoteContent(text).title || undefined}
          onClose={() => setMapAction(null)}
          panelChromeStyle={editorChromeStyle}
          chromeAppearance={chromeAppearance}
        />
      ) : null}
    </>
  );
}

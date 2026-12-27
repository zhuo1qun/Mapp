import React, { useCallback } from 'react';
import { Note } from '../types';
import { THEME_COLOR } from '../constants';
import { type NoteDraftHost } from './hooks/useNoteDraft';
import { NoteHeader } from './note-editor/NoteHeader';
import { ContentSection } from './note-editor/ContentSection';
import { PropertySection } from './note-editor/PropertySection';
import { MediaSection } from './note-editor/MediaSection';
import { MetadataSection } from './note-editor/MetadataSection';
import { NOTE_LOCATION_NAVIGATION_ZOOM, NoteLocationPreview } from './note-editor/NoteLocationPreview';
import {
  DEFAULT_MAP_UI_CHROME_BLUR_PX,
  DEFAULT_MAP_UI_CHROME_OPACITY,
  type MapChromeAppearance
} from '../utils/map/mapChromeStyle';
import { hasNavigableGpsCoords } from '../utils/map/openExternalNavigation';
import { ChromePresence } from './ui/ChromeSheetPresence';
import { CHROME_DIALOG_SURFACE_SHELL_CLASS } from './ui/ChromeDialogSurface';
import { useEditorSession } from './note-editor/useEditorSession';
import { useEditorMedia } from './note-editor/useEditorMedia';
import { useEditorActions } from './note-editor/useEditorActions';
import { EditorEmojiButton } from './note-editor/EditorEmojiButton';
import { EditorMediaActions } from './note-editor/EditorMediaActions';
import { EditorCapture } from './note-editor/EditorCapture';
import { EditorOverlays } from './note-editor/EditorOverlays';

export interface NoteEditorProps extends NoteDraftHost {
  initialNote?: Partial<Note>;
  isOpen: boolean;
  /** 仅点击编辑器外部时触发；用于先询问是否保存。 */
  onRequestOutsideClose?: () => void;
  onRequestSave?: () => Promise<void>;
  saving?: boolean;
  saveError?: string | null;
  /** 调用方尚未把这条便签写入项目数据。 */
  isNewNote?: boolean;
  onSwitchToMapView?: (coords?: { lat: number; lng: number; zoom?: number }) => void;
  onSwitchToBoardView?: (coords?: { x: number; y: number }, mapInstance?: any) => void;
  themeColor?: string;
  /** 编辑器自行使用这组全局「界面外观」参数生成表面，不依赖调用方传入样式对象。 */
  mapUiChromeOpacity?: number;
  mapUiChromeBlurPx?: number;
  /** 深色玻璃面板；不传则跟随主题设置的暗色模式（卫星底图在 Mapping 页强制暗色）。 */
  chromeAppearance?: MapChromeAppearance;
  /** 视口坐标中的点位锚点；存在时编辑器像从该点位展开、收回。 */
  animationAnchor?: { x: number; y: number };
  /** 宽屏 Table 可把编辑器作为画布节点并列摆放，而不是覆盖整个工作区。 */
  presentation?: 'modal' | 'canvas-window';
  /** Table 中的位置预览与 Mapping 采用相同的底图类型。 */
  mapStyleId?: string;
  /** 宽屏 Table 用它同步媒体详情窗口与横向导航的位置。 */
  onCanvasMediaDetailOpenChange?: (open: boolean, shouldFocus?: boolean) => void;
  /** 为 false 时只渲染内容，由地图便签槽提供 ChromeWindow。 */
  shell?: boolean;
  /**
   * 打开编辑器时自动进入拍照取景（对标涂鸦 overlay）。
   * 用于「拍照新建点位」：先落临时图钉再开编辑器拍照挂媒体。
   */
  autoOpenCamera?: boolean;
  /** 从外部详情卡指定本次打开后自动展开的媒体。 */
  initialMediaPreviewRequest?: { key: number; index: number } | null;
  onInitialMediaPreviewConsumed?: () => void;
}

function resolveOptions({
  saving = false,
  isNewNote = false,
  themeColor = THEME_COLOR,
  mapUiChromeOpacity = DEFAULT_MAP_UI_CHROME_OPACITY,
  mapUiChromeBlurPx = DEFAULT_MAP_UI_CHROME_BLUR_PX,
  chromeAppearance: chromeAppearanceProp,
  presentation = 'modal',
  mapStyleId = 'carto-light-nolabels',
  shell = true,
  autoOpenCamera = false,
  ...rest
}: NoteEditorProps) {
  return {
    ...rest, saving, isNewNote, themeColor, mapUiChromeOpacity, mapUiChromeBlurPx, chromeAppearanceProp, presentation,
    mapStyleId, shell, autoOpenCamera
  };
}

export type NoteEditorOptions = ReturnType<typeof resolveOptions>;

export const NoteEditor: React.FC<NoteEditorProps> = (props) => {
  const options = resolveOptions(props);
  const session = useEditorSession(options);
  const mediaState = useEditorMedia(options, session);
  const actions = useEditorActions(options, session, mediaState);
  const { initialNote, isOpen, onRequestOutsideClose, saving, saveError, onDelete, onSwitchToMapView,
    onSwitchToBoardView, themeColor, mapStyleId, shell } = options;
  const { msg, chromeAppearance, isCanvasWindow, motionAnchor, editorChromeStyle, setMapAction, textareaRef,
    isCompactMode, setText, setIsFavorite, setStartYear, setEndYear, setTags, setIsAddingTag,
    setNewTagLabel, setNewTagColor, effectiveEmoji, editor } = session;
  const { text, isFavorite, startYear, endYear, tags, isPreviewMode, isAddingTag, editingTagId, newTagLabel,
    newTagColor } = session.noteState;
  const { mediaItems, displaySrcs, reorderMedia, isProcessingImages, isResolvingMedia, handlePaste,
    handleDropImages, materializeRemoteAt } = mediaState.media;
  const { openPreview, removePreviewItem } = mediaState.preview;
  const { mediaOverlay } = mediaState;
  const { dismissOverlays, dismissOverlaysExceptTime, registerTimeRangeDismiss, handleSaveTag, handleEditTag,
    handleCancelTagEdit, removeTag, displayTitle, handleSave, isDiscardableDraft, requestSave,
    openDeleteConfirm } = actions;

  const emojiTrailingSlot = !isCompactMode ? (
    <EditorEmojiButton session={session} openEmojiPicker={actions.openEmojiPicker} />
  ) : null;

  const mediaActionsSlot = !isCompactMode ? (
    <EditorMediaActions
      mediaOverlay={mediaOverlay}
      setMediaOverlay={mediaState.setMediaOverlay}
      handleImageUpload={mediaState.media.handleImageUpload}
      dismissOverlays={dismissOverlays}
    />
  ) : null;

  const propertySection = !isCompactMode ? (
    <PropertySection
      standalone={isCanvasWindow}
      startYear={startYear}
      endYear={endYear}
      onTimeChange={(next) => {
        setStartYear(next.startYear);
        setEndYear(next.endYear);
      }}
      themeColor={themeColor}
      panelChromeStyle={editorChromeStyle}
      chromeAppearance={chromeAppearance}
      active={isOpen}
      onProvideTimeDismiss={registerTimeRangeDismiss}
      tags={tags}
      editingTagId={editingTagId}
      isAddingTag={isAddingTag}
      newTagLabel={newTagLabel}
      newTagColor={newTagColor}
      setNewTagLabel={setNewTagLabel}
      setNewTagColor={setNewTagColor}
      onEditTag={handleEditTag}
      onRemoveTag={removeTag}
      onReorderTags={setTags}
      onSaveTag={handleSaveTag}
      onCancelTagEdit={handleCancelTagEdit}
      onStartAddTag={() => setIsAddingTag(true)}
      onDismissOverlays={dismissOverlays}
      onBeforeOpenTime={dismissOverlaysExceptTime}
      trailingSlot={emojiTrailingSlot}
    />
  ) : null;

  const mediaSection = !isCompactMode ? (
    <MediaSection
      standalone={isCanvasWindow}
      mediaItems={mediaItems}
      displaySrcs={displaySrcs}
      mediaLoading={isResolvingMedia}
      onReorder={reorderMedia}
      onPreview={(index) => {
        dismissOverlays();
        openPreview(index);
      }}
      onRemove={(index) => {
        dismissOverlays();
        removePreviewItem(index);
      }}
      onSaveRemoteCopy={materializeRemoteAt}
      onDismissOverlays={dismissOverlays}
      moreActionsSlot={mediaActionsSlot}
    />
  ) : null;

  const inlineLocationPreview = !isCanvasWindow && onSwitchToMapView ? (
    <NoteLocationPreview
      className="!h-full !w-full !aspect-auto"
      coords={initialNote?.coords}
      themeColor={themeColor}
      mapStyleId={mapStyleId}
      onOpenMap={
        hasNavigableGpsCoords(initialNote?.coords)
          ? () => {
              dismissOverlays();
              onSwitchToMapView({
                ...initialNote!.coords,
                zoom: NOTE_LOCATION_NAVIGATION_ZOOM
              });
            }
          : undefined
      }
    />
  ) : null;

  const renderLocationPreview = (phase: string, animateIndependently = true) => {
    if (!isCanvasWindow || isCompactMode) return null;

    return (
      <div
        data-table-canvas-window="editor-location"
        className={`note-editor-aux-panel ${animateIndependently ? `chrome-dialog-${phase}` : ''} map-chrome-content-${chromeAppearance} ${CHROME_DIALOG_SURFACE_SHELL_CLASS} flex aspect-square flex-col overflow-hidden`}
        style={editorChromeStyle}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 px-4 pt-2 pb-1">
          <span
            className="text-[11px] font-medium uppercase tracking-wide text-gray-400"
          >
            {msg("位置")}
          </span>
        </div>
        <div className="min-h-0 flex-1 px-3 pb-3">
          <NoteLocationPreview
            className="h-full !aspect-auto"
            coords={initialNote?.coords}
            themeColor={themeColor}
            mapStyleId={mapStyleId}
            onOpenMap={
              hasNavigableGpsCoords(initialNote?.coords)
                ? () => {
                    dismissOverlays();
                    onSwitchToMapView?.({
                      ...initialNote!.coords,
                      zoom: NOTE_LOCATION_NAVIGATION_ZOOM
                    });
                  }
                : undefined
            }
          />
        </div>
      </div>
    );
  };

  // Use the DOM property for React 18. The Table side panels edit the same
  // snapshot as the main form, so lock both until the write settles.
  const setSaveLock = useCallback((panel: HTMLDivElement | null) => {
    if (panel) panel.inert = saving;
  }, [saving]);
  const editorMain = (
    <>
      <EditorCapture options={options} session={session} mediaState={mediaState} />

      <div
        ref={setSaveLock} aria-busy={saving}
        className={`flex flex-col flex-1 h-full min-h-0 ${mediaOverlay ? 'invisible' : ''}`}
        style={{ zIndex: 10 }}
      >
        <NoteHeader
          themeColor={themeColor}
          title={displayTitle}
          isFavorite={isFavorite}
          onToggleFavorite={() => {
            dismissOverlays();
            setIsFavorite(!isFavorite);
          }}
          showUpgrade={false}
          onUpgrade={() => {}}
          showLocateBoard={
            !!(
              initialNote?.boardX !== undefined &&
              initialNote?.boardY !== undefined &&
              onSwitchToBoardView
            )
          }
          onLocateBoard={() => {
            dismissOverlays();
            const noteWidth = initialNote!.variant === 'image' ? initialNote!.imageWidth || 256 : 256;
            const noteHeight = initialNote!.variant === 'image' ? initialNote!.imageHeight || 256 : 256;
            const centerX = initialNote!.boardX! + noteWidth / 2;
            const centerY = initialNote!.boardY! + noteHeight / 2;
            onSwitchToBoardView?.({ x: centerX, y: centerY });
          }}
          shareNote={{ ...initialNote, text, emoji: effectiveEmoji, tags, startYear, endYear, images: displaySrcs }}
          showNavigateGo={hasNavigableGpsCoords(initialNote?.coords)}
          onNavigateGo={action => {
            if (!hasNavigableGpsCoords(initialNote?.coords)) return;
            setMapAction(action);
          }}
          onSave={requestSave}
          saving={saving}
          discardDraft={isDiscardableDraft}
          onDiscardDraft={requestSave}
        />

        {saveError && (
          <p role="alert" className="mx-4 shrink-0 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{saveError}</p>
        )}

        {isProcessingImages && (
          <div className="px-4 py-2 text-sm text-blue-700 bg-blue-50/90 border border-blue-200/80 rounded-xl flex items-center gap-2 mx-4">
            <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin shrink-0" />
            {msg("正在处理图片…")}
          </div>
        )}

        <ContentSection
          isPreviewMode={isPreviewMode}
          text={text}
          onTextChange={setText}
          onPaste={handlePaste}
          onDropImages={handleDropImages}
          isProcessingImages={isProcessingImages}
          textareaRef={textareaRef}
          editor={editor}
          themeColor={themeColor}
          cornerOverlay={inlineLocationPreview}
        />

        {!isCanvasWindow ? propertySection : null}

        {!isCanvasWindow ? mediaSection : null}

        <MetadataSection
          id={initialNote?.id}
          createdAt={initialNote?.createdAt}
          coords={initialNote?.coords}
          mediaCount={mediaItems.length}
          showDelete={!!(initialNote?.id && onDelete)}
          onDeleteNote={
            initialNote?.id && onDelete
              ? () => {
                  dismissOverlays();
                  openDeleteConfirm();
                }
              : undefined
          }
          onDismissOverlays={dismissOverlays}
        />
      </div>
    </>
  );

  const editorOverlays = (
    <>
      <EditorOverlays options={options} session={session} mediaState={mediaState} actions={actions} />
    </>
  );

  if (!shell) {
    return (
      <>
        <div className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col">{editorMain}</div>
        {editorOverlays}
      </>
    );
  }

  return (
    <ChromePresence open={isOpen} kind="dialog" exitDurationMs={280}>
      {(phase) => {
        const groupOwnsExitMotion = isCanvasWindow && phase === 'exiting';
        const panelPhaseClass = groupOwnsExitMotion ? '' : `chrome-dialog-${phase}`;
        return (
    <div
      data-workspace-modal
      className={isCanvasWindow
        ? `note-editor-canvas-window relative z-10 flex w-max shrink-0 items-start gap-3 touch-none cursor-auto ${groupOwnsExitMotion ? 'note-editor-canvas-window--exiting chrome-dialog-exiting pointer-events-none' : ''}`
        : `note-editor-overlay fixed inset-y-0 ui-workspace-overlay z-[1000] flex items-center justify-center p-4 ui-safe-dialog-padding touch-none cursor-auto ${phase === 'exiting' ? 'pointer-events-none' : ''}`}
      // Table 宽屏将这里当作一组并列画布窗口：只有实际面板拦截拖拽，
      // 列间和面板外的留白应继续落到画布，不能形成不可拖动的死区。
      onPointerDown={(e) => {
        if (!isCanvasWindow) e.stopPropagation();
      }}
      onPointerMove={(e) => {
        if (!isCanvasWindow) e.stopPropagation();
      }}
      onPointerUp={(e) => {
        if (!isCanvasWindow) e.stopPropagation();
      }}
      onWheel={(e) => e.stopPropagation()}
      onDragOver={(e) => e.stopPropagation()}
      onDragEnter={(e) => e.stopPropagation()}
      onDragLeave={(e) => e.stopPropagation()}
      onDrop={(e) => e.stopPropagation()}
    >
      {!isCanvasWindow ? (
        <div className="absolute inset-0" onClick={() => onRequestOutsideClose ? onRequestOutsideClose() : void handleSave()} style={{ zIndex: 1 }} />
      ) : null}

      <div className={`note-editor-shell note-editor-canvas-main relative z-10 flex flex-col items-end ${isCanvasWindow ? 'w-[min(38rem,calc(100vw-2rem))] shrink-0' : ''}`}>
        <div
          data-table-canvas-window={isCanvasWindow ? 'editor' : undefined}
          data-workspace-link-target={isCanvasWindow ? 'note-editor' : undefined}
          className={`note-editor-panel ${panelPhaseClass} ${
            motionAnchor ? `note-editor-panel--anchored ${groupOwnsExitMotion ? '' : `note-editor-panel--anchored-${phase}`}` : ''
          } map-chrome-content-${chromeAppearance} ${CHROME_DIALOG_SURFACE_SHELL_CLASS} ${
            isCanvasWindow
              ? 'w-full max-w-full max-h-[calc(100dvh-8rem)]'
              : 'w-[500px] max-w-[min(95%,calc(100%-2rem))] max-h-[90vh] max-h-[90dvh]'
          } flex flex-col relative transition-colors duration-300 min-h-[300px] ${mediaOverlay ? 'min-h-[500px]' : ''}`}
          style={{
            ...editorChromeStyle,
            overflow: 'hidden',
            ...(motionAnchor
              ? ({
                  '--note-editor-anchor-x': `${motionAnchor.x}px`,
                  '--note-editor-anchor-y': `${motionAnchor.y}px`
                } as React.CSSProperties)
              : {})
          }}
          onDragOver={(e) => e.stopPropagation()}
          onDragEnter={(e) => e.stopPropagation()}
          onDragLeave={(e) => e.stopPropagation()}
          onDrop={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {editorMain}
        </div>
      </div>

      {isCanvasWindow && !isCompactMode ? (
        <div ref={setSaveLock} aria-busy={saving} className="note-editor-canvas-side flex w-80 shrink-0 flex-col gap-3">
          <div
            data-table-canvas-window="editor-properties"
            className={`note-editor-aux-panel ${panelPhaseClass} map-chrome-content-${chromeAppearance} ${CHROME_DIALOG_SURFACE_SHELL_CLASS} overflow-hidden`}
            style={editorChromeStyle}
          >
            {propertySection}
          </div>
          {renderLocationPreview(phase, !groupOwnsExitMotion)}
          <div
            data-table-canvas-window="editor-media"
            data-workspace-link-target="editor-media"
            className={`note-editor-aux-panel ${panelPhaseClass} map-chrome-content-${chromeAppearance} ${CHROME_DIALOG_SURFACE_SHELL_CLASS} overflow-hidden`}
            style={editorChromeStyle}
          >
            {mediaSection}
          </div>
        </div>
      ) : null}

      {editorOverlays}
    </div>
        );
      }}
    </ChromePresence>
  );
};

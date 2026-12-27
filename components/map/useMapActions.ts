import { useCallback } from 'react';
import L from 'leaflet';
import { Note } from '../../types';
import { useMapNoteCreation } from '../hooks/useMapNoteCreation';
import { buildMapTabExportPayload } from '../../utils/map/mapTabExportPayload';
import { buildStandaloneMapTabHtml } from '../../utils/map/mapTabExportHtml';
import { downloadTextFile } from '../../utils/builtinExamples/projectFromExport';
import type { MapViewOptions } from '../MapView';
import type { MapWorkspace } from './useMapWorkspace';
import type { MapImport } from './useMapImport';
import type { MapScene } from './useMapScene';

export function useMapActions(
  options: MapViewOptions,
  session: MapWorkspace,
  imports: MapImport,
  layers: MapScene
) {
  const { project, onAddNote, onUpdateNote, themeColor, mapStyleId, borderGeoJSON, onMapClick, isUIVisible,
    directMapPlacement } = options;
  const { msg, notes, canModifyNote, denyEdit, setEditorMediaPreviewRequest,
    editorMediaPreviewRequestKeyRef, ignoreNextMapClickRef, mapInstance, mapInstanceRef, mapViewMountedRef,
    isMapToolbarEditMode } = session;
  const { showTextLabels, pinSize, imageSize, labelSize, clusterThreshold } = session.display;
  const { selectedNoteId, selectedNoteIds, preSelectedNotes, setHoveredNoteId, clearSelectionTimer,
    clearMapSelection } = session.selection;
  const { isEditorOpen, openStoredNote, acceptSavedNote, createMapNote } = session.noteSession;
  const { currentLocation, setLocationError, requestLocation } = session.location;
  const { pendingPlaceNote, setPendingPlaceNote } = session.borderSearchState;
  const { fileInputRef, pasteCode } = imports;
  const { handleCloseLocateAndCreateMenus, closeMapChrome } = layers.toolbar;
  const { handleMarkerClick } = layers;

  const {
    editorAutoOpenCamera, isCreatingAtLocation, handleCreateAtCurrentLocation, handleCreateFromClipboard, handleImportFromCamera
  } = useMapNoteCreation({
    pasteCode, currentLocation, requestLocation, setLocationError, mapInstanceRef,
    createMapNote, mapViewMountedRef, isEditorOpen, handleCloseLocateAndCreateMenus
  });

  const handleImportFromPhotos = useCallback(() => {
    fileInputRef.current?.click();
  }, [fileInputRef]);

  const handleSaveNote = async (noteData: Partial<Note>) => {
    if (noteData.id && notes.some(n => n.id === noteData.id)) {
      // 确保保留原始note的variant
      const existingNote = notes.find(n => n.id === noteData.id);
      const fullNote: Note = {
        ...existingNote!,
        ...noteData,
        variant: noteData.variant || existingNote!.variant,
        isFavorite: noteData.isFavorite ?? existingNote?.isFavorite ?? false
      } as Note;
      if (!canModifyNote(fullNote)) {
        denyEdit(fullNote);
        throw new Error(msg('没有修改这条便签的权限'));
      }
      await onUpdateNote(fullNote);
      acceptSavedNote(fullNote, false);
    } else {
      // Mapping 新建记录永远先进入 Board 待定箱。NoteEditor 会重新组装保存值，
      // 因此在最终落库边界再次固定这个跨视图状态，避免草稿字段被遗漏。
      const fullNote: Note = {
        ...noteData,
        variant: noteData.variant || 'standard',
        isFavorite: noteData.isFavorite ?? false,
        boardX: 0,
        boardY: 0,
        isInitialPosition: directMapPlacement ? false : true
      } as Note;
      await onAddNote(fullNote);
      acceptSavedNote(fullNote, true);
    }
  };

  // 侧栏「编辑」按钮或地图 label 双击：打开完整便签编辑器
  const handleEditNoteFromLabel = useCallback((noteId: string) => {
    if (!isUIVisible) return;
    const note = notes.find(n => n.id === noteId);
    if (!note) return;
    if (!canModifyNote(note)) {
      denyEdit(note);
      return;
    }

    openStoredNote(note);
    closeMapChrome();
  }, [canModifyNote, closeMapChrome, denyEdit, isUIVisible, notes, openStoredNote]);

  const handleOpenMediaFromPreview = useCallback((noteId: string, mediaIndex: number) => {
    editorMediaPreviewRequestKeyRef.current += 1;
    setEditorMediaPreviewRequest({
      key: editorMediaPreviewRequestKeyRef.current,
      index: mediaIndex
    });
    handleEditNoteFromLabel(noteId);
  }, [handleEditNoteFromLabel]);

  const handleMapMarkerClick = useCallback(
    (note: Note, event?: L.LeafletMouseEvent) => {
      const repeatedSingleSelection =
        !event?.originalEvent?.shiftKey &&
        !isMapToolbarEditMode &&
        isUIVisible &&
        selectedNoteId === note.id &&
        selectedNoteIds.size === 1 &&
        selectedNoteIds.has(note.id) &&
        preSelectedNotes == null;

      if (repeatedSingleSelection) {
        event?.originalEvent?.stopPropagation();
        event?.originalEvent?.stopImmediatePropagation();
        handleEditNoteFromLabel(note.id);
        return;
      }
      handleMarkerClick(note, event);
    },
    [
      handleEditNoteFromLabel,
      handleMarkerClick,
      isMapToolbarEditMode,
      isUIVisible,
      preSelectedNotes,
      selectedNoteId,
      selectedNoteIds
    ]
  );

  const handleMapShiftBoxSelectClaimed = useCallback(() => {
    ignoreNextMapClickRef.current = true;
  }, []);

  const handleMapClickInternal = useCallback((e: L.LeafletMouseEvent) => {
    // 若点击的是展开的 label（或 label 组），不要清空选择，让 TextLabelsLayer 的 onSelectNote 处理
    const target = e.originalEvent?.target as HTMLElement;
    if (
      // 详情卡现在与地图按钮共用 MapContainer 内的布局壳；卡片及其按钮点击不是地图空白点击。
      target?.closest?.('.mapping-preview-selectable') ||
      target?.closest?.('.pre-selected-labels-container') ||
      target?.closest?.('.pre-selected-label-item') ||
      // Clicking a pin should not clear selection (otherwise label may show but edit button won't).
      target?.closest?.('.custom-icon') ||
      (target?.closest?.('.leaflet-marker-icon') && !target?.closest?.('.user-location-marker')) ||
      target?.closest?.('.custom-pending-marker')
    ) {
      return;
    }
    if (ignoreNextMapClickRef.current) {
      ignoreNextMapClickRef.current = false;
      return;
    }
    // 与 Board 一致：按住 Shift 点空白地图不取消多选（仍处理 pending / onMapClick）
    if (isUIVisible && e.originalEvent?.shiftKey) {
      if (pendingPlaceNote) {
        setPendingPlaceNote(null);
      }
      if (onMapClick) {
        onMapClick();
      }
      return;
    }
    if (!isUIVisible) clearSelectionTimer();
    clearMapSelection();
    setHoveredNoteId(null);
    if (pendingPlaceNote) {
      setPendingPlaceNote(null);
    }
    if (onMapClick) {
      onMapClick();
    }
  }, [pendingPlaceNote, onMapClick, isUIVisible, clearSelectionTimer, clearMapSelection]);

  const exportStandaloneMapTab = useCallback(async () => {
    if (!mapInstance) return;
    try {
      const payload = await buildMapTabExportPayload(project, themeColor, mapStyleId, mapInstance, {
        pinSize,
        imageSize,
        labelSize,
        clusterThreshold,
        showTextLabels,
        borderGeoJSON: borderGeoJSON ?? null
      });
      const html = buildStandaloneMapTabHtml(payload);
      const safe = (project.name || 'map').replace(/[/\\?%*:|"<>]/g, '_');
      downloadTextFile(`${safe}-map-tab-demo.html`, html, 'text/html;charset=utf-8');
    } catch (e) {
      console.error(e);
      window.alert(msg('导出失败，请稍后再试'));
    }
  }, [
    mapInstance,
    project,
    themeColor,
    mapStyleId,
    pinSize,
    imageSize,
    labelSize,
    clusterThreshold,
    showTextLabels,
    borderGeoJSON,
    msg
  ]);

  return {
    editorAutoOpenCamera, isCreatingAtLocation, handleCreateAtCurrentLocation, handleCreateFromClipboard,
    handleImportFromCamera, handleImportFromPhotos, handleSaveNote, handleEditNoteFromLabel,
    handleOpenMediaFromPreview, handleMapMarkerClick, handleMapShiftBoxSelectClaimed,
    handleMapClickInternal, exportStandaloneMapTab
  };
}

export type MapActions = ReturnType<typeof useMapActions>;

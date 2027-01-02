import React, { useCallback, useMemo } from 'react';
import { Note, Frame } from '../../types';
import { useProjectLayers } from '../layer/useProjectLayers';
import {
  isNoteVisibleInUnifiedLayer,
  noteHasRenderableMapPosition,
  sortNotesByLayerStack
} from '../../utils/layer/unifiedNoteLayer';
import { useMapLayers } from '@/components/hooks/useMapLayers';
import { useMapStyling } from '@/components/hooks/useMapStyling';
import { useMapClustering } from '@/components/hooks/useMapClustering';
import { useMapMarkerDrag } from '@/components/hooks/useMapMarkerDrag';
import { useMapMarkerSelection } from '@/components/hooks/useMapMarkerSelection';
import { getAdaptiveMapTileKeepBuffer } from './MapTileInfrastructure';
import { useMapToolbar } from '../hooks/useMapToolbar';
import { useNotesWithResolvedMedia } from '../../utils/persistence/useNotesWithResolvedMedia';
import { noteIsMapMediaOnly } from '../../utils/persistence/mediaDisplay';
import { useStickyValue } from '../../utils/ui/useStickyValue';
import type { MapViewOptions } from '../MapView';
import type { MapWorkspace } from './useMapWorkspace';

export function useMapScene(
  options: MapViewOptions,
  session: MapWorkspace
) {
  const { project, onWorkspaceEditModeChange, onUpdateNote, onUpdateProject, mapStyleId, onMapStyleChange,
    setShowImportMenu, showBorderPanel, setShowBorderPanel, isUIVisible, previewPoint } = options;
  const { notes, canModifyNote, denyEdit, compactViewport, selection, isMarkerDraggingRef,
    ignoreNextMarkerClickRef, mapInstance } = session;
  const { showMapMedia, clusterThreshold } = session.display;
  const { selectedNoteId, selectForDrag, selectedNoteRaw, hoveredNoteRaw, hoveredNoteId } =
    session.selection;
  const { drag: transferDrag } = session.transfer;
  const { isEditorOpen, introNote, forceSingleNoteIds, createMapNote } = session.noteSession;

  // Map layers management hook
  const {
    frameLayerVisibility,
    setFrameLayerVisibility,
    showAllFrames,
    setShowAllFrames,
    getFilteredNotes
  } = useMapLayers({
    notes,
    projectFrames: project.frames
  });

  const mapNoteKind: 'preview' | 'editor' | null = isEditorOpen
    ? 'editor'
    : isUIVisible && session.selection.previewedId && selectedNoteRaw
      ? 'preview'
      : null;
  const toolbar = useMapToolbar({
    compactViewport, noteSlotOpen: mapNoteKind != null, previewOpen: mapNoteKind === 'preview', showBorderPanel, setShowBorderPanel, setShowImportMenu
  });
  const { closeMapChrome, closePanelsForPreview } = toolbar;

  const {
    standard: graphLayerStandard, layers: mergedMapProjectLayers,
    changeLayers: handleMapGraphLayersChange,
    changeStandard: handleMapLayerStandardChange
  } = useProjectLayers(notes, project, onUpdateProject);

  const mapCanvasNotes = useMemo(
    () =>
      getFilteredNotes.filter((n) =>
        isNoteVisibleInUnifiedLayer(n, mergedMapProjectLayers, graphLayerStandard)
      ),
    [getFilteredNotes, mergedMapProjectLayers, graphLayerStandard]
  );

  /** 图层过滤后仍仅渲染有坐标的点 */
  const mapRenderedNotesRaw = useMemo(
    () => mapCanvasNotes.filter((n) => noteHasRenderableMapPosition(n)),
    [mapCanvasNotes]
  );
  const mapRenderedNotes = useNotesWithResolvedMedia(mapRenderedNotesRaw);

  /**
   * 临时点与保存后的正式点都交给同一个 marker 图层，以稳定的 note id 交接。
   * 未保存时只是局部状态；保存后真实 note 替换同 id 的临时数据，不会卸载图钉。
   */
  const previewStarted = React.useRef<string | undefined>(undefined);
  React.useEffect(() => {
    if (!previewPoint) { previewStarted.current = undefined; return; }
    if (!mapInstance || previewStarted.current === previewPoint.id) return;
    const timer = window.setTimeout(() => {
      previewStarted.current = previewPoint.id;
      const {lat,lng} = previewPoint.coords;
      mapInstance.invalidateSize();
      mapInstance.setView([lat,lng],16,{animate:false});
      createMapNote(previewPoint.coords, previewPoint);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [mapInstance,previewPoint,createMapNote]);
  const mapMarkerNotes = useMemo(() => {
    const withIntro =
      !introNote?.id || !introNote.coords || mapRenderedNotes.some((note) => note.id === introNote.id)
        ? mapRenderedNotes
        : [...mapRenderedNotes, introNote as Note];
    return showMapMedia ? withIntro : withIntro.filter((note) => !noteIsMapMediaOnly(note));
  }, [introNote, mapRenderedNotes, showMapMedia]);

  /** 详情卡优先用已解析像素的 note，避免再次卡在「加载中」 */
  const selectedNote = useMemo(() => {
    if (!selectedNoteId) return null;
    return (
      mapRenderedNotes.find((n) => n.id === selectedNoteId) ??
      selectedNoteRaw ??
      null
    );
  }, [selectedNoteId, mapRenderedNotes, selectedNoteRaw]);
  const stickySelectedNote = useStickyValue(selectedNote);

  const hoveredNote = useMemo(() => {
    if (!hoveredNoteId) return null;
    return (
      mapRenderedNotes.find((n) => n.id === hoveredNoteId) ??
      hoveredNoteRaw ??
      null
    );
  }, [hoveredNoteId, mapRenderedNotes, hoveredNoteRaw]);

  const mapNoteStackRank = useMemo(() => {
    const sorted = sortNotesByLayerStack(mapMarkerNotes);
    const m = new Map<string, number>();
    sorted.forEach((n, i) => m.set(n.id, i));
    return m;
  }, [mapMarkerNotes]);

  const handleMapBatchNotes = useCallback(
    async (nextNotes: Note[]) => {
      if (!onUpdateProject) return;
      await onUpdateProject({ ...project, notes: nextNotes });
    },
    [onUpdateProject, project]
  );

  const handleMapUpdateFrame = useCallback(
    (frame: Frame) => {
      if (!onUpdateProject) return;
      void onUpdateProject({
        ...project,
        frames: (project.frames ?? []).map((f) => (f.id === frame.id ? frame : f))
      });
    },
    [onUpdateProject, project]
  );

  const { clusteredMarkers, sortNotes } = useMapClustering({
    mapInstance,
    getFilteredNotes: () => mapMarkerNotes,
    clusterThreshold,
    forceSingleNoteIds
  });
  const { handleMarkerClick, handleClusterClick } = useMapMarkerSelection({
    mapInstance,
    isUIVisible,
    selection,
    ignoreNextMarkerClickRef,
    isMarkerDraggingRef,
    closePanelsForPreview,
    sortNotes
  });
  const markerDrag = useMapMarkerDrag({
    canModifyNote,
    denyEdit,
    onUpdateNote,
    ...transferDrag,
    closeMapChrome,
    onWorkspaceEditModeChange,
    isMarkerDraggingRef,
    ignoreNextMarkerClickRef,
    selectForDrag
  });

  // Map styling management hook
  const { effectiveMapStyle, handleMapStyleChange, tileLayerConfig } = useMapStyling({
    mapStyleId,
    onMapStyleChange
  });

  const mapTileKeepBuffer = useMemo(() => getAdaptiveMapTileKeepBuffer(), []);

  return {
    frameLayerVisibility, setFrameLayerVisibility, showAllFrames, setShowAllFrames, mapNoteKind,
    graphLayerStandard, mergedMapProjectLayers, handleMapGraphLayersChange, handleMapLayerStandardChange,
    mapRenderedNotes, mapMarkerNotes, selectedNote, stickySelectedNote, hoveredNote, mapNoteStackRank,
    handleMapBatchNotes, handleMapUpdateFrame, clusteredMarkers, handleMarkerClick, handleClusterClick,
    effectiveMapStyle, handleMapStyleChange, tileLayerConfig, mapTileKeepBuffer, toolbar, markerDrag
  };
}

export type MapScene = ReturnType<typeof useMapScene>;

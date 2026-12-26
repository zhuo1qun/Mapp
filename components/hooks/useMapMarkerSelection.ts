import { mapMotionOptions } from '../../utils/map/mapMotion';
import { useCallback, useEffect, type MutableRefObject } from 'react';
import type { useMapNoteSelection } from './useMapNoteSelection';
import L, { type Map as LeafletMap } from 'leaflet';
import type { Note } from '../../types';
import { clusterFocusViewportPadding, resolveClusterFocusZoom } from '../../utils/map/clusterFocusZoom';

type Options = {
  mapInstance: LeafletMap | null;
  isUIVisible: boolean;
  selection: ReturnType<typeof useMapNoteSelection>;
  ignoreNextMarkerClickRef: MutableRefObject<boolean>;
  isMarkerDraggingRef: MutableRefObject<boolean>;
  closePanelsForPreview: () => void;
  sortNotes: (notes: Note[]) => Note[];
};

function stopMarkerEvent(event?: L.LeafletMouseEvent) {
  event?.originalEvent?.stopPropagation();
  event?.originalEvent?.stopImmediatePropagation();
}

/** Keeps marker click and cluster expansion rules out of the map rendering shell. */
export function useMapMarkerSelection({
  mapInstance,
  isUIVisible,
  selection: {
    selectedNoteId, selectedNoteIds, setSelectedNoteId, selectOnly, toggleSelection, clearSelection,
    preSelectedNotes, setPreSelectedNotes, selectionTimerRef, clearSelectionTimer
  },
  ignoreNextMarkerClickRef,
  isMarkerDraggingRef,
  closePanelsForPreview,
  sortNotes
}: Options) {
  useEffect(() => {
    if (!mapInstance) return;
    const clearTransientClusterList = () => setPreSelectedNotes(null);
    mapInstance.on('zoomstart', clearTransientClusterList);
    return () => {
      mapInstance.off('zoomstart', clearTransientClusterList);
    };
  }, [mapInstance, setPreSelectedNotes]);

  const handleMarkerClick = useCallback(
    (note: Note, event?: L.LeafletMouseEvent) => {
      if (ignoreNextMarkerClickRef.current || isMarkerDraggingRef.current) return;
      stopMarkerEvent(event);

      if (!isUIVisible) {
        clearSelectionTimer();
        setPreSelectedNotes(null);
        if (selectedNoteId === note.id) {
          setSelectedNoteId(null);
          return;
        }

        closePanelsForPreview();
        setSelectedNoteId(null);
        selectionTimerRef.current = setTimeout(() => {
          setSelectedNoteId(note.id);
          selectionTimerRef.current = null;
        }, 50);
        return;
      }

      const additive = !!event?.originalEvent?.shiftKey;
      if (
        !additive &&
        selectedNoteId === note.id &&
        selectedNoteIds.size === 1 &&
        selectedNoteIds.has(note.id) &&
        preSelectedNotes == null
      ) {
        return;
      }

      if (!additive) closePanelsForPreview();
      setPreSelectedNotes(null);
      if (additive) toggleSelection(note.id);
      else selectOnly(note.id);
    },
    [
      clearSelectionTimer,
      closePanelsForPreview,
      ignoreNextMarkerClickRef,
      isMarkerDraggingRef,
      isUIVisible,
      preSelectedNotes,
      selectedNoteId,
      selectedNoteIds,
      selectionTimerRef,
      setPreSelectedNotes,
      setSelectedNoteId,
      selectOnly,
      toggleSelection
    ]
  );

  const handleClusterClick = useCallback(
    (clusterNotes: Note[], event?: L.LeafletMouseEvent) => {
      stopMarkerEvent(event);
      if (mapInstance) {
        const currentZoom = mapInstance.getZoom();
        const maxZoom = mapInstance.getMaxZoom();
        if (currentZoom < maxZoom - 0.01) {
          clearSelectionTimer();
          setPreSelectedNotes(null);
          const bounds = L.latLngBounds(
            clusterNotes.map((note) => [note.coords.lat, note.coords.lng] as L.LatLngTuple)
          );
          const padding = clusterFocusViewportPadding(mapInstance.getSize());
          const boundsZoom = bounds.isValid()
            ? mapInstance.getBoundsZoom(bounds, false, L.point(padding.x, padding.y))
            : currentZoom + 2;
          const targetZoom = resolveClusterFocusZoom({ currentZoom, maxZoom, boundsZoom });
          const center = bounds.isValid()
            ? bounds.getCenter()
            : L.latLng(clusterNotes[0]!.coords.lat, clusterNotes[0]!.coords.lng);
          mapInstance.flyTo(center, targetZoom, mapMotionOptions(0.45));
          return;
        }
      }

      // 已到最大缩放仍重叠：只展示成员列表，不把聚合本身变成选中对象。
      const sortedClusterNotes = sortNotes(clusterNotes);
      if (!isUIVisible) clearSelectionTimer();
      clearSelection();
      setPreSelectedNotes(sortedClusterNotes);
    },
    [
      clearSelectionTimer,
      isUIVisible,
      mapInstance,
      setPreSelectedNotes,
      clearSelection,
      sortNotes
    ]
  );

  return { handleMarkerClick, handleClusterClick };
}

import { useCallback, useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import L, { type Map as LeafletMap } from 'leaflet';
import type { Note } from '../../types';
import { clusterFocusViewportPadding, resolveClusterFocusZoom } from '../../utils/map/clusterFocusZoom';

type Options = {
  mapInstance: LeafletMap | null;
  isUIVisible: boolean;
  selectedNoteId: string | null;
  selectedNoteIds: Set<string>;
  preSelectedNotes: Note[] | null;
  ignoreNextMarkerClickRef: MutableRefObject<boolean>;
  isMarkerDraggingRef: MutableRefObject<boolean>;
  selectionTimerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
  closePanelsForPreview: () => void;
  sortNotes: (notes: Note[]) => Note[];
  setSelectedNoteId: Dispatch<SetStateAction<string | null>>;
  setSelectedNoteIds: Dispatch<SetStateAction<Set<string>>>;
  setPreSelectedNotes: Dispatch<SetStateAction<Note[] | null>>;
};

function stopMarkerEvent(event?: L.LeafletMouseEvent) {
  event?.originalEvent?.stopPropagation();
  event?.originalEvent?.stopImmediatePropagation();
}

/** Keeps marker click and cluster expansion rules out of the map rendering shell. */
export function useMapMarkerSelection({
  mapInstance,
  isUIVisible,
  selectedNoteId,
  selectedNoteIds,
  preSelectedNotes,
  ignoreNextMarkerClickRef,
  isMarkerDraggingRef,
  selectionTimerRef,
  closePanelsForPreview,
  sortNotes,
  setSelectedNoteId,
  setSelectedNoteIds,
  setPreSelectedNotes
}: Options) {
  useEffect(() => {
    if (!mapInstance) return;
    const clearTransientClusterList = () => setPreSelectedNotes(null);
    mapInstance.on('zoomstart', clearTransientClusterList);
    return () => {
      mapInstance.off('zoomstart', clearTransientClusterList);
    };
  }, [mapInstance, setPreSelectedNotes]);

  const clearSelectionTimer = useCallback(() => {
    if (!selectionTimerRef.current) return;
    clearTimeout(selectionTimerRef.current);
    selectionTimerRef.current = null;
  }, [selectionTimerRef]);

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
      const nextSelectedIds = new Set(selectedNoteIds);
      if (additive) {
        if (nextSelectedIds.has(note.id)) nextSelectedIds.delete(note.id);
        else nextSelectedIds.add(note.id);
      } else {
        nextSelectedIds.clear();
        nextSelectedIds.add(note.id);
      }
      setSelectedNoteIds(nextSelectedIds);
      setSelectedNoteId(
        nextSelectedIds.size === 0
          ? null
          : nextSelectedIds.has(note.id)
            ? note.id
            : Array.from(nextSelectedIds)[0]
      );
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
      setSelectedNoteIds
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
          mapInstance.flyTo(center, targetZoom, { duration: 0.45 });
          return;
        }
      }

      // 已到最大缩放仍重叠：只展示成员列表，不把聚合本身变成选中对象。
      const sortedClusterNotes = sortNotes(clusterNotes);
      if (!isUIVisible) clearSelectionTimer();
      setSelectedNoteId(null);
      setSelectedNoteIds(new Set());
      setPreSelectedNotes(sortedClusterNotes);
    },
    [
      clearSelectionTimer,
      isUIVisible,
      mapInstance,
      setPreSelectedNotes,
      setSelectedNoteId,
      setSelectedNoteIds,
      sortNotes
    ]
  );

  return { handleMarkerClick, handleClusterClick };
}

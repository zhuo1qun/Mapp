import { useMessages } from '../../utils/i18n';
import { mapMotionOptions } from '../../utils/map/mapMotion';
import { useCallback, useEffect, useState, type RefObject } from 'react';
import type { Map as LeafletMap } from 'leaflet';
import type { Coordinates } from '../../types';
import { isEditablePasteTarget } from '../../utils/clipboard/parseClipboard';
import { isPointCode } from '../../utils/clipboard/pointCode';
import { locationNoteText, parseClipboardLocation } from '../../utils/map/clipboardLocation';
import type { useMapNoteSession } from './useMapNoteSession';

type Options = Pick<ReturnType<typeof useMapNoteSession>, 'createMapNote' | 'isEditorOpen'> & {
  mapViewMountedRef: RefObject<boolean>;
  pasteCode?: (text: string) => boolean;
  currentLocation: Coordinates | null;
  requestLocation: (options: { requestOrientation: boolean }) => Promise<Coordinates | null>;
  setLocationError: (message: string | null) => void;
  mapInstanceRef: RefObject<LeafletMap | null>;
  handleCloseLocateAndCreateMenus: () => void;
};

const formats = ['text/plain', 'text/uri-list', 'text/html'];

async function readLocation(clipboard: Clipboard) {
  if (clipboard.read) {
    try {
      const items = await clipboard.read();
      for (const type of formats) {
        for (const item of items) {
          if (!item.types.includes(type)) continue;
          const text = await item.getType(type).then(blob => blob.text()).catch(() => '');
          if (isPointCode(text) || parseClipboardLocation(text)) return text;
        }
      }
      if (!clipboard.readText) return '';
    } catch (error) {
      if (!clipboard.readText) throw error;
    }
  }
  return clipboard.readText();
}

export function useMapNoteCreation({
  pasteCode, currentLocation, requestLocation, setLocationError, mapInstanceRef,
  createMapNote, mapViewMountedRef, isEditorOpen, handleCloseLocateAndCreateMenus
}: Options) {
  const msg = useMessages();
  const [editorAutoOpenCamera, setEditorAutoOpenCamera] = useState(false);
  const [isCreatingAtLocation, setIsCreatingAtLocation] = useState(false);

  useEffect(() => {
    if (!isEditorOpen) setEditorAutoOpenCamera(false);
  }, [isEditorOpen]);

  /**
   * 地图新建统一入口：有实时定位则直接用（与长按同路径）；否则再在手势内请求 GPS。
   * 拍照仅多一步 autoOpenCamera。
   */
  const createNoteAtCurrentLocation = useCallback(
    async (opts?: { autoOpenCamera?: boolean }) => {
      try {
        // 已有 watch / 定位结果时直接建点，避免再冷启动 getCurrentPosition
        //（Safari 上常在「定位成功」后仍报 POSITION_UNAVAILABLE）。
        const locPromise = currentLocation
          ? Promise.resolve(currentLocation)
          : requestLocation({ requestOrientation: false });
        setIsCreatingAtLocation(true);
        setLocationError(null);
        const loc = await locPromise;
        if (!loc || !mapViewMountedRef.current) return;
        const map = mapInstanceRef.current;
        if (map) {
          map.flyTo([loc.lat, loc.lng], 16, mapMotionOptions(1.5));
        }
        setEditorAutoOpenCamera(!!opts?.autoOpenCamera);
        createMapNote({ lat: loc.lat, lng: loc.lng });
      } catch (error) {
        console.error('Create note at current location failed:', error);
        setEditorAutoOpenCamera(false);
      } finally {
        setIsCreatingAtLocation(false);
      }
    },
    [
      currentLocation,
      requestLocation,
      setLocationError,
      mapInstanceRef,
      mapViewMountedRef,
      createMapNote
    ]
  );

  const handleCreateAtCurrentLocation = useCallback(() => {
    void createNoteAtCurrentLocation();
  }, [createNoteAtCurrentLocation]);

  const createNoteFromClipboardText = useCallback(
    (text: string) => {
      if (pasteCode?.(text)) return true;
      const parsed = parseClipboardLocation(text);
      if (!parsed) return false;
      mapInstanceRef.current?.flyTo(
        [parsed.coords.lat, parsed.coords.lng],
        16,
        mapMotionOptions(1.5)
      );
      const importedText = locationNoteText(parsed);
      setEditorAutoOpenCamera(false);
      createMapNote(parsed.coords, importedText ? { text: importedText } : undefined);
      return true;
    },
    [createMapNote, mapInstanceRef, pasteCode]
  );

  const handleCreateFromClipboard = useCallback(async () => {
    let text = "";
    try {
      if (navigator.clipboard?.read || navigator.clipboard?.readText) {
        text = await readLocation(navigator.clipboard);
      }
    } catch {
      // WebKit may allow a user paste even when programmatic reading fails.
    }
    if (!mapViewMountedRef.current) return;
    if (text && createNoteFromClipboardText(text)) return;
    const manual = window.prompt(msg("未读到完整位置。请在这里粘贴地图链接、经纬度或点位代码，然后点确定。"));
    if (manual?.trim() && !createNoteFromClipboardText(manual)) {
      window.alert(msg("没有识别到明确位置。请检查链接是否包含经纬度。"));
    }
  }, [createNoteFromClipboardText, mapViewMountedRef, msg]);

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      if (isEditorOpen || event.defaultPrevented || isEditablePasteTarget(event.target)) return;
      const data = event.clipboardData;
      if (!data || !formats.some(type => createNoteFromClipboardText(data.getData(type)))) return;
      event.preventDefault();
      handleCloseLocateAndCreateMenus();
    };
    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, [createNoteFromClipboardText, handleCloseLocateAndCreateMenus, isEditorOpen]);

  /** 与当前位置新建同一套流程，编辑器内自动打开 +拍照 overlay */
  const handleImportFromCamera = useCallback(() => {
    void createNoteAtCurrentLocation({ autoOpenCamera: true });
  }, [createNoteAtCurrentLocation]);

  return { editorAutoOpenCamera, isCreatingAtLocation, handleCreateAtCurrentLocation, handleCreateFromClipboard, handleImportFromCamera };
}

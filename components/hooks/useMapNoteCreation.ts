import { useCallback, useEffect, useState, type RefObject } from 'react';
import type { Map as LeafletMap } from 'leaflet';
import type { Coordinates } from '../../types';
import { parseClipboardLocation } from '../../utils/map/clipboardLocation';
import type { useMapNoteSession } from './useMapNoteSession';

type Options = Pick<ReturnType<typeof useMapNoteSession>, 'createMapNote' | 'isEditorOpen'> & {
  mapViewMountedRef: RefObject<boolean>;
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
          if (parseClipboardLocation(text)) return text;
        }
      }
      return '';
    } catch (error) {
      if (!clipboard.readText) throw error;
    }
  }
  return clipboard.readText();
}

export function useMapNoteCreation({
  currentLocation, requestLocation, setLocationError, mapInstanceRef,
  createMapNote, mapViewMountedRef, isEditorOpen, handleCloseLocateAndCreateMenus
}: Options) {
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
          map.flyTo([loc.lat, loc.lng], 16, { duration: 1.5 });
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
      const parsed = parseClipboardLocation(text);
      if (!parsed) return false;
      mapInstanceRef.current?.flyTo(
        [parsed.coords.lat, parsed.coords.lng],
        16,
        { duration: 1.5 }
      );
      const importedText = [
        parsed.title ? `# ${parsed.title}` : '',
        parsed.body || ''
      ].filter(Boolean).join('\n\n');
      setEditorAutoOpenCamera(false);
      createMapNote(parsed.coords, importedText ? { text: importedText } : undefined);
      return true;
    },
    [createMapNote, mapInstanceRef]
  );

  const handleCreateFromClipboard = useCallback(async () => {
    if (!navigator.clipboard?.readText && !navigator.clipboard?.read) {
      window.alert('当前浏览器不能直接读取剪贴板，请复制位置信息后在地图上按 Cmd/Ctrl + V。');
      return;
    }
    try {
      const text = await readLocation(navigator.clipboard);
      if (!mapViewMountedRef.current) return;
      if (!createNoteFromClipboardText(text)) {
        window.alert('没有识别到明确位置。可粘贴经纬度、geo: 链接，或 Google、Apple、高德、百度、OpenStreetMap 的完整点位链接。');
      }
    } catch (error) {
      if (!mapViewMountedRef.current) return;
      console.warn('Read location from clipboard failed:', error);
      window.alert('无法读取剪贴板，请允许剪贴板权限，或在地图上按 Cmd/Ctrl + V。');
    }
  }, [createNoteFromClipboardText, mapViewMountedRef]);

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      const target = event.target;
      if (
        isEditorOpen ||
        (target instanceof Element &&
          !!target.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]'))
      ) return;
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

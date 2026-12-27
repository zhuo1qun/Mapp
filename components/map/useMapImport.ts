import type { DragEvent } from 'react';
import { desktopMarkdown } from '../../utils/map/desktopMarkdown';
import { mapMotionOptions } from '../../utils/map/mapMotion';
import { usePointClipboard } from '../hooks/usePointClipboard';
import { useEffect, useState, useRef } from 'react';
import { useImageImport } from '@/components/hooks/useImageImport';
import { useDataImport } from '@/components/hooks/useDataImport';
import { useFileDrop } from '@/components/hooks/useFileDrop';
import { useCsvImport } from '@/components/hooks/useCsvImport';
import type { MapViewOptions } from '../MapView';
import type { MapWorkspace } from './useMapWorkspace';

export function useMapImport(
  options: MapViewOptions,
  session: MapWorkspace
) {
  const { project, onAddNote, onWorkspaceEditModeChange, onUpdateProject, allowPhotoImport } = options;
  const { msg, t, notes, mapInstance, mapInstanceRef } = session;
  const { selectedNoteIds } = session.selection;
  const { isEditorOpen, queuePersistedNoteEditor } = session.noteSession;

  const [photoImportNotice, setPhotoImportNotice] = useState<string | null>(null);
  const photoImportNoticeTimerRef = useRef<number | null>(null);
  const {
    fileInputRef,
    dataImportInputRef,
    handleImageImport,
  } = useImageImport({
    project,
    notes,
    onUpdateProject,
    onNotesCreated: (newNotes, _target, { duplicateCount, unplacedCount }) => {
      // 无 EXIF 坐标的照片需要立即有可见的归宿和下一步操作；切入编辑态后待定位箱会展开，
      // 也会启用「从待定位箱拖到地图」的专用落点。
      if (unplacedCount > 0) {
        onWorkspaceEditModeChange(true);
      }
      if (newNotes.length === 1 && unplacedCount === 0 && duplicateCount === 0) {
        queuePersistedNoteEditor(newNotes[0]);
        return;
      }
      if (newNotes.length > 0 || duplicateCount > 0) {
        if (photoImportNoticeTimerRef.current != null) {
          window.clearTimeout(photoImportNoticeTimerRef.current);
        }
        const positionedCount = newNotes.length - unplacedCount;
        const importNotice =
          newNotes.length === 0
            ? t('已有重复图片，未重复导入。', 'Skipped duplicate images.')
            : unplacedCount === newNotes.length
              ? t(`已放入待定位箱 ${unplacedCount} 项，可在地图编辑模式中定位。`, `Added ${unplacedCount} to the inbox. Place them in map edit mode.`)
              : unplacedCount > 0
                ? t(`已创建 ${positionedCount} 个照片点位，${unplacedCount} 项已放入待定位箱。`, `Photo points: ${positionedCount}. In the inbox: ${unplacedCount}.`)
                : t(`已创建 ${newNotes.length} 个照片点位，可点击地图上的点位补充文字。`, `Created ${newNotes.length} photo points. Select a pin to add text.`);
        setPhotoImportNotice(
          duplicateCount > 0 && newNotes.length > 0
            ? importNotice + t(` 另有 ${duplicateCount} 项已有重复图片。`, ` Skipped ${duplicateCount} duplicates.`)
            : importNotice
        );
        photoImportNoticeTimerRef.current = window.setTimeout(() => {
          setPhotoImportNotice(null);
          photoImportNoticeTimerRef.current = null;
        }, 4200);
      }
    },
    mapInstance
  });

  useEffect(() => () => {
    if (photoImportNoticeTimerRef.current != null) {
      window.clearTimeout(photoImportNoticeTimerRef.current);
    }
  }, []);

  const pasteCode = usePointClipboard(project, onUpdateProject, isEditorOpen, selectedNoteIds, { after: added => {
    const points = added.filter(n => n.coords.lat || n.coords.lng).map(n => [n.coords.lat, n.coords.lng] as [number, number]);
    if (points.length) mapInstanceRef.current?.fitBounds(points, { maxZoom: 16, padding: [48, 48], ...mapMotionOptions() });
    else alert(msg("已添加至项目，可在待定位箱或表格中查看。"));
  }});
  const { handleDataImport } = useDataImport({ project, onUpdateProject });
  const { handleCsvImport } = useCsvImport({ project, onUpdateProject });
  const { isDragging, dismissDrag, rootProps } = useFileDrop({
    isEditorOpen,
    enabled: allowPhotoImport,
    handleImageImport: files => handleImageImport(files, { target: { kind: 'map-exif' } }),
    handleDataImport,
    handleCsvImport
  });

  async function onDrop(event: DragEvent<HTMLDivElement>) {
    const files = Array.from(event.dataTransfer.files);
    if (!files.length || !files.every(file => /\.md$/i.test(file.name))) return rootProps.onDrop(event);
    event.preventDefault();
    event.stopPropagation();
    dismissDrag();
    if (isEditorOpen || !mapInstance) return;

    const position = mapInstance.mouseEventToLatLng(event.nativeEvent);
    try {
      for (const file of files) {
        const note = desktopMarkdown(await file.text(), file.name, position);
        await onAddNote(note);
        mapInstance.panTo(note.coords, mapMotionOptions());
      }
    } catch (error) {
      console.error(error);
      window.alert(msg('Markdown 便签导入失败，请检查项目是否可写'));
    }
  }

  return {
    photoImportNotice,
    fileInputRef, dataImportInputRef, handleImageImport, pasteCode, handleDataImport, handleCsvImport,
    isDragging, dismissDrag,
    rootProps: {
      ...rootProps,
      onDrop,
      onDragOverCapture(event: DragEvent<HTMLDivElement>) {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault();
      }
    }
  };
}

export type MapImport = ReturnType<typeof useMapImport>;

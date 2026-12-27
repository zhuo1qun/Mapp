import { pickJsonFile } from '../../utils/ui/fileDrag';
import { useFileDropZone } from './useFileDropZone';
import { extractDroppedImageFiles } from '../../utils/media/dataTransferImages';

interface UseFileDropProps {
  enabled?: boolean;
  isEditorOpen: boolean;
  handleImageImport: (files: FileList | File[] | null) => void;
  handleDataImport: (file: File) => void;
  handleCsvImport: (file: File) => void;
  /** 为 true 时仅处理 JSON/CSV（不触发图片导入） */
  dataOnly?: boolean;
}

export function useFileDrop({
  enabled = true,
  isEditorOpen,
  handleImageImport,
  handleDataImport,
  handleCsvImport,
  dataOnly = false
}: UseFileDropProps) {
  return useFileDropZone(async transfer => {
    if (isEditorOpen) return;
    const files = Array.from(transfer.files || []);
    if (!dataOnly) {
      const images = await extractDroppedImageFiles(transfer);
      if (images.length) {
        handleImageImport(images);
        return;
      }
    }
    const json = pickJsonFile(files);
    if (json) {
      handleDataImport(json);
      return;
    }
    const csv = files.find(file => file.type === 'text/csv' || file.name.toLowerCase().endsWith('.csv'));
    if (csv) handleCsvImport(csv);
  }, enabled);
}

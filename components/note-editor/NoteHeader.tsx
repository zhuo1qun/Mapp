import { useMessages } from '../../utils/i18n';
import { PointShare, type PointMapAction } from './PointShare';
import type { SharePoint } from '../../utils/clipboard/pointCode';
import React from 'react';
import { Star, ArrowUp, Check, X, LayoutGrid } from 'lucide-react';
import { NoteIconButton } from './NoteIconButton';
import { NoteEditorAddPillLabel } from './addPillStyles';

interface NoteHeaderProps {
  themeColor: string;
  /** 从 Markdown 派生的标题，固定放在原模式切换控件的位置。 */
  title?: string;
  isFavorite: boolean;
  onToggleFavorite: () => void;

  showUpgrade: boolean;
  onUpgrade?: () => void;

  showLocateBoard: boolean;
  onLocateBoard?: () => void;

  /** 有 GPS 时：在外部地图 App / 网页地图中查看点位 */
  shareNote?: SharePoint;
  showNavigateGo?: boolean;
  onNavigateGo?: (action: PointMapAction) => void;

  onSave: () => void;
  saving?: boolean;
  /** 当前内容为空即显示取消；已落盘的空便签也走删除路径。 */
  discardDraft?: boolean;
  onDiscardDraft?: () => void;

}

export const NoteHeader: React.FC<NoteHeaderProps> = ({
  themeColor,
  title,
  isFavorite,
  onToggleFavorite,
  showUpgrade,
  onUpgrade,
  showLocateBoard,
  onLocateBoard,
  shareNote,
  showNavigateGo = false,
  onNavigateGo,
  onSave,
  saving,
  discardDraft = false,
  onDiscardDraft,
}) => {
  const msg = useMessages();
  return (
    <div
      data-workspace-link-anchor="note-editor-title"
      className="note-window-title-divider flex items-center gap-2 p-4 pb-2 flex-shrink-0 relative"
    >
      <div className="flex-1 min-w-0 min-h-9 flex items-center" onClick={(e) => e.stopPropagation()}>
        {title ? (
          <div className="min-w-0 truncate text-sm font-medium text-gray-400" title={title}>
            {title}
          </div>
        ) : null}
      </div>

      <div className="flex items-center gap-1.5 shrink-0 relative z-10">
        <button
          type="button"
          onClick={onToggleFavorite}
          aria-label={isFavorite ? msg("取消收藏") : msg("收藏")}
          className={`group gap-0 rounded-full p-2 min-h-9 min-w-9 box-border inline-flex items-center justify-center transition-colors active:scale-95 ${
            isFavorite
              ? 'bg-black/[0.06] hover:bg-black/[0.1]'
              : 'text-gray-700 hover:text-gray-900 hover:bg-black/5'
          }`}
          style={isFavorite ? { color: themeColor } : undefined}
        >
          <NoteEditorAddPillLabel>{isFavorite ? msg("取消收藏") : msg("收藏")}</NoteEditorAddPillLabel>
          <Star size={22} strokeWidth={2} fill={isFavorite ? 'currentColor' : 'none'} />
        </button>

        {showUpgrade && onUpgrade && (
          <NoteIconButton onClick={onUpgrade} variant="success" label={msg("升级")} title={msg("升级为标准便签")}>
            <ArrowUp size={22} strokeWidth={2} />
          </NoteIconButton>
        )}

        {showLocateBoard && onLocateBoard && (
          <NoteIconButton onClick={onLocateBoard} variant="neutral" label={msg("打开看板")} title={msg("打开看板")}>
            <LayoutGrid size={22} strokeWidth={2} className="text-gray-700 hover:text-gray-900" />
          </NoteIconButton>
        )}

        {shareNote && <PointShare note={shareNote} navigate={showNavigateGo ? onNavigateGo : undefined} />}
        <NoteIconButton
          disabled={saving}
          aria-busy={saving}
          onClick={discardDraft ? (onDiscardDraft ?? onSave) : onSave}
          variant={discardDraft ? 'danger' : 'neutral'}
          label={discardDraft ? msg("取消") : msg("保存")}
          title={discardDraft ? msg("取消并删除便签") : msg("保存")}
        >
          {discardDraft ? <X size={22} strokeWidth={2.25} /> : <Check size={22} strokeWidth={2.5} />}
        </NoteIconButton>
      </div>
    </div>
  );
};

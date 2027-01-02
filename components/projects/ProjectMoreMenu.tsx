import { useMessages } from '../../utils/i18n';
import type React from 'react';
import { Copy, Download, Edit2, RefreshCw, Trash2, Upload } from 'lucide-react';
import type { ProjectSummary } from '../../utils/persistence/storage';
import { ChromeMenuItem } from '../ui/ChromeMenuItem';
import { ChromeMenuShell } from '../ui/ChromeMenuShell';

type Props = {
  project: ProjectSummary;
  onRename: (projectId: string) => void;
  onDuplicate: (project: ProjectSummary) => void;
  onImportPoints: (project: ProjectSummary) => void;
  onExportFullProject: (project: ProjectSummary) => void;
  onUpdateBuiltinExample?: (project: ProjectSummary) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
  surfaceStyle: React.CSSProperties;
  fixedPlacementStyle: React.CSSProperties;
  motionClassName?: string;
  hoverBackground: string;
  canDelete?: boolean;
  canUpdateBuiltinExample?: boolean;
};

/** Project row actions; positioning is intentionally owned by the list host. */
export function ProjectMoreMenu({
  project,
  onRename,
  onDuplicate,
  onImportPoints,
  onExportFullProject,
  onUpdateBuiltinExample,
  onDelete,
  onClose,
  surfaceStyle,
  fixedPlacementStyle,
  motionClassName = 'animate-in fade-in zoom-in-95 origin-top-right',
  hoverBackground,
  canDelete = true,
  canUpdateBuiltinExample = false
}: Props) {
  const msg = useMessages();
  return (
    <ChromeMenuShell
      data-pm-more-menu
      className={`overflow-y-auto overscroll-contain theme-surface-scrollbar ${motionClassName}`}
      style={{ ...surfaceStyle, ...fixedPlacementStyle }}
      onClick={(event) => event.stopPropagation()}
      role="menu"
      aria-label={project.name+' · '+msg('项目操作')}
    >
      <ChromeMenuItem icon={<Edit2 size={16} />} hoverBackground={hoverBackground} onClick={() => { onRename(project.id); onClose(); }}>
        {msg("重命名")}
      </ChromeMenuItem>
      <ChromeMenuItem icon={<Copy size={16} />} hoverBackground={hoverBackground} onClick={() => { onDuplicate(project); onClose(); }}>
        {msg("另存为项目")}
      </ChromeMenuItem>
      {canUpdateBuiltinExample && onUpdateBuiltinExample ? (
        <ChromeMenuItem icon={<RefreshCw size={16} />} hoverBackground={hoverBackground} onClick={() => { onUpdateBuiltinExample(project); onClose(); }}>
          {msg("更新示例")}
        </ChromeMenuItem>
      ) : null}
      <ChromeMenuItem icon={<Upload size={16} />} hoverBackground={hoverBackground} onClick={() => { onImportPoints(project); onClose(); }}>
        {msg("导入点位（JSON / CSV）")}
      </ChromeMenuItem>
      <ChromeMenuItem icon={<Download size={16} />} hoverBackground={hoverBackground} onClick={() => { onExportFullProject(project); onClose(); }}>
        {msg("导出完整项目（JSON）")}
      </ChromeMenuItem>
      {canDelete ? (
        <ChromeMenuItem
          icon={<Trash2 size={16} />}
          destructive
          onClick={(event) => {
            event.stopPropagation();
            onDelete(project.id);
            onClose();
          }}
        >
          {msg("删除项目")}
        </ChromeMenuItem>
      ) : null}
    </ChromeMenuShell>
  );
}

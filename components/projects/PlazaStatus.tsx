import { MapPin } from 'lucide-react';
import { useMemo } from 'react';
import type { Project } from '../../types';
import { useMessages } from '../../utils/i18n';
import { visibleLayerPoints } from '../../utils/layer/unifiedNoteLayer';
import { useProjectLayers } from '../layer/useProjectLayers';

export function PlazaStatus({ project }: { project: Project }) {
  const msg = useMessages();
  const { notes } = project;
  const { layers, standard } = useProjectLayers(notes, project);
  const visible = useMemo(() => visibleLayerPoints(notes, layers, standard).length, [notes, layers, standard]);

  return (
    <div className="min-w-0 px-2 text-sm">
      <strong className="block max-w-[44vw] truncate">{project.name}</strong>
      <div className="flex items-center gap-1 whitespace-nowrap text-xs tabular-nums opacity-80">
        <MapPin size={12} aria-hidden />
        <span className="sr-only">{msg('可见点位')}</span>
        {visible} / {notes.length}
      </div>
    </div>
  );
}

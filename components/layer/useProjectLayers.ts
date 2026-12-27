import { useCallback, useMemo } from 'react';
import type { GraphLayerState, Note, Project } from '../../types';
import { mergeNoteLayerState, type NoteLayerGroupStandard } from '../../utils/layer/noteLayerState';
import { emojiLayerStateFromLegacyTagState } from '../../utils/layer/unifiedNoteLayer';

export function useProjectLayers(
  notes: Note[], project: Project | undefined, onUpdateProject?: (project: Project) => void
) {
  const update = useCallback((patch: Partial<Project>) => {
    if (project) void onUpdateProject?.({ ...project, ...patch });
  }, [onUpdateProject, project]);
  const standard = useMemo(
    () => (project?.graphLayerStandard ?? 'tag') as NoteLayerGroupStandard,
    [project?.graphLayerStandard]
  );
  const mergedTagLayers = useMemo(
    () => mergeNoteLayerState(notes, project?.graphLayers ?? null, 'tag'),
    [notes, project?.graphLayers]
  );
  const mergedFrameLayers = useMemo(
    () => mergeNoteLayerState(notes, project?.graphFrameLayers ?? null, 'frame'),
    [notes, project?.graphFrameLayers]
  );
  const mergedEmojiLayers = useMemo(
    () => mergeNoteLayerState(notes, project?.graphEmojiLayers ?? emojiLayerStateFromLegacyTagState(project?.graphLayers), 'emoji'),
    [notes, project?.graphEmojiLayers, project?.graphLayers]
  );
  const layers =
    standard === 'frame'
      ? mergedFrameLayers
      : standard === 'emoji'
        ? mergedEmojiLayers
        : mergedTagLayers;

  const changeLayers = useCallback((next: GraphLayerState) => {
    if (standard === 'frame') update({ graphFrameLayers: next });
    else if (standard === 'emoji') update({ graphEmojiLayers: next });
    else update({ graphLayers: next });
  }, [standard, update]);
  const changeStandard = useCallback((next: NoteLayerGroupStandard) => {
    update({ graphLayerStandard: next });
  }, [update]);
  return { standard, layers, changeLayers, changeStandard };
}

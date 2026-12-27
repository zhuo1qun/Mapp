import { startProjectStorage } from '../../utils/persistence/storageMaintenance';
import { useState, useEffect, useCallback } from 'react';
import { Note, Project } from '../../types';
import {
  buildProjectSummary,
  loadProjectSummaries,
  saveUserProject,
  deleteProject as deleteProjectStorage,
  loadProject,
  cleanBrokenReferences,
  purgeLegacyGraphProjects,
  ProjectSummary
} from '../../utils/persistence/storage';
import { syncNoteImageRefs } from '../../utils/persistence/imageAssetStore';
import { buildCopyProjectName } from '../../utils/projectCopyName';

interface UseProjectStateReturn {
  // Project state
  projectSummaries: ProjectSummary[];
  activeProject: Project | null;
  currentProjectId: string | null;
  isLoading: boolean;
  isLoadingProject: boolean;
  loadingProgress: number;
  isDeletingProject: boolean;

  // Actions
  loadProjects: () => Promise<boolean>;
  createProject: (name: string) => Promise<string>;
  selectProject: (projectId: string, signal?: AbortSignal) => Promise<Project | null>;

  updateProject: (project: Project) => Promise<void>;
  renameProject: (id: string, name: string) => Promise<void>;
  deleteProject: (projectId: string) => Promise<void>;
  duplicateProject: (project: Project) => Promise<void>;
  addNoteToProject: (projectId: string, note: Note) => Promise<void>;
  updateNoteInProject: (projectId: string, noteId: string, updates: Partial<Note>) => Promise<void>;
  deleteNoteFromProject: (projectId: string, noteId: string) => Promise<void>;
  setCurrentProjectId: (id: string | null) => void;
  setActiveProject: (project: Project | null) => void;
}

export const useProjectState = (): UseProjectStateReturn => {
  const [projectSummaries, setProjectSummaries] = useState<ProjectSummary[]>([]);
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingProject, setIsLoadingProject] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [isDeletingProject, setIsDeletingProject] = useState(false);
  // Load complete project data with progress
  const loadCompleteProject = useCallback(async (projectId: string): Promise<Project | null> => {
    setLoadingProgress(0);

    try {
      // Step 1: Load project without images
      setLoadingProgress(10);
      const project = await loadProject(projectId, false);
      if (!project) return null;

      // Step 2: 校验引用完整性（不再把像素 hydrate 进 project.notes）
      if (project.notes.length > 0) {
        const totalNotes = project.notes.length;
        let loadedNotes = 0;

        const batchSize = 5;
        for (let i = 0; i < totalNotes; i += batchSize) {
          const batch = project.notes.slice(i, i + batchSize);
          const syncedBatch = batch.map((note) => syncNoteImageRefs(note));
          for (let j = 0; j < batch.length; j++) {
            project.notes[i + j] = syncedBatch[j];
          }
          loadedNotes += batch.length;
          const progress = 10 + (loadedNotes / totalNotes) * 90;
          setLoadingProgress(Math.min(100, Math.round(progress)));
        }
      } else {
        setLoadingProgress(100);
      }

      setLoadingProgress(95);
      project.notes = await cleanBrokenReferences(project.notes);
      setLoadingProgress(100);

      return project;
    } catch (error) {
      console.error('Failed to load complete project:', error);
      return null;
    }
  }, []);

  // Load projects on mount
  const loadProjects = useCallback(async () => {
    try {
      setIsLoading(true);
      // 用户已确认：Mapping 直接移除旧 Graph 项目，不保留迁移入口。
      await purgeLegacyGraphProjects();
      const summaries = await loadProjectSummaries();
      setProjectSummaries(summaries);
      return true;
    } catch (error) {
      console.error('Failed to load projects:', error);
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Create new project
  const createProject = useCallback(async (name: string) => {
    const newProject: Project = {
      id: `project_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      name,
      type: 'map',
      projectKind: 'mapping',
      createdAt: Date.now(),
      notes: [],
      frames: [],
      version: Date.now(),
      storageVersion: 3
    };

    const summary = buildProjectSummary(await saveUserProject(newProject));
    setProjectSummaries(prev => [...prev, summary]);
    return newProject.id;
  }, []);

  const selectProject = useCallback(
    async (projectId: string, signal?: AbortSignal): Promise<Project | null> => {
      setCurrentProjectId(projectId);
      setIsLoadingProject(true);
      setLoadingProgress(0);
      try {
        const project = await loadCompleteProject(projectId);
        if (!project || signal?.aborted) return null;
        setActiveProject(project);
        return project;
      } catch {
        return null;
      } finally {
        setIsLoadingProject(false);
        setLoadingProgress(0);
      }
    },
    [loadCompleteProject]
  );

  // Update project
  const updateProject = useCallback(async (updatedProject: Project) => {
    // saveProject converts inline camera/photo data into IndexedDB media asset
    // ids. Keep that returned form in React state too; otherwise the UI holds
    // a pre-migration note while storage holds a different one.
    const persistedProject = await saveUserProject(updatedProject);
    setActiveProject(current => current?.id === persistedProject.id ? persistedProject : current);
    const summary = buildProjectSummary(persistedProject);
    setProjectSummaries(prev => prev.map(item => item.id === summary.id ? summary : item));
  }, []);

  const renameProject = useCallback(async (id: string, name: string) => {
    const project = activeProject?.id === id ? activeProject : await loadProject(id, false);
    if (!project || project.id !== id) throw Error('Project not found');
    await updateProject({ ...project, name });
  }, [activeProject, updateProject]);

  // Delete project
  const deleteProject = useCallback(async (projectId: string) => {
    setIsDeletingProject(true);
    try {
      await deleteProjectStorage(projectId);
      setProjectSummaries(prev => prev.filter(p => p.id !== projectId));
      if (currentProjectId === projectId) {
        setCurrentProjectId(null);
        setActiveProject(null);
      }
    } catch (error) {
      console.error('Failed to delete project:', error);
    } finally {
      setIsDeletingProject(false);
    }
  }, [currentProjectId]);

  // Duplicate project
  const duplicateProject = useCallback(async (project: Project) => {
    // Generate new IDs for all entities
    const newProjectId = `project_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    const duplicatedProject: Project = {
      id: newProjectId,
      name: buildCopyProjectName(project.name, projectSummaries.map((item) => item.name)),
      type: 'map',
      projectKind: project.projectKind,
      createdAt: Date.now(),
      notes: project.notes.map(note => ({
        ...note,
        id: `note_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        createdAt: Date.now()
      })),
      frames: project.frames?.map(frame => ({
        ...frame,
        id: `frame_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
      })),
      backgroundOpacity: project.backgroundOpacity,
      ...(project.mapStyleId ? { mapStyleId: project.mapStyleId } : {}),
      themeColor: project.themeColor,
      graphLayers: project.graphLayers,
      graphLayerStandard: project.graphLayerStandard,
      graphClusterBasis: project.graphClusterBasis,
      graphFrameLayers: project.graphFrameLayers,
      graphEmojiLayers: project.graphEmojiLayers,
      graphNodeSize: project.graphNodeSize,
      graphLabelFontPx: project.graphLabelFontPx,
      graphDefaultLayoutMode: project.graphDefaultLayoutMode
    };

    const summary = buildProjectSummary(await saveUserProject(duplicatedProject));
    setProjectSummaries(prev => [...prev, summary]);
  }, [projectSummaries]);

  // Add note to project
  const addNoteToProject = useCallback(async (projectId: string, note: Note) => {
    if (!activeProject || activeProject.id !== projectId) return;

    const updatedProject = {
      ...activeProject,
      notes: [...activeProject.notes, note]
    };

    await updateProject(updatedProject);
  }, [activeProject, updateProject]);

  // Update note in project
  const updateNoteInProject = useCallback(async (projectId: string, noteId: string, updates: Partial<Note>) => {
    if (!activeProject || activeProject.id !== projectId) return;

    const updatedProject = {
      ...activeProject,
      notes: activeProject.notes.map(note =>
        note.id === noteId ? { ...note, ...updates } : note
      )
    };

    await updateProject(updatedProject);
  }, [activeProject, updateProject]);

  // Delete note from project
  const deleteNoteFromProject = useCallback(async (projectId: string, noteId: string) => {
    if (!activeProject || activeProject.id !== projectId) return;

    const updatedProject = {
      ...activeProject,
      notes: activeProject.notes.filter((note) => note.id !== noteId)
    };

    await updateProject(updatedProject);
  }, [activeProject, updateProject]);

  // Load projects on mount
  useEffect(() => startProjectStorage(loadProjects), [loadProjects]);

  return {
    projectSummaries,
    activeProject,
    currentProjectId,
    isLoading,
    isLoadingProject,
    loadingProgress,
    isDeletingProject,
    loadProjects,
    createProject,
    selectProject,
    updateProject,
    renameProject,
    deleteProject,
    duplicateProject,
    addNoteToProject,
    updateNoteInProject,
    deleteNoteFromProject,
    setCurrentProjectId,
    setActiveProject
  };
};

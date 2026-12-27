import type { Project } from '../../types';
import { restoreFullProjectMedia } from '../export/fullProjectBundle';
import { formatImportErrorMessage, formatJsonParseFailure, validateFullProjectImportPayload } from './importErrorFormat';
import { createImportedProjectShell, mergeImportedProject, regenerateImportedProjectContent } from './fullProjectImport';

/** Validate before restoring media. The caller owns the single project write. */
export async function prepareProjectImport(file: File, target?: Project | null) {
  const text = await file.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    return { kind: 'error', message: formatImportErrorMessage(formatJsonParseFailure(text, error), file.name) } as const;
  }
  const invalid = validateFullProjectImportPayload(data);
  if (invalid) return { kind: 'error', message: formatImportErrorMessage(invalid, file.name) } as const;
  if ((data as { project: { projectKind?: string } }).project.projectKind === 'graph') {
    return { kind: 'error', message: 'Graph 项目已迁出 Mapping，请在 Mapp Graph 中导入该文件。' } as const;
  }
  const project = createImportedProjectShell(await restoreFullProjectMedia(data));
  if (target) return { kind: 'merge', ...mergeImportedProject(target, project) } as const;
  const { notes, frames } = regenerateImportedProjectContent(project);
  return { kind: 'create', project: { ...project, notes, frames } } as const;
}

import type { Project } from '../types';

/** A local copy owns its note and frame identities, but retains immutable media references. */
export function copyProject(source: Project, name: string): Project {
  const copy = structuredClone(source);
  delete copy.builtinExampleId;
  delete copy.updatedAt;
  delete copy.version;
  copy.revision = 1;
  copy.id = 'project_' + crypto.randomUUID();
  copy.name = name.trim();
  copy.createdAt = Date.now();

  const frames = new Map<string, string>();
  for (const frame of copy.frames ?? []) {
    const id = 'frame_' + crypto.randomUUID();
    frames.set(frame.id, id);
    frame.id = id;
    frame.revision = 1;
  }
  const remap = (key: string) => frames.get(key) ?? key;
  for (const note of copy.notes) {
    note.id = 'note_' + crypto.randomUUID();
    note.revision = 1;
    if (note.groupId) note.groupId = remap(note.groupId);
    if (note.groupIds) note.groupIds = note.groupIds.map(remap);
  }
  const layers = copy.graphFrameLayers;
  if (layers) {
    layers.order = layers.order.map(remap);
    layers.hidden = layers.hidden.map(remap);
    if (layers.weights) {
      layers.weights = Object.fromEntries(Object.entries(layers.weights).map(([id, value]) => [remap(id), value]));
    }
  }
  return copy;
}

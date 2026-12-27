import assert from 'node:assert/strict';
import type { Frame, Note, Project } from '../types';
import {
  areProjectNotesDuplicates,
  createImportedProjectShell,
  mergeImportedProject,
  regenerateImportedProjectContent
} from '../utils/import/fullProjectImport';
import './fullProjectBundle.test';

const note = (id: string, overrides: Partial<Note> = {}): Note => ({
  id,
  createdAt: 1,
  coords: { lat: 28.2, lng: 112.9 },
  emoji: '',
  text: id,
  fontSize: 3,
  images: [],
  tags: [],
  boardX: 0,
  boardY: 0,
  variant: 'standard',
  ...overrides
});

const frame = (id: string): Frame => ({
  id,
  title: id,
  x: 0,
  y: 0,
  width: 200,
  height: 120,
  color: '#fff'
});

const project = (overrides: Partial<Project> = {}): Project => ({
  id: 'source-project',
  name: 'Source',
  type: 'map',
  createdAt: 1,
  notes: [],
  frames: [],
  ...overrides
});

assert.equal(createImportedProjectShell(project({mapStyleId:'satellite'})).mapStyleId, 'satellite');
assert.equal(createImportedProjectShell(project()).mapStyleId, undefined);

const createSequentialIds = (...ids: string[]) => () => {
  const id = ids.shift();
  assert.ok(id, 'the test must supply enough generated IDs');
  return id;
};

const imported = {
  ...project({
  notes: [
    note('first', { groupId: 'frame-a', groupIds: ['frame-a'] }),
    note('image', { variant: 'image', groupIds: ['frame-a', 'legacy-frame'] }),
    note('legacy', { variant: 'compact' as never })
  ],
  frames: [frame('frame-a')]
  }),
  connections: [{ id: 'legacy-edge', fromNoteId: 'first', toNoteId: 'image' }]
} as Project & { connections: unknown[] };

const shell = createImportedProjectShell(imported, {
  createId: createSequentialIds('new-project'),
  now: () => 123
});
assert.equal(shell.id, 'new-project');
assert.equal(shell.name, 'Source (Imported)');
assert.equal(shell.createdAt, 123);
assert.equal('connections' in shell, false);

const regenerated = regenerateImportedProjectContent(shell, {
  createId: createSequentialIds('new-first', 'new-image', 'new-legacy', 'new-frame')
});
assert.deepEqual(regenerated.notes.map((item) => item.id), ['new-first', 'new-image', 'new-legacy']);
assert.deepEqual(regenerated.notes.map((item) => item.variant), ['standard', 'image', 'standard']);
assert.deepEqual(regenerated.notes[0].groupIds, ['new-frame']);
assert.deepEqual(regenerated.notes[1].groupIds, ['new-frame', 'legacy-frame']);

const existingDuplicate = note('existing', { text: 'first', groupId: undefined });
assert.equal(areProjectNotesDuplicates(imported.notes[0], existingDuplicate), true);
const merged = mergeImportedProject(project({ notes: [existingDuplicate] }), shell, {
  createId: createSequentialIds('merged-first', 'merged-image', 'merged-legacy', 'merged-frame')
});
assert.equal(merged.duplicateCount, 1);
assert.deepEqual(merged.project.notes.map((item) => item.id), ['existing', 'merged-image', 'merged-legacy']);
assert.equal('connections' in merged.project, false);

console.log('PASS: Full project import preserves ID remapping, duplicate filtering, and ignores legacy connections');

async function checkImportRouting() {
  const { prepareProjectImport } = await import('../utils/import/prepareProjectImport');
  const asFile = (data: unknown) => new File([JSON.stringify(data)], 'project.json');
  const empty = await prepareProjectImport(asFile({ project: project({ notes: [], frames: [] }) }));
  assert.equal(empty.kind, 'create');
  assert.equal(empty.project.notes.length, 0);
  const target = project({ id: 'target', notes: [note('same')] });
  const result = await prepareProjectImport(asFile({ project: target }), target);
  assert.equal(result.kind, 'merge');
  assert.equal(result.project.id, target.id);
  assert.equal(result.duplicateCount, 1);
  for (const file of [new File(['{'], 'broken.json'), asFile({}), asFile({ project: { ...target, projectKind: 'graph' } })]) {
    assert.equal((await prepareProjectImport(file)).kind, 'error');
  }
}
void checkImportRouting().catch(error => { console.error(error); process.exitCode = 1; });

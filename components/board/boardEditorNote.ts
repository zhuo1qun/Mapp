import type { Note } from '../../types';

/** Prefer hydrated pixels when opening, but keep project asset references. */
export function boardEditorInitialNote(editing: Note | null, stored?: Note): Partial<Note> {
  if (!editing) return {};
  if (!stored) return editing;
  const hydrated = editing.images?.some(src => typeof src === 'string' && src.startsWith('data:image/'));
  return {
    ...stored,
    ...editing,
    images: hydrated ? editing.images : stored.images,
    imageRefs: editing.imageRefs ?? stored.imageRefs,
    sketch: editing.sketch && String(editing.sketch).startsWith('data:image/') ? editing.sketch : stored.sketch
  };
}

/** An empty array or explicit undefined sketch clears media. Omitted fields keep it. */
function boardEditorUpdate(stored: Note, patch: Partial<Note>): Note {
  return {
    ...stored,
    ...patch,
    variant: patch.variant || stored.variant,
    images: patch.images !== undefined ? patch.images : (stored.images || []),
    imageRefs: patch.imageRefs !== undefined ? patch.imageRefs : stored.imageRefs,
    sketch: 'sketch' in patch ? patch.sketch : stored.sketch
  };
}

/** Creation inherits the temporary card's board position, GPS and media. */
function boardEditorCreate(editing: Note | null, patch: Partial<Note>): Note {
  return {
    ...editing,
    ...patch,
    variant: patch.variant || editing?.variant || 'standard',
    images: patch.images !== undefined ? patch.images : (editing?.images || []),
    sketch: 'sketch' in patch ? patch.sketch : editing?.sketch
  } as Note;
}

type WriteNote = (note: Note) => void | Promise<void>;

export function saveBoardDraft(
  patch: Partial<Note>,
  editing: Note | null,
  notes: Note[],
  update: WriteNote,
  add?: WriteNote
) {
  const stored = patch.id ? notes.find(note => note.id === patch.id) : undefined;
  if (stored) return update(boardEditorUpdate(stored, patch));
  if (!add || !patch.id) throw new Error('无法创建便签');
  // The temporary card already played its intro. closeEditor releases it after
  // the write resolves. Calling addBoardNoteWithEnter would replay the intro.
  return add(boardEditorCreate(editing, patch));
}

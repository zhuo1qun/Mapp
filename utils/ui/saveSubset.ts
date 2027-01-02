import type { Note } from '../../types';

export type SubsetRequest = { notes: Note[] };

export function requestSaveSubset(notes: Note[]) {
  window.dispatchEvent(new CustomEvent<SubsetRequest>('mapp:save-subset', { detail: { notes } }));
}

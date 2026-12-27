import type { Note, Project } from '../../types';

export type RoomPoint = {
  id: string;
  mine?: boolean;
  revision: number;
  createdAt: number;
  body: Pick<Note, 'coords' | 'tags' | 'emoji' | 'text'> & { photos?: string[] };
};

export type RoomSnapshot = {
  id: string;
  owner: boolean;
  inviteCode?: string | null;
  version: number;
  name: string;
  online: number;
  capacity: number;
  points: RoomPoint[];
};

// Only hydrated snapshots may be passed to the editor or exported.
export type Room = Omit<RoomSnapshot, 'points'> & {
  points: (RoomPoint & { images: string[] })[];
};

export function mergeRoom(current: Room | null, next: Room) {
  if (!current || current.id !== next.id || current.version > next.version) return current;
  if (current.version === next.version && current.online === next.online &&
      current.inviteCode === next.inviteCode && current.owner === next.owner) return current;
  return next;
}

export function projectOf(room: Room): Project {
  return {
    id: room.id, name: room.name, type: 'map', projectKind: 'mapping', createdAt: 0,
    notes: room.points.map(({ id, revision, createdAt, images, body }) => ({
      id, revision, createdAt, text: body.text, emoji: body.emoji, tags: body.tags, coords: body.coords,
      fontSize: 2, images: [...images], imageRefs: images.map(assetId => ({ assetId })),
      media: images.map((assetId, index) => ({
        id: 'mid-' + id + '-' + index + '-' + assetId, kind: 'image' as const, assetId
      })),
      boardX: 0, boardY: 0, isInitialPosition: true, variant: 'standard'
    }))
  };
}

export function roomPermissions(room: Room | null) {
  const owners = new Map(room?.points.map(p => [p.id, p.mine]));
  return {
    // A newly placed draft has not yet received a server id.
    editable: (note: Note) => !owners.has(note.id) || owners.get(note.id) === true,
    pinOwned: (note: Note) => owners.get(note.id) !== false,
    known: (note: Note) => owners.get(note.id) != null
  };
}

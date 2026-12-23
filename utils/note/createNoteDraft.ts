import type { Coordinates, Note } from '../../types';
import { generateId } from '../../utils';

function emptyNote(coords: Coordinates) {
  return {
    id: generateId(), createdAt: Date.now(), coords, fontSize: 3,
    emoji: '', text: '', images: [], tags: [], variant: 'standard' as const
  };
}

/** 地图新建默认进入 Board 待定箱，0,0 只是兼容旧格式的占位值。 */
export function createMapNoteDraft(coords: Coordinates, overrides?: Partial<Note>): Note {
  return {
    ...emptyNote(coords), isFavorite: false, color: '#FFFFFF',
    boardX: 0, boardY: 0, isInitialPosition: true, unplacedOrder: Date.now(),
    ...overrides
  };
}

/** Board 的 256px 默认卡片以指针为中心，保持浮点坐标，不吸附网格。 */
export function createBoardNoteDraft(x: number, y: number): Note {
  return {
    ...emptyNote({ lat: 0, lng: 0 }), color: '#FFFDF5',
    boardX: x - 128, boardY: y - 128
  };
}

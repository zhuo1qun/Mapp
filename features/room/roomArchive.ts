import { copyProject } from '../../utils/projectCopy';
import type { Project } from '../../types';
import { loadImage, loadProject } from '../../utils/persistence/storage';
import { projectOf, type Room } from './roomProject';
import type { RoomApi } from './roomApi';

type Save = (project: Project) => Promise<void>;

export async function saveRoomCopy(room: Room, save: Save, name: string, pointId?: string) {
  const source = projectOf(room);
  const notes = pointId === undefined ? source.notes : source.notes.filter(n => n.id === pointId);
  if (pointId !== undefined && !notes.length) throw Error('点位已移除');
  const copy = copyProject({ ...source, notes }, name);
  // Hydrated room images already use persistent local asset IDs. Never save a remote path.
  const assets = new Set(copy.notes.flatMap(note => note.images));
  for (const key of assets) {
    if (!key.startsWith('img-') || !await loadImage(key)) throw Error('本地图片校验失败');
  }
  await save(copy);
  const saved = await loadProject(copy.id, false);
  if (!saved || saved.notes.length !== copy.notes.length ||
      saved.notes.some((note, i) => note.id !== copy.notes[i].id)) {
    throw Error('本地保存校验失败，房间仍保留');
  }
  for (const [i, note] of saved.notes.entries()) {
    const expected = copy.notes[i].images;
    if (note.images.length !== expected.length) throw Error('图片数量不符');
    if (note.images.some((key, j) => key !== expected[j])) throw Error('图片未成功保存');
  }
  for (const key of assets) if (!await loadImage(key)) throw Error('图片未成功保存');
  return saved;
}

export function roomCopyName(name: string) {
  return name + ' · ' + new Date().toLocaleString('sv-SE', { hour12: false });
}

export async function archiveRoom(api: RoomApi, id: string, save: Save, close: boolean, name?: string) {
  const snapshot = close ? await api.archive(id) : await api.read(id);
  const copy = await saveRoomCopy(snapshot, save, name?.trim() || roomCopyName(snapshot.name));
  // A failed version check leaves the room open and the verified copy intact.
  if (close) {
    try {
      await api.close(id, snapshot.version);
    } catch (error) {
      return { copy, closeError: String(error instanceof Error ? error.message : error) };
    }
  }
  return { copy, closeError: null };
}

import { loadImage, saveImage } from '../../utils/persistence/storage';
import type { Note } from '../../types';
import { roomClient } from './roomClient';
import type { Room, RoomSnapshot } from './roomProject';

const bucket = () => roomClient().storage.from('room-media');

async function download(path: string) {
  const { data, error } = await bucket().download(path);
  if (error) throw error;
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(data);
  });
  const id = await saveImage(url);
  if (!await loadImage(id)) throw Error('房间图片缓存失败，请重试');
  return id;
}

// Clearing the session cache must never remove an IndexedDB asset used by a local copy.
export function createRoomMedia(fetchPhoto = download) {
  const downloads = new Map<string, Promise<string>>();
  function resolve(path: string) {
    const cached = downloads.get(path);
    if (cached) return cached;
    const job = fetchPhoto(path);
    if (downloads.size >= 50) downloads.delete(downloads.keys().next().value!);
    downloads.set(path, job);
    job.catch(() => { if (downloads.get(path) === job) downloads.delete(path); });
    return job;
  }
  return {
    clear: () => downloads.clear(),
    async hydrate(snapshot: RoomSnapshot): Promise<Room> {
      const points: Room['points'] = [];
      for (const point of snapshot.points) {
        const images = await Promise.all((point.body.photos ?? []).map(resolve));
        points.push({ ...point, images });
      }
      return { ...snapshot, points };
    }
  };
}

async function publishPhoto(room: string, ref: string) {
  const src = ref.startsWith('img-') ? await loadImage(ref) : ref;
  if (!src?.startsWith('data:image/')) throw Error('无法读取本地图片');
  const img = new Image();
  img.src = src;
  await img.decode();
  const canvas = document.createElement('canvas');
  for (const size of [1920, 1440, 960, 640]) {
    const scale = Math.min(1, size / Math.max(img.width, img.height));
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/webp', .82));
    if (!blob || blob.type !== 'image/webp') throw Error('当前浏览器不能编码 WebP');
    if (blob.size > 1048576) continue;
    const uid = (await roomClient().auth.getSession()).data.session?.user.id;
    if (!uid) throw Error('请重新加入房间');
    const path = [room, uid, crypto.randomUUID() + '.webp'].join('/');
    const { error } = await bucket().upload(path, blob, { contentType: 'image/webp' });
    if (error) throw error;
    return path;
  }
  throw Error('图片压缩后仍超过 1 MB');
}

export async function pointPhotos(room: Room, note: Note, upload = publishPhoto) {
  if (note.sketch || note.media?.some(m => m.kind === 'sketch')) throw Error('房间暂不支持涂鸦');
  const refs = note.media?.filter(m => m.kind === 'image').map(m => m.assetId) ?? note.images ?? [];
  if (refs.length > 5) throw Error('每个点位最多 5 张图片');
  const previous = room.points.find(p => p.id === note.id);
  const photos: string[] = [];
  for (const ref of refs) {
    const index = previous?.images.indexOf(ref) ?? -1;
    photos.push(previous?.body.photos?.[index] ?? await upload(room.id, ref));
  }
  return photos;
}

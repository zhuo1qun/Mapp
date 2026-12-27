import type { Note } from '../../types';
import { roomClient } from './roomClient';
import { createRoomMedia, pointPhotos } from './roomMedia';
import type { Room, RoomSnapshot } from './roomProject';

type Action = 'create' | 'mine' | 'join' | 'leave' | 'release' | 'read' | 'archive' |
  'close' | 'add' | 'edit' | 'delete';

async function request(action: Action, args: Record<string, unknown>) {
  const { data, error } = await roomClient().rpc('mapp_room', { action, args });
  if (error) throw Error(error.message);
  return data as RoomSnapshot | null;
}

export function createRoomApi() {
  const media = createRoomMedia();
  async function snapshot(action: Action, args: Record<string, unknown>) {
    const data = await request(action, args);
    if (!data?.points) throw Error('请重新加入房间');
    return media.hydrate(data);
  }
  async function mine() {
    const data = await request('mine', {});
    return data && media.hydrate(data);
  }
  return {
    mine,
    create: (args: Record<string, unknown>) => snapshot('create', args),
    read: (room: string) => snapshot('read', { room }),
    archive: (room: string) => snapshot('archive', { room }),
    close: (room: string, version: number) => request('close', { room, version }),
    async release(room: string) {
      media.clear();
      await request('release', { room });
    },
    async restore(target: { id: string; owner: boolean }) {
      if (!(await roomClient().auth.getSession()).data.session) throw Error('请登录或凭码进入');
      const active = target.owner ? await mine() : await snapshot('read', { room: target.id });
      if (active?.id !== target.id) throw Error('请使用原管理员账号或凭房间码进入');
      return active;
    },
    async join(code: string, invitationId?: string, targetId?: string) {
      const auth = roomClient().auth;
      if (!(await auth.getSession()).data.session) {
        const { error } = await auth.signInAnonymously();
        if (error) throw error;
      }
      const joined = await request('join', { code });
      if (!joined) throw Error('请重新加入房间');
      const expired = invitationId && joined.id !== invitationId;
      if (expired || (targetId && joined.id !== targetId)) {
        await request('leave', { room: joined.id });
        throw Error(expired ? '邀请已过期' : '房间码与所选项目不匹配');
      }
      return media.hydrate(joined);
    },
    async write(room: Room, action: 'add' | 'edit', note: Note) {
      if (action === 'edit' && !room.points.find(p => p.id === note.id)?.mine) {
        throw Error('请保存到本地后编辑');
      }
      const photos = await pointPhotos(room, note);
      const { coords, text, emoji, tags, revision } = note;
      return snapshot(action, {
        room: room.id, point: action === 'add' ? undefined : note.id, revision,
        body: { coords, text, emoji, tags, photos }
      });
    },
    remove(room: Room, point: string) {
      const previous = room.points.find(p => p.id === point);
      if (!previous?.mine) throw Error('请保存到本地后编辑');
      return snapshot('delete', { room: room.id, point, revision: previous.revision });
    }
  };
}

export type RoomApi = ReturnType<typeof createRoomApi>;

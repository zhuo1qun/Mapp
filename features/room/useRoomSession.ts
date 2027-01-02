import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { readRooms, updateRoomRow } from '../../utils/roomRows';
import { observeAccount } from './roomClient';
import { createRoomApi } from './roomApi';
import { mergeRoom, type Room } from './roomProject';
import { useRoomRealtime } from './useRoomRealtime';

type Options = {
  targetId?: string;
  restoring: boolean;
  onEnter: (id: string | null) => void;
  onRestoreFailed: () => void;
  onClosed: (id: string) => void;
  say: (message: string) => void;
};

export function useRoomSession(options: Options) {
  const [api] = useState(createRoomApi);
  const [room, setRoom] = useState<Room | null>(null);
  const [account, setAccount] = useState('');
  const [target, setTarget] = useState(() => readRooms().find(r => r.id === options.targetId));
  const id = room?.id;
  const callbacks = useRef(options);
  useLayoutEffect(() => { callbacks.current = options; });

  useLayoutEffect(() => {
    if (room) updateRoomRow(room.id, room);
  }, [id, room?.points.length, room?.name, room?.owner]);

  useLayoutEffect(() => {
    callbacks.current.onEnter(id ?? null);
    return () => {
      if (id) void api.release(id).catch(() => {});
    };
  }, [api, id]);

  useEffect(() => observeAccount(setAccount), []);
  useEffect(() => {
    if (id || (!options.restoring && !account)) return;
    if (!target) {
      if (options.restoring) {
        callbacks.current.say('请登录或凭码进入');
        callbacks.current.onRestoreFailed();
      }
      return;
    }
    let cancelled = false;
    void api.restore(target).then(active => {
      if (!cancelled) setRoom(active);
    }).catch(error => {
      if (cancelled) return;
      callbacks.current.say(error.message);
      callbacks.current.onRestoreFailed();
    });
    return () => { cancelled = true; };
  }, [api, target, id, account, options.restoring]);

  const merge = useCallback((next: Room) => setRoom(old => mergeRoom(old, next)), []);
  const fail = useCallback((reason: string) => {
    if (id && reason.includes('共享已结束')) {
      callbacks.current.onClosed(id);
      return;
    }
    callbacks.current.say(reason);
    if (/已满|请凭码/.test(reason)) setRoom(null);
  }, [id]);
  const live = useRoomRealtime(api, id, merge, fail);
  return { api, room, setRoom, merge, account, target, setTarget, live };
}

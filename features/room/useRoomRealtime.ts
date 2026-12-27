import { useEffect, useState } from 'react';
import { subscribeRoom } from './roomClient';
import type { RoomApi } from './roomApi';
import type { Room } from './roomProject';

type Events = {
  merge: (room: Room) => void;
  fail: (reason: string) => void;
  live: (connected: boolean) => void;
};

export function watchRoom(api: RoomApi, id: string, events: Events) {
  let disposed = false;
  let reading = false;
  let pending = false;
  let connected = false;

  // Keep one trailing read if an UPDATE arrives while downloading a snapshot.
  async function refresh() {
    if (disposed) return;
    if (reading) {
      pending = true;
      return;
    }
    reading = true;
    try {
      const next = await api.read(id);
      if (!disposed) {
        events.merge(next);
        events.live(connected);
      }
    } catch (error) {
      if (!disposed) {
        events.live(false);
        events.fail((error as Error).message);
      }
    } finally {
      reading = false;
      if (pending && !disposed) {
        pending = false;
        void refresh();
      }
    }
  }

  const unsubscribe = subscribeRoom(id, refresh, live => {
    if (disposed) return;
    connected = live;
    events.live(live);
    if (live) void refresh();
  });
  // The server grants 75 seconds of presence per read, even with realtime enabled.
  const timer = window.setInterval(refresh, 25000);
  window.addEventListener('online', refresh);
  window.addEventListener('focus', refresh);
  return () => {
    disposed = true;
    window.clearInterval(timer);
    window.removeEventListener('online', refresh);
    window.removeEventListener('focus', refresh);
    unsubscribe();
  };
}

export function useRoomRealtime(api: RoomApi, id: string | undefined, merge: Events['merge'], fail: Events['fail']) {
  const [live, setLive] = useState(false);
  useEffect(() => {
    setLive(false);
    if (id) return watchRoom(api, id, { merge, fail, live: setLive });
  }, [api, id, merge, fail]);
  return live;
}

import { createClient } from '@supabase/supabase-js';
import { readRooms, updateRoomRow } from '../../utils/roomRows';

const env = import.meta.env;
const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY;
const db = env.VITE_SUPABASE_URL && key ? createClient(env.VITE_SUPABASE_URL, key, {
  auth: { storageKey: 'mapp-invite-session', detectSessionInUrl: false }
}) : null;

export const roomConfigured = Boolean(db);
export function roomClient() {
  if (!db) throw Error('尚未配置房间服务');
  return db;
}

export async function pruneClosedRooms() {
  const ids = readRooms().map(row => row.id);
  if (!ids.length || !db || !(await db.auth.getSession()).data.session) return;
  const { data, error } = await db.rpc('mapp_closed_rooms', { ids });
  if (!error && Array.isArray(data)) {
    for (const id of data) if (ids.includes(id)) updateRoomRow(id);
  }
}

export function observeAccount(update: (email: string) => void) {
  const listener = db?.auth.onAuthStateChange((_, session) => update(session?.user.email || ''));
  return () => listener?.data.subscription.unsubscribe();
}

export async function login(email: string, password: string) {
  const { error } = await roomClient().auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function logout() {
  const { error } = await roomClient().auth.signOut({ scope: 'local' });
  if (error) throw error;
}

export function subscribeRoom(id: string, refresh: () => void, status: (live: boolean) => void) {
  const client = roomClient();
  const channel = client.channel('invite-' + id).on('postgres_changes', {
    event: 'UPDATE', schema: 'public', table: 'mapp_room_signal', filter: 'id=eq.' + id
  }, refresh).subscribe(state => status(state === 'SUBSCRIBED'));
  return () => { void client.removeChannel(channel); };
}

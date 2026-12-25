-- Only return confirmed closures. Do not renew presence or read point data.
create or replace function public.mapp_closed_rooms(ids uuid[]) returns setof uuid
language sql stable security definer set search_path='' as $$
 select r.id from mapp_private.rooms r where r.closed and r.id=any(ids)
 and (r.owner_id=auth.uid() or exists(select from mapp_private.members m where m.room_id=r.id and m.uid=auth.uid()))
$$;
revoke all on function public.mapp_closed_rooms(uuid[]) from public, anon;
grant execute on function public.mapp_closed_rooms(uuid[]) to authenticated;

begin;
create extension if not exists pg_net;
create extension if not exists pg_cron;
alter table mapp_private.rooms add column closed_at timestamptz;
update mapp_private.rooms set closed_at=now() where closed;
create function mapp_private.mark_closed() returns trigger language plpgsql as $$
begin
 if new.closed and not old.closed then new.closed_at=clock_timestamp(); end if;
 return new;
end $$;
create trigger mark_closed before update of closed on mapp_private.rooms for each row execute function mapp_private.mark_closed();
create table mapp_private.gc(path text primary key, due timestamptz not null, claimed boolean not null default false, attempts int default 0, request_id bigint);
-- Serialize with the worker. Prevent a detached object being linked during HTTP deletion.
create function mapp_private.photo_refs() returns trigger language plpgsql security definer set search_path=pg_catalog,mapp_private as $$
declare k text;
begin
 if tg_op<>'INSERT' then
   for k in select jsonb_array_elements_text(old.body->'photos') loop
     insert into gc(path,due) values(k,clock_timestamp()+interval '24 hours') on conflict(path) do update set due=excluded.due where not gc.claimed;
   end loop;
 end if;
 if tg_op='DELETE' then return old; end if;
 for k in select jsonb_array_elements_text(new.body->'photos') loop
   if exists(select from gc where path=k and claimed) then raise exception '图片已进入清理，请重新上传'; end if;
   delete from gc where path=k;
 end loop;
 return new;
end $$;
create trigger track_photos before insert or update or delete on mapp_private.points for each row execute function mapp_private.photo_refs();
create function mapp_private.sweep_photos() returns void language plpgsql security definer set search_path=pg_catalog,mapp_private as $$
declare item record; token text; req bigint; ended boolean; closed_time timestamptz;
begin
 if not pg_try_advisory_xact_lock(24912025) then return; end if;
 select decrypted_secret into token from vault.decrypted_secrets where name='mapp_storage_service_role';
 if nullif(token,'') is null then raise exception 'Missing Mapp Vault secret'; end if;
 -- Discover abandoned uploads and previously closed rooms. Unknown old files get a fresh grace period.
 delete from gc g where not exists(select from storage.objects o where o.bucket_id='room-media' and o.name=g.path);
 insert into gc(path,due)
 select o.name,case when r.closed then r.closed_at+interval '7 days' else now()+interval '24 hours' end
 from storage.objects o join rooms r on r.id::text=split_part(o.name,'/',1)
 where o.bucket_id='room-media' and o.name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}[.]webp$'
 and (r.closed or not exists(select from points p where p.room_id=r.id and p.body->'photos' ? o.name))
 on conflict do nothing;
 for item in select path from gc where due<=now() order by due limit 30 loop
   select closed,closed_at into ended,closed_time from rooms where id::text=split_part(item.path,'/',1) for update;
   if not found then continue; end if;
   perform 1 from gc where path=item.path and due<=now() for update;
   if not found then continue; end if;
   if ended and closed_time+interval '7 days'>now() then
     update gc set due=closed_time+interval '7 days' where path=item.path; continue;
   end if;
   if exists(select from points p join rooms r on r.id=p.room_id where p.body->'photos' ? item.path and (not r.closed or r.closed_at is null or r.closed_at+interval '7 days'>now())) then
     delete from gc where path=item.path and not claimed; continue;
   end if;
   select net.http_delete(url:='https://jsadahimtzndtxduymxn.supabase.co/storage/v1/object/room-media/'||item.path,headers:=jsonb_build_object('apikey',token,'Authorization','Bearer '||token),timeout_milliseconds:=15000) into req;
   update gc set claimed=true,attempts=attempts+1,request_id=req,due=now()+interval '1 hour' where path=item.path;
 end loop;
end $$;
revoke all on function mapp_private.sweep_photos() from public,anon,authenticated;
select cron.schedule('mapp-room-media-cleanup','17 * * * *','select mapp_private.sweep_photos()');
commit;

begin;
alter table mapp_private.rooms add column if not exists invite_code text;
create or replace function public.mapp_room(action text, args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog,mapp_private as $$
declare
 u uuid := auth.uid(); r rooms; n int; b jsonb := args->'body';
 h bytea := sha256(convert_to(trim(args->>'code'),'UTF8'));
 rid uuid := (args->>'room')::uuid; pid uuid := (args->>'point')::uuid;
begin
 if u is null then raise exception '请先登录'; end if;
 if action='create' then
   if not exists(select from admins where uid=u) then raise exception '未授权创建房间'; end if;
   if coalesce(length(trim(args->>'code')),0) not between 8 and 64 then raise exception '房间码需 8–64 位'; end if;
   insert into rooms(owner_id,title,capacity,code_hash,invite_code) values(u,trim(args->>'name'),(args->>'limit')::int,h,trim(args->>'code')) returning * into r;
 elsif action='mine' then
   select * into r from rooms where owner_id=u and not closed for update;
   if not found then return null; end if;
 elsif action='join' then
   select * into r from rooms where code_hash=h and not closed for update;
 else
   select * into r from rooms where id=rid and not closed for update;
 end if;
 if r.id is null then raise exception '房间码无效或共享已结束'; end if;
 -- A sidebar switch ends presence but preserves the invitation for this identity.
 if action='release' then
   update members set until_at=now() where room_id=r.id and uid=u;
   return null;
 end if;
 if action='join' and r.invite_code is null and r.id is not null then
   update rooms set invite_code=trim(args->>'code') where id=r.id returning * into r;
 end if;
 if action='leave' then delete from members where room_id=r.id and uid=u; return null; end if;
 if action not in ('create','mine','join') and r.owner_id<>u and not exists(select from members where room_id=r.id and uid=u) then raise exception '请凭码加入'; end if;
 -- Reserve one seat for the owner even after a disconnect.
 select count(*) into n from members where room_id=r.id and uid<>u and uid<>r.owner_id and until_at>clock_timestamp();
 if u<>r.owner_id and n>=r.capacity-1 then raise exception '房间已满'; end if;
 insert into members values(r.id,u,clock_timestamp()+interval '75 seconds') on conflict(room_id,uid) do update set until_at=excluded.until_at;
 if action in ('archive','close') and r.owner_id<>u then raise exception '仅管理员可操作'; end if;
 if action='close' then
   if r.version is distinct from (args->>'version')::bigint then raise exception '房间已有新修改，请重新保存'; end if;
   update rooms set closed=true,invite_code=null where id=r.id;
 elsif action in ('add','edit') then
   if b is null or octet_length(b::text)>32768 or (jsonb_typeof(b->'text')='string' and length(b->>'text')<=8000
    and jsonb_typeof(b->'emoji')='string' and jsonb_typeof(b->'tags')='array'
    and jsonb_typeof(b#>'{coords,lat}')='number' and jsonb_typeof(b#>'{coords,lng}')='number'
    and (b#>>'{coords,lat}')::numeric between -90 and 90 and (b#>>'{coords,lng}')::numeric between -180 and 180) is not true
    then raise exception '请检查正文、标签和坐标'; end if;
   if exists(select from jsonb_array_elements(b->'tags') t where (jsonb_typeof(t->'label')='string' and jsonb_typeof(t->'id')='string' and jsonb_typeof(t->'color')='string') is not true) then raise exception '标签格式错误'; end if;
   if action='add' then
     insert into points(room_id,creator,editor,body) values(r.id,u,u,b);
   else
     update points set body=b,revision=revision+1,editor=u,updated_at=now() where room_id=r.id and creator=u and id=pid and revision=(args->>'revision')::int;
     if not found then raise exception '点位已变化，请刷新后重新编辑'; end if;
   end if;
 elsif action='delete' then
   delete from points where room_id=r.id and creator=u and id=pid and revision=(args->>'revision')::int;
   if not found then raise exception '仅创建者可删除，请刷新后重试'; end if;
 end if;
 if action in ('create','add','edit','delete','close') then
   update rooms set version=version+1 where id=r.id returning * into r;
   insert into public.mapp_room_signal values(r.id,r.version) on conflict(id) do update set version=excluded.version;
 end if;
 if action='close' then return null; end if;
 select count(*) into n from members where room_id=r.id and until_at>clock_timestamp();
 return jsonb_build_object('id',r.id,'name',r.title,'owner',u=r.owner_id,'inviteCode',case when r.owner_id=u then r.invite_code end,'version',r.version,'online',n,'capacity',r.capacity,
 'points',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'mine',creator=u,'revision',revision,'createdAt',extract(epoch from created_at)*1000,'body',body) order by created_at,id),'[]') from points where room_id=r.id));
exception when unique_violation then raise exception '已有活动房间或房间码被占用';
end $$;
revoke all on function public.mapp_room(text,jsonb) from public,anon;
grant execute on function public.mapp_room(text,jsonb) to authenticated;
commit;

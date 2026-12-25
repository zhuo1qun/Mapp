begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('room-media','room-media',false,1048576,array['image/webp']);
create function mapp_private.media_access(path text, writing boolean) returns boolean
language sql stable security definer set search_path='' as $$
select exists(select 1 from mapp_private.rooms r join mapp_private.members m on m.room_id=r.id
 where not r.closed and m.uid=auth.uid() and m.until_at>now() and r.id::text=split_part(path,'/',1)
 and case when writing then split_part(path,'/',2)=auth.uid()::text and path ~ '^[a-f0-9-]+/[a-f0-9-]+/[a-f0-9-]{36}[.]webp$'
 else exists(select from mapp_private.points p where p.room_id=r.id and p.body->'photos' ? path) end)
$$;
create policy room_image_insert on storage.objects for insert to authenticated with check(bucket_id='room-media' and mapp_private.media_access(name,true));
create policy room_image_read on storage.objects for select to authenticated using(bucket_id='room-media' and mapp_private.media_access(name,false));
create function mapp_private.check_photos() returns trigger language plpgsql security definer set search_path='' as $$
declare path text;
begin
 if tg_op='UPDATE' and old.body ? 'photos' and not (new.body ? 'photos') then
   new.body=jsonb_set(new.body,'{photos}',old.body->'photos');
 end if;
 if new.body ? 'photos' then
   if jsonb_typeof(new.body->'photos')<>'array' or jsonb_array_length(new.body->'photos')>5 then raise exception '每个点位最多 5 张图片'; end if;
   for path in select jsonb_array_elements_text(new.body->'photos') loop
     if not exists(select from storage.objects o where o.bucket_id='room-media' and o.name=path
       and split_part(path,'/',1)=new.room_id::text and split_part(path,'/',2)=new.creator::text) then raise exception '图片未上传或归属不符'; end if;
   end loop;
 end if;
 return new;
end $$;
create trigger check_room_photos before insert or update on mapp_private.points for each row execute function mapp_private.check_photos();
commit;

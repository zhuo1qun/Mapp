import { useMessages } from '../utils/i18n';
import { ActionDialog } from './ui/ActionDialog';
import { ChromeTextField } from './ui/ChromeTextField';
import {ChromeWindow} from './ui/ChromeWindow';
import {ChromeSearchField} from './ui/ChromeSearchField';
import {ChromeActionButton} from './ui/ChromeActionButton';
import {ChromeWindowHeader} from './ui/ChromeWindowHeader';
import {ChromeFloatingToolbar} from './ui/ChromeFloatingToolbar';
import {readRooms,updateRoomRow} from '../utils/roomRows';
import { mapChromeContentStyle, MAP_CHROME_SURFACE_BORDER_CLASS } from '../utils/map/mapChromeStyle';
import { useChromeAppearance } from './ui/chromeAppearanceContext';
import { Download } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import type { Note, Project } from '../types';
import { MapView } from './MapView';
import type { Playground } from './Playground';
import { loadProject } from '../utils/persistence/storage';

const env = import.meta.env;
const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY;
const db = env.VITE_SUPABASE_URL && key ? createClient(env.VITE_SUPABASE_URL,key,{
  auth:{storageKey:'mapp-invite-session', detectSessionInUrl:false}
}) : null;
import {loadImage as readPhoto, saveImage as storePhoto} from '../utils/persistence/storage';
const bucket=db?.storage.from('room-media');
const downloads=new Map<string,Promise<string>>();
function download(path:string){
  const cached=downloads.get(path);
  if(cached)return cached;
  const job=(async()=>{
    const {data,error}=await bucket!.download(path);
    if(error)throw error;
    const url=await new Promise<string>((resolve,reject)=>{
      const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsDataURL(data);
    });
    // Room notes must use the same persistent asset IDs as local editor drafts.
    const assetId = await storePhoto(url);
    if (!await readPhoto(assetId)) throw Error('房间图片缓存失败，请重试');
    return assetId;
  })();
  if(downloads.size>=50)downloads.delete(downloads.keys().next().value!);
  downloads.set(path,job);job.catch(()=>downloads.delete(path));return job;
}
async function publishPhoto(room:string,ref:string){
  const src=ref.startsWith('img-')?await readPhoto(ref):ref;
  if(!src?.startsWith('data:image/'))throw Error('无法读取本地图片');
  const img=new Image();img.src=src;await img.decode();
  const canvas=document.createElement('canvas');
  for(const size of [1920,1440,960,640]){
    const scale=Math.min(1,size/Math.max(img.width,img.height));
    canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
    canvas.getContext('2d')!.drawImage(img,0,0,canvas.width,canvas.height);
    const blob=await new Promise<Blob|null>(done=>canvas.toBlob(done,'image/webp',.82));
    if(!blob||blob.type!=='image/webp')throw Error('当前浏览器不能编码 WebP');
    if(blob.size>1048576)continue;
    const uid=(await db!.auth.getSession()).data.session?.user.id;
    if(!uid)throw Error('请重新加入房间');
    const path=[room,uid,crypto.randomUUID()+'.webp'].join('/');
    const {error}=await bucket!.upload(path,blob,{contentType:'image/webp'});
    if(error)throw error;
    return path;
  }
  throw Error('图片压缩后仍超过 1 MB');
}
type Point = {mine?:boolean;id:string; revision:number; createdAt:number; images?:string[];body:{photos?:string[]}&Pick<Note,'coords'|'tags'|'emoji'|'text'>};
type Room = {inviteCode?:string;id:string; owner:boolean; version:number; name:string; online:number; capacity:number; points:Point[]};
async function rpc(action:string,args:Record<string,unknown>={}) {
  if(!db) throw Error('尚未配置房间服务');
  const {data,error}=await db.rpc('mapp_room',{action,args});
  if(error) throw Error(error.message);
  const result=data as Room;
  if(result?.points){
    for(const p of result.points){
      const paths=p.body.photos??[];
      p.images=await Promise.all(paths.map(download));
    }
  }
  return result;
}
function projectOf(r:Room):Project {
  return {id:r.id,name:r.name,type:'map',projectKind:'mapping',createdAt:0,
    notes:r.points.map(({id,revision,createdAt,images,body:{text,emoji,tags,coords}})=>({
      id,revision,createdAt,text,emoji,tags,coords,fontSize:2,images:images??[],
      imageRefs:(images??[]).map(assetId=>({assetId})),
      media:(images??[]).map((assetId,index)=>({id:'mid-'+id+'-'+index+'-'+assetId,kind:'image' as const,assetId})),boardX:0,boardY:0,isInitialPosition:true,variant:'standard'
    }))};
}
export async function pruneClosedRooms(){
  const ids=readRooms().map(row=>row.id);
  if(!ids.length || !db || !(await db.auth.getSession()).data.session)return;
  const {data,error}=await db.rpc('mapp_closed_rooms',{ids});
  if(!error && Array.isArray(data))for(const id of data)if(ids.includes(id))updateRoomRow(id);
}

export default function InviteRoom({onEnded,invitation,restoring,onRestoreFailed,onEnter,sidebar,targetId,onBack,onSaveAsProject,initialMapStyle,...appearance}:React.ComponentProps<typeof Playground> & {onEnded:(message:string)=>void;invitation?:{id:string;code:string};restoring:boolean;onRestoreFailed:()=>void;onEnter:(id:string|null)=>void;sidebar:boolean;targetId?:string}){
  const msg = useMessages();
  const [inviteUsed,setInviteUsed]=useState(false);
  const invited=invitation && !inviteUsed;
  const [modal,setModal]=useState<'share'|'copy'|'end'|null>(null);
  const dismiss=()=>setModal(null);
  const linkField=React.useRef<HTMLInputElement>(null);
  const [hidden,setHidden]=useState<Set<string>>(()=>new Set());
  const [existing,setExisting]=useState<Room|null>(null);
  const ending=React.useRef(false);
  function endView(roomId:string,message:string){
    if(ending.current)return;
    ending.current=true;
    updateRoomRow(roomId);
    dismiss();
    onEnded(message);
  }
  const [room,setRoom]=useState<Room|null>(null);
  const [message,say]=useState('');
  const [busy,setBusy]=useState(false);
  const [live,setLive]=useState(false);
  const [account,setAccount]=useState('');
  const [edit,setEdit]=useState(true);
  const [style,setStyle]=useState(initialMapStyle);
  const [search,setSearch]=useState(false);
  const [border,setBorder]=useState<unknown>(null);
  const id=room?.id;
  const [target,setTarget]=useState(()=>readRooms().find(r=>r.id===targetId));
  React.useLayoutEffect(()=>{
    if(room)updateRoomRow(room.id,room);
    onEnter(id??null);
    return ()=>{downloads.clear();if(id)void rpc('release',{room:id}).catch(()=>{})};
  },[id]);
  useEffect(()=>{
    if(!target || id || (!restoring && !account))return;
    let cancelled=false;
    async function restore(){
      const session=await db?.auth.getSession();
      if(cancelled)return;
      if(!session?.data.session)throw Error(msg("请登录或凭码进入"));
      const active=target?.owner ? await rpc('mine') : await rpc('read',{room:target?.id});
      if(cancelled)return;
      if(!active || active.id!==target?.id)throw Error(msg("请使用原管理员账号或凭房间码进入"));
      setRoom(active);
    }
    void restore().catch(e=>{if(!cancelled){say(e.message);onRestoreFailed()}});
    return ()=>{cancelled=true};
  },[target,id,account]);
  useEffect(()=>{
    const listener=db?.auth.onAuthStateChange((_,s)=>setAccount(s?.user.email||''));
    return ()=>listener?.data.subscription.unsubscribe();
  },[]);
  function merge(next:Room){setRoom(old=>old?.id===next.id && old.version<=next.version && (old.version!==next.version || old.online!==next.online || old.inviteCode!==next.inviteCode)?next:old)}
  useEffect(()=>{
    if(!db||!id)return;
    const client=db;
    let disposed=false;
    const refresh=async()=>{
      try {const next=await rpc('read',{room:id}); if(!disposed)merge(next)}
      catch(e){if(disposed)return; const reason=(e as Error).message; say(reason);setLive(false);if(reason.includes('共享已结束')){endView(id,msg('管理员已结束共享，已保存的本地副本仍可使用'));return}
        if(/共享已结束|已满|请凭码/.test(reason))setRoom(null)}
    };
    const channel=client.channel('invite-'+id).on('postgres_changes',{
      event:'UPDATE',schema:'public',table:'mapp_room_signal',filter:'id=eq.'+id
    },()=>void refresh()).subscribe(status=>{
      if(!disposed){setLive(status==='SUBSCRIBED'); if(status==='SUBSCRIBED')void refresh()}
    });
    const timer=setInterval(refresh,25000);
    window.addEventListener('online',refresh);
    window.addEventListener('focus',refresh);
    return ()=>{disposed=true; clearInterval(timer);void client.removeChannel(channel);
      window.removeEventListener('online',refresh);window.removeEventListener('focus',refresh)};
  },[id]);
  async function run(task:()=>Promise<void>,propagate=false){
    say('');setBusy(true);
    try{await task()}catch(e){say((e as Error).message);if(propagate)throw e}finally{setBusy(false)}
  }
  const [selected,setSelected]=useState<Note|null>(null);
  const accent = appearance.themeColor;
  const glass = {
    ...mapChromeContentStyle(appearance.mapUiChromeOpacity,appearance.mapUiChromeBlurPx,useChromeAppearance()),
    '--room-accent': accent,
    borderColor: 'color-mix(in srgb, var(--room-accent) 28%, transparent)'
  };
  const panel=MAP_CHROME_SURFACE_BORDER_CLASS+' shadow-xl '+(appearance.uiDarkMode?'text-white':'text-zinc-900');
  const secondary='rounded-xl px-3 py-2 text-sm font-medium transition hover:bg-zinc-500/15 active:scale-95 disabled:opacity-50';
  const button=secondary+' !bg-[var(--room-accent)] text-white hover:brightness-95';
  const notice=message&&<button role="status" onClick={()=>say('')} className="rounded-xl bg-zinc-500/10 p-3 text-left text-sm break-words">{msg(message)} ×</button>;
  const project=React.useMemo(()=>{
    if(!room)return null;
    const view=projectOf(room);
    for(const note of view.notes) note.layerItemHidden=hidden.has(note.id);
    return view;
  },[room,hidden]);
  const mine=React.useMemo(()=>new Set(room?.points.filter(p=>p.mine).map(p=>p.id)),[room]);
  const ownership=React.useMemo(()=>new Map(room?.points.map(p=>[p.id,p.mine])),[room]);
  const editable=React.useCallback((note:Note)=>!ownership.has(note.id)||ownership.get(note.id)===true,[ownership]);
  const pinOwned=React.useCallback((note:Note)=>ownership.get(note.id)!==false,[ownership]);
  const [pane,setPane]=useState<'进入房间'|'管理员登录'|'创建房间'>('进入房间');
  const [afterLogin,setAfterLogin]=useState<'进入房间'|'创建房间'>('进入房间');
  function navigate(next:'进入房间'|'管理员登录'|'创建房间'){
    say('');
    if(next==='创建房间'&&!account){setAfterLogin(next);setPane('管理员登录');return}
    setAfterLogin('进入房间');setPane(next);
  }
  const dismissExisting=()=>{if(!busy)setExisting(null)};
  if(restoring && !room)return null;
  if(!room||!project)return <main className="room-window flex h-dvh items-start justify-center overflow-auto p-5">
    <div key={pane} role="dialog" aria-label={msg(pane)} style={glass} className={panel+' my-auto w-full max-w-md rounded-3xl sm:max-w-lg'}>
      <ChromeWindowHeader title={msg(pane)} onClose={()=>{if(!busy) pane==='进入房间'?onBack():navigate('进入房间')}} />
      <div className="grid gap-3 px-3 pt-2 pb-3 text-sm">
      {notice}
      {!db?<p>{msg("请先配置房间服务。")}</p>:pane==='进入房间'?<>
        {target&&<div className="flex justify-between gap-2 text-sm"><strong className="truncate">{target.name} {msg("· 协作")}</strong><ChromeActionButton themeColor={accent} onClick={()=>{updateRoomRow(target.id);setTarget(undefined)}}>{msg("移出列表")}</ChromeActionButton></div>}
        <p className="text-sm opacity-70">{msg("凭码加入，无需注册。半透明点位可另存到本地编辑。")}</p>
      <form className="flex gap-2" onSubmit={e=>{e.preventDefault();const code=new FormData(e.currentTarget).get('code');void run(async()=>{
        if(!(await db.auth.getSession()).data.session){const {error}=await db.auth.signInAnonymously();if(error)throw error}
        const joined=await rpc('join',{code:invited?invitation.code:code});
        if(invited && joined.id!==invitation.id){await rpc('leave',{room:joined.id});throw Error(msg("邀请已过期"))}
        setInviteUsed(true);
        if(target&&target.id!==joined.id){await rpc('leave',{room:joined.id});throw Error(msg("房间码与所选项目不匹配"))}
        setRoom(joined);
      })}}>{invited?<span className="self-center text-sm">{msg("你收到了 Mapp 协作房间邀请")}</span>:<ChromeSearchField keyboardAware themeColor={accent} showLeadingIcon={false} containerClassName="min-w-0 flex-1" autoFocus required name="code" placeholder={msg("输入房间码")}/>}<ChromeActionButton themeColor={accent} disabled={busy} type="submit" tone="primary" className="shrink-0">{msg("加入")}</ChromeActionButton></form>
        <div className="flex flex-col items-start gap-2">
          {account?<ChromeActionButton themeColor={accent} disabled={busy} className="chrome-field" title={account} onClick={()=>void db.auth.signOut({scope:'local'})}>{msg("退出登录")}</ChromeActionButton>:
            <ChromeActionButton themeColor={accent} disabled={busy} className="chrome-field" onClick={()=>navigate('管理员登录')}>{msg("管理员登录")}</ChromeActionButton>}
          {account&&!target&&<ChromeActionButton themeColor={accent} disabled={busy} className="chrome-field" onClick={()=>navigate('创建房间')}>{msg("创建房间")}</ChromeActionButton>}
        </div>
      </>:pane==='创建房间'?<>
        <form className="grid gap-3" onSubmit={e=>{e.preventDefault();const args=Object.fromEntries(new FormData(e.currentTarget));e.currentTarget.querySelector<HTMLInputElement>("input:focus")?.blur();void run(async()=>{
          const active=await rpc('mine');if(active){updateRoomRow(active.id,active);setExisting(active);return}
          setRoom(await rpc('create',args));
        })}}>
          <ChromeSearchField keyboardAware themeColor={accent} showLeadingIcon={false} containerClassName="min-w-0 flex-1"  required maxLength={80} name="name" placeholder={msg("新房间名称")}/>
          <ChromeSearchField keyboardAware themeColor={accent} showLeadingIcon={false} containerClassName="min-w-0 flex-1"  required minLength={8} maxLength={64} name="code" placeholder={msg("自定房间码，至少 8 位")}/>
          <label className="text-sm">{msg("同时在线上限（含管理员）")}<ChromeSearchField keyboardAware themeColor={accent} showLeadingIcon={false} containerClassName="min-w-0 flex-1"  name="limit" type="number" min={2} max={100} defaultValue={30} required/></label>
          <ChromeActionButton themeColor={accent} disabled={busy} type="submit" tone="primary">{msg("创建房间")}</ChromeActionButton>
        </form></>:<>
        {afterLogin==='创建房间'&&<p className="text-sm opacity-70">{msg("创建房间前，请先登录管理员账号。")}</p>}
        <form className="grid gap-3" onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);void run(async()=>{
          const {error}=await db.auth.signInWithPassword({email:String(data.get('email')),password:String(data.get('password'))});if(error)throw error;
          if(!target){
            const active=await rpc('mine');
            if(active){updateRoomRow(active.id,active);onBack();return}
          }
          setPane(afterLogin);

        })}}><ChromeSearchField keyboardAware themeColor={accent} showLeadingIcon={false} containerClassName="min-w-0 flex-1"  name="email" required type="email" placeholder={msg("管理员邮箱")}/><ChromeSearchField keyboardAware themeColor={accent} showLeadingIcon={false} containerClassName="min-w-0 flex-1"  name="password" required type="password" placeholder={msg("密码")}/><ChromeActionButton themeColor={accent} disabled={busy} type="submit" tone="primary">{msg("登录")}</ChromeActionButton></form>
      </>}
    </div></div>
    <ChromeWindow open={!!existing} onClose={dismissExisting} placement="center" compactBehavior="none" presenceKind="dialog" backdropLabel={msg("取消")} role="dialog" aria-label={msg("已有活动房间")} style={glass} className="w-[min(24rem,92vw)]">
      <ChromeWindowHeader title={msg("已有活动房间")} onClose={dismissExisting}/>
      {existing&&<div className="grid gap-3 p-3 text-sm"><strong>{existing.name} {msg("· 协作")}</strong>
        <span>{existing.online}/{existing.capacity} {msg("人在线 ·")} {existing.points.length} {msg("个点位")}</span>
        <p>{msg("保存并结束后，其他成员将无法再访问旧房间。你会留在此页继续创建。")}</p>
        {message&&<p role="status" className="break-words">{message}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <ChromeActionButton disabled={busy} onClick={dismissExisting}>{msg("取消")}</ChromeActionButton>
          <ChromeActionButton disabled={busy} className="chrome-field" onClick={()=>{setRoom(existing);setExisting(null)}}>{msg("进入已有房间")}</ChromeActionButton>
          <ChromeActionButton disabled={busy} tone="primary" themeColor={accent} onClick={()=>void save(true,existing.id)}>{busy?msg("保存中…"):msg("保存并结束共享")}</ChromeActionButton></div></div>}
    </ChromeWindow></main>;

  async function archivePhotos(project:Project){
    for(const note of project.notes){
      const ids=[];
      for(const src of note.images){
        const key=src.startsWith('img-')?src:await storePhoto(src);
        if(!await readPhoto(key))throw Error(msg("本地图片校验失败"));
        ids.push(key);
      }
      note.images=ids;
    }
    await onSaveAsProject(project);
    const persisted=await loadProject(project.id);
    if(!persisted||persisted.notes.length!==project.notes.length)throw Error(msg("本地项目校验失败"));
    for(const n of persisted.notes){
      const expected=project.notes.find(p=>p.id===n.id);
      if(!expected||expected.images.length!==n.images.length)throw Error(msg("图片数量不符"));
      for(const key of n.images)if(!await readPhoto(key))throw Error(msg("图片未成功保存"));
    }
  }
  async function copyPoint(){
    const note=projectOf(room!).notes.find(n=>n.id===selected?.id);
    if(!note)throw Error(msg("点位已移除"));
    const local:Project={id:'project_'+crypto.randomUUID(),type:'map',projectKind:'mapping',name:room!.name+' · '+msg('点位副本'),createdAt:Date.now(),notes:[{...note,id:'note_'+crypto.randomUUID(),revision:1}]};
    await archivePhotos(local);
    say(msg('已保存')+' · '+local.name+' · '+msg('请返回首页打开副本编辑'));
  }
  function write(action:string,n:Note){return run(async()=>{
    if(action==='edit'&&!mine.has(n.id))throw Error(msg("请保存到本地后编辑"));
    if(n.sketch||n.media?.some(m=>m.kind==='sketch'))throw Error(msg("房间暂不支持涂鸦"));
    const refs=n.media ? n.media.filter(m=>m.kind==='image').map(m=>m.assetId) : n.images??[];
    if(refs.length>5)throw Error(msg("每个点位最多 5 张图片"));
    const previous=room!.points.find(p=>p.id===n.id);
    const photos:string[]=[];
    for(const ref of refs){
      const index=previous?.images?.indexOf(ref)??-1;
      photos.push(previous?.body.photos?.[index]??await publishPhoto(room!.id,ref));
    }
    const {coords,text,emoji,tags}=n;
    merge(await rpc(action,{room:id,point:action==='add'?undefined:n.id,revision:n.revision,body:{coords,text,emoji,tags,photos}}));
  },true)}
  function save(close:boolean,previousRoomId?:string){return run(async()=>{
    const roomId=previousRoomId ?? id;
    const snapshot=await rpc(close?'archive':'read',{room:roomId});
    const source=projectOf(snapshot);
    const stamp=new Date().toLocaleString('sv-SE',{hour12:false});
    const copy:Project={...source,name:source.name+' · '+stamp,id:'project_'+crypto.randomUUID(),createdAt:Date.now(),notes:source.notes.map(n=>({...n,id:'note_'+crypto.randomUUID(),revision:1}))};
    await archivePhotos(copy);
    const saved=await loadProject(copy.id);
    if(!saved||saved.notes.length!==copy.notes.length||saved.notes.some((n,i)=>n.id!==copy.notes[i].id))throw Error(msg("本地保存校验失败，房间仍保留"));
    const receipt=msg('已保存')+' · '+copy.name+' · '+saved.notes.length+' '+msg('个点位');
    if(close){
      try{ending.current=true;await rpc('close',{room:roomId,version:snapshot.version})}
      catch(e){ending.current=false;say(receipt+' · '+msg('未确认关闭，请检查房间状态。')+(e as Error).message);return}
      ending.current=false;
      if(previousRoomId){
        updateRoomRow(previousRoomId);
        setExisting(null);
        say(receipt+' · '+msg('共享已结束。可继续创建新房间。'));
        return;
      }
      endView(snapshot.id,receipt+' · '+msg('共享已结束'));return;
    }
    say(receipt+' · '+msg('共享继续'));
  })}
  const code=room.owner ? room.inviteCode || '' : '';
  const link=code ? new URL('/#'+new URLSearchParams({'mapp-room':room.id,code}),location.origin).href : '';
  const common={themeColor:accent,surfaceStyle:glass,onCancel:dismiss,busy};
  async function copyInvite(){
    try{await navigator.clipboard.writeText(link);dismiss();say(msg("房间邀请链接已复制"))}
    catch{linkField.current?.focus();linkField.current?.select()}
  }
  return <div className={"room-workspace relative h-full overflow-hidden"+(targetId?" from-project-list":"")}>
    <MapView {...appearance} roomPointList onRoomVisibility={setHidden} isWorkspaceSidebarOpen={sidebar} isUIVisible={!sidebar} isOwnPin={pinOwned} canEditNote={editable} onEditDenied={note=>{if(ownership.get(note.id)==null){say(msg("服务器未返回点位归属，请更新房间权限函数"));return}setSelected(note);setModal('copy')}} project={project} projectId={room.id} workspaceEditMode={edit} onWorkspaceEditModeChange={setEdit}
      onAddNote={n=>write('add',n)} onUpdateNote={n=>write('edit',n)} onDeleteNote={point=>run(async()=>{
        merge(await rpc('delete',{room:id,point,revision:room.points.find(p=>p.id===point)?.revision}));
      },true)} onToggleEditor={()=>{}} mapStyleId={style} onMapStyleChange={setStyle} showBorderPanel={search} setShowBorderPanel={setSearch}
      borderGeoJSON={border} setBorderGeoJSON={setBorder} directMapPlacement allowPhotoImport={true}/>
    <ChromeFloatingToolbar style={glass} className="rounded-2xl! [&_button]:rounded-xl! !z-[var(--z-map-toolbar)] w-max max-w-[94%] flex-wrap justify-center text-sm">
      {notice}
      <div className="px-2">
        <strong className="block max-w-[44vw] truncate">{room.name}</strong>
        <div className="flex items-center gap-1 text-xs opacity-80"><span className={'h-2 w-2 rounded-full '+(live?'bg-[var(--room-accent)]':'bg-amber-500')}/>{live?msg("实时同步"):msg("定时刷新")} · {room.online}/{room.capacity} {msg("在线 ·")} {room.points.length} {msg("点")}</div>
      </div>
      <button disabled={busy} className={button+' flex items-center gap-1'} onClick={()=>void save(false)}><Download size={15}/>{busy?msg("处理中…"):msg("保存到本地")}</button>
      {room.owner&&<ChromeActionButton themeColor={accent} onClick={()=>{setModal('share')}}>{msg("分享房间")}</ChromeActionButton>}
      {room.owner&&<button className={secondary} disabled={busy} onClick={()=>setModal('end')}>{msg("结束共享")}</button>}
    </ChromeFloatingToolbar>
    {modal==='share'&&room.owner&&<ActionDialog {...common} title={msg('分享房间')+' · '+room.name}
      confirmLabel={link?msg("复制邀请链接"):msg("知道了")} cancelLabel={link?msg("取消"):undefined} onConfirm={link?copyInvite:dismiss}>
      {link?<>
        <p>{msg("链接包含房间码，请仅发送给受邀成员。")}</p>
        <label className="block">{msg("房间码")}<ChromeTextField themeColor={accent} readOnly value={code} onFocus={e=>e.currentTarget.select()}/></label>
        <label className="block">{msg("邀请网址")}<ChromeTextField ref={linkField} themeColor={accent} readOnly value={link} onFocus={e=>e.currentTarget.select()}/></label>
      </>:<p>{msg("暂时无法读取房间码，请用原房间码重新加入一次。")}</p>}
    </ActionDialog>}
    {modal==='copy'&&<ActionDialog {...common} title={msg("其他成员的点位")} cancelLabel={msg("取消")} confirmLabel={msg("保存本地点位副本")}
      onConfirm={()=>{dismiss();void run(copyPoint)}}>
      <p className="max-h-[40dvh] overflow-auto break-words whitespace-pre-wrap">{selected?.text}</p>
      <p>{msg("另存为本地项目后即可编辑，修改仅保存在副本中。")}</p>
    </ActionDialog>}
    {modal==='end'&&room.owner&&<ActionDialog {...common} title={msg("保存并结束共享？")} cancelLabel={msg("继续协作")} confirmLabel={msg("保存并结束")}
      onConfirm={()=>{dismiss();void save(true)}}>
      <p className="my-4 break-words text-sm leading-6">
        {room.name} · {room.points.length} {msg("个点位")} · {room.points.reduce((n,p)=>n+(p.body.photos?.length??0),0)} {msg('张图片')}
        <br/>{msg('其他在线成员')} · {Math.max(0,room.online-1)}
        <br/>{msg('关闭后，其他成员将无法再保存房间内容。将最新内容另存为带时间的本地项目，保留之前的副本。保存成功后，所有成员将停止访问。')}
      </p>
    </ActionDialog>}
  </div>
}

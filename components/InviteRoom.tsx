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
type Point = {mine?:boolean;id:string; revision:number; createdAt:number; body:Pick<Note,'coords'|'tags'|'emoji'|'text'>};
type Room = {id:string; owner:boolean; version:number; name:string; online:number; capacity:number; points:Point[]};
async function rpc(action:string,args:Record<string,unknown>={}) {
  if(!db) throw Error('尚未配置房间服务');
  const {data,error}=await db.rpc('mapp_room',{action,args});
  if(error) throw Error(error.message);
  return data as Room;
}
function projectOf(r:Room):Project {
  return {id:r.id,name:r.name,type:'map',projectKind:'mapping',createdAt:0,
    notes:r.points.map(({id,revision,createdAt,body:{text,emoji,tags,coords}})=>({
      id,revision,createdAt,text,emoji,tags,coords,fontSize:2,images:[],boardX:0,boardY:0,isInitialPosition:true,variant:'standard'
    }))};
}
export default function InviteRoom({invitation,restoring,onRestoreFailed,onEnter,sidebar,targetId,onBack,onSaveAsProject,initialMapStyle,...appearance}:React.ComponentProps<typeof Playground> & {invitation?:{id:string;code:string};restoring:boolean;onRestoreFailed:()=>void;onEnter:(id:string|null)=>void;sidebar:boolean;targetId?:string}){
  const [inviteUsed,setInviteUsed]=useState(false);
  const invited=invitation && !inviteUsed;
  const codeRef=React.useRef('');
  const shareDialog=React.useRef<HTMLDialogElement>(null);
  const [link,setLink]=useState('');
  function prepareLink(code:string){
    if(!room?.owner||!code.trim())return;
    const url=new URL('/',location.origin);
    url.hash=new URLSearchParams({'mapp-room':room.id,code:code.trim()}).toString();
    setLink(url.href);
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
    return ()=>{if(id)void rpc('release',{room:id}).catch(()=>{})};
  },[id]);
  useEffect(()=>{
    if(!target || id || (!restoring && !account))return;
    let cancelled=false;
    async function restore(){
      const session=await db?.auth.getSession();
      if(cancelled)return;
      if(!session?.data.session)throw Error('请登录或凭码进入');
      const active=target?.owner ? await rpc('mine') : await rpc('read',{room:target?.id});
      if(cancelled)return;
      if(!active || active.id!==target?.id)throw Error('请使用原管理员账号或凭房间码进入');
      setRoom(active);
    }
    void restore().catch(e=>{if(!cancelled){say(e.message);onRestoreFailed()}});
    return ()=>{cancelled=true};
  },[target,id,account]);
  useEffect(()=>{
    const listener=db?.auth.onAuthStateChange((_,s)=>setAccount(s?.user.email||''));
    return ()=>listener?.data.subscription.unsubscribe();
  },[]);
  function merge(next:Room){setRoom(old=>old?.id===next.id && old.version<=next.version && (old.version!==next.version || old.online!==next.online)?next:old)}
  useEffect(()=>{
    if(!db||!id)return;
    const client=db;
    let disposed=false;
    const refresh=async()=>{
      try {const next=await rpc('read',{room:id}); if(!disposed)merge(next)}
      catch(e){if(disposed)return; const msg=(e as Error).message; say(msg);setLive(false);if(msg.includes('共享已结束'))updateRoomRow(id);
        if(/共享已结束|已满|请凭码/.test(msg))setRoom(null)}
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
  const copyDialog=React.useRef<HTMLDialogElement>(null);
  const dialog=React.useRef<HTMLDialogElement>(null);
  const accent = appearance.themeColor;
  const glass = {
    ...mapChromeContentStyle(appearance.mapUiChromeOpacity,appearance.mapUiChromeBlurPx,useChromeAppearance()),
    '--room-accent': accent,
    borderColor: 'color-mix(in srgb, var(--room-accent) 28%, transparent)'
  };
  const panel=MAP_CHROME_SURFACE_BORDER_CLASS+' shadow-xl '+(appearance.uiDarkMode?'text-white':'text-zinc-900');
  const secondary='rounded-xl px-3 py-2 text-sm font-medium transition hover:bg-zinc-500/15 active:scale-95 disabled:opacity-50';
  const button=secondary+' !bg-[var(--room-accent)] text-white hover:brightness-95';
  const notice=message&&<button role="status" onClick={()=>say('')} className="rounded-xl bg-zinc-500/10 p-3 text-left text-sm break-words">{message} ×</button>;
  const project=React.useMemo(()=>room?projectOf(room):null,[room]);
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
  if(restoring && !room)return null;
  if(!room||!project)return <main className="room-window flex h-dvh items-start justify-center overflow-auto p-5">
    <div key={pane} role="dialog" aria-label={pane} style={glass} className={panel+' my-auto w-full max-w-md rounded-3xl sm:max-w-lg'}>
      <ChromeWindowHeader title={pane} onClose={()=>{if(!busy) pane==='进入房间'?onBack():navigate('进入房间')}} />
      <div className="grid gap-3 px-3 pt-2 pb-3 text-sm">
      {notice}
      {!db?<p>请先配置房间服务。</p>:pane==='进入房间'?<>
        {target&&<div className="flex justify-between gap-2 text-sm"><strong className="truncate">{target.name} · 协作</strong><ChromeActionButton themeColor={accent} onClick={()=>{updateRoomRow(target.id);setTarget(undefined)}}>移出列表</ChromeActionButton></div>}
        <p className="text-sm opacity-70">凭码加入，无需注册。半透明点位可另存到本地编辑。</p>
      <form className="flex gap-2" onSubmit={e=>{e.preventDefault();const code=new FormData(e.currentTarget).get('code');void run(async()=>{
        if(!(await db.auth.getSession()).data.session){const {error}=await db.auth.signInAnonymously();if(error)throw error}
        const joined=await rpc('join',{code:invited?invitation.code:code});
        if(invited && joined.id!==invitation.id){await rpc('leave',{room:joined.id});throw Error('邀请已过期')}
        setInviteUsed(true);
        if(target&&target.id!==joined.id){await rpc('leave',{room:joined.id});throw Error('房间码与所选项目不匹配')}
        setRoom(joined);
      })}}>{invited?<span className="self-center text-sm">你收到了 Mapp 协作房间邀请</span>:<ChromeSearchField themeColor={accent} showLeadingIcon={false} containerClassName="min-w-0 flex-1" required  name="code" placeholder="输入房间码"/>}<ChromeActionButton themeColor={accent} disabled={busy} type="submit" tone="primary" className="shrink-0">加入</ChromeActionButton></form>
        <div className="flex flex-col items-start gap-2">
          {account?<ChromeActionButton themeColor={accent} disabled={busy} className="chrome-field" title={account} onClick={()=>void db.auth.signOut({scope:'local'})}>退出登录</ChromeActionButton>:
            <ChromeActionButton themeColor={accent} disabled={busy} className="chrome-field" onClick={()=>navigate('管理员登录')}>管理员登录</ChromeActionButton>}
          {account&&!target&&<ChromeActionButton themeColor={accent} disabled={busy} className="chrome-field" onClick={()=>navigate('创建房间')}>创建房间</ChromeActionButton>}
        </div>
      </>:pane==='创建房间'?<>
        <form className="grid gap-3" onSubmit={e=>{e.preventDefault();const args=Object.fromEntries(new FormData(e.currentTarget));void run(async()=>{
          const active=await rpc('mine');if(active){updateRoomRow(active.id,active);say('已有活动房间「'+active.name+'」，请从项目列表打开并结束共享后再创建。');return}
          setRoom(await rpc('create',args));codeRef.current=String(args.code);
        })}}>
          <ChromeSearchField themeColor={accent} showLeadingIcon={false} containerClassName="min-w-0 flex-1"  required maxLength={80} name="name" placeholder="新房间名称"/>
          <ChromeSearchField themeColor={accent} showLeadingIcon={false} containerClassName="min-w-0 flex-1"  required minLength={8} maxLength={64} name="code" placeholder="自定房间码，至少 8 位"/>
          <label className="text-sm">同时在线上限（含管理员）<ChromeSearchField themeColor={accent} showLeadingIcon={false} containerClassName="min-w-0 flex-1"  name="limit" type="number" min={2} max={100} defaultValue={30} required/></label>
          <ChromeActionButton themeColor={accent} disabled={busy} type="submit" tone="primary">创建房间</ChromeActionButton>
        </form></>:<>
        {afterLogin==='创建房间'&&<p className="text-sm opacity-70">创建房间前，请先登录管理员账号。</p>}
        <form className="grid gap-3" onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);void run(async()=>{
          const {error}=await db.auth.signInWithPassword({email:String(data.get('email')),password:String(data.get('password'))});if(error)throw error;
          if(!target){
            const active=await rpc('mine');
            if(active){updateRoomRow(active.id,active);onBack();return}
          }
          setPane(afterLogin);

        })}}><ChromeSearchField themeColor={accent} showLeadingIcon={false} containerClassName="min-w-0 flex-1"  name="email" required type="email" placeholder="管理员邮箱"/><ChromeSearchField themeColor={accent} showLeadingIcon={false} containerClassName="min-w-0 flex-1"  name="password" required type="password" placeholder="密码"/><ChromeActionButton themeColor={accent} disabled={busy} type="submit" tone="primary">登录</ChromeActionButton></form>
      </>}
    </div></div></main>;

  async function copyPoint(){
    const note=projectOf(room!).notes.find(n=>n.id===selected?.id);
    if(!note)throw Error('点位已移除');
    const local:Project={id:'project_'+crypto.randomUUID(),type:'map',projectKind:'mapping',name:room!.name+' · 点位副本',createdAt:Date.now(),notes:[{...note,id:'note_'+crypto.randomUUID(),revision:1}]};
    await onSaveAsProject(local);
    say('已保存到「'+local.name+'」，请返回首页打开副本编辑');
  }
  function write(action:string,n:Note){return run(async()=>{
    if(action==='edit'&&!mine.has(n.id))throw Error('请保存到本地后编辑');
    if(n.images?.length||n.media?.length||n.sketch)throw Error('请将媒体链接粘贴到正文，暂不支持上传文件');
    const {coords,text,emoji,tags}=n;
    merge(await rpc(action,{room:id,point:action==='add'?undefined:n.id,revision:n.revision,body:{coords,text,emoji,tags}}));
  },true)}
  function save(close:boolean){return run(async()=>{
    const snapshot=await rpc(close?'archive':'read',{room:id});
    const source=projectOf(snapshot);
    const stamp=new Date().toLocaleString('sv-SE',{hour12:false});
    const copy:Project={...source,name:source.name+' · '+stamp,id:'project_'+crypto.randomUUID(),createdAt:Date.now(),notes:source.notes.map(n=>({...n,id:'note_'+crypto.randomUUID(),revision:1}))};
    await onSaveAsProject(copy);
    const saved=await loadProject(copy.id);
    if(!saved||saved.notes.length!==copy.notes.length||saved.notes.some((n,i)=>n.id!==copy.notes[i].id))throw Error('本地保存校验失败，房间仍保留');
    const receipt='已保存「'+copy.name+'」 · '+saved.notes.length+' 个点位';
    if(close){
      try{await rpc('close',{room:id,version:snapshot.version})}
      catch(e){say(receipt+'。未确认关闭，请检查房间状态。'+(e as Error).message);return}
      updateRoomRow(snapshot.id);setTarget(undefined);setRoom(null);
    }
    say(receipt+(close?'，共享已结束':'，共享继续'));
  })}
  return <div className={"room-workspace relative h-full overflow-hidden"+(targetId?" from-project-list":"")}>
    <MapView {...appearance} roomPointList isWorkspaceSidebarOpen={sidebar} isUIVisible={!sidebar} isOwnPin={pinOwned} canEditNote={editable} onEditDenied={note=>{if(ownership.get(note.id)==null){say("服务器未返回点位归属，请更新房间权限函数");return}setSelected(note);copyDialog.current?.showModal()}} project={project} projectId={room.id} workspaceEditMode={edit} onWorkspaceEditModeChange={setEdit}
      onAddNote={n=>write('add',n)} onUpdateNote={n=>write('edit',n)} onDeleteNote={point=>run(async()=>{
        merge(await rpc('delete',{room:id,point,revision:room.points.find(p=>p.id===point)?.revision}));
      },true)} onToggleEditor={()=>{}} mapStyleId={style} onMapStyleChange={setStyle} showBorderPanel={search} setShowBorderPanel={setSearch}
      borderGeoJSON={border} setBorderGeoJSON={setBorder} directMapPlacement allowPhotoImport={false}/>
    <ChromeFloatingToolbar style={glass} className="rounded-2xl! [&_button]:rounded-xl! !z-[var(--z-map-toolbar)] w-max max-w-[94%] flex-wrap justify-center text-sm">
      {notice}
      <div className="px-2">
        <strong className="block max-w-[44vw] truncate">{room.name}</strong>
        <div className="flex items-center gap-1 text-xs opacity-80"><span className={'h-2 w-2 rounded-full '+(live?'bg-[var(--room-accent)]':'bg-amber-500')}/>{live?'实时同步':'定时刷新'} · {room.online}/{room.capacity} 在线 · {room.points.length} 点</div>
      </div>
      <button disabled={busy} className={button+' flex items-center gap-1'} onClick={()=>void save(false)}><Download size={15}/>{busy?'处理中…':'保存到本地'}</button>
      {room.owner&&<ChromeActionButton themeColor={accent} onClick={()=>{setLink('');prepareLink(codeRef.current);shareDialog.current?.showModal()}}>分享房间</ChromeActionButton>}
      {room.owner&&<button className={secondary} disabled={busy} onClick={()=>dialog.current?.showModal()}>结束共享</button>}
    </ChromeFloatingToolbar>
    <dialog ref={shareDialog} style={glass} className={panel+' m-auto w-[min(24rem,92vw)] rounded-3xl p-3 backdrop:bg-black/30'}>
      <ChromeWindowHeader title={'分享房间 · '+room.name} onClose={()=>shareDialog.current?.close()}/>
      <p className="p-3 text-sm">链接包含房间码，获得链接的人可加入。请仅发送给受邀成员。</p>
      {link?<div className="grid gap-3"><input readOnly aria-label="邀请网址" value={link} onFocus={e=>e.target.select()} className="chrome-field w-full p-2 text-xs"/>
      <ChromeActionButton tone="primary" themeColor={accent} onClick={async()=>{try{await navigator.clipboard.writeText(link);shareDialog.current?.close();say('房间邀请链接已复制')}catch{shareDialog.current?.querySelector('input')?.select()}}}>复制邀请链接</ChromeActionButton></div>:
      <form className="grid gap-3" onSubmit={e=>{e.preventDefault();prepareLink(String(new FormData(e.currentTarget).get('code')))}}>
        <ChromeSearchField themeColor={accent} showLeadingIcon={false} name="code" required minLength={8} maxLength={64} placeholder="重新输入当前房间码"/>
        <ChromeActionButton type="submit" themeColor={accent} tone="primary">生成邀请链接</ChromeActionButton>
      </form>}
    </dialog>
    <dialog ref={copyDialog} style={glass} className={panel+' m-auto w-[min(22rem,90vw)] rounded-3xl p-6 backdrop:bg-black/30'}>
      <strong>其他成员的点位</strong>
      <p className="my-4 max-h-[40dvh] overflow-auto break-words whitespace-pre-wrap">{selected?.text}</p>
      <p className="mb-4 text-sm">另存为本地项目后即可编辑，修改仅保存在副本中。</p>
      <button className={secondary} onClick={()=>copyDialog.current?.close()}>取消</button>
      <button className={button} disabled={busy} onClick={()=>{copyDialog.current?.close();void run(copyPoint)}}>保存本地点位副本</button>
    </dialog>
    <dialog ref={dialog} style={glass} className={panel+' m-auto w-[min(22rem,90vw)] rounded-3xl bg-transparent p-6 backdrop:bg-black/30 backdrop:backdrop-blur-sm'}>
      <h2 className="text-lg font-bold">保存并结束共享？</h2>
      <p className="my-4 break-words text-sm leading-6">「{room.name}」当前有 {room.points.length} 个点位。将最新内容另存为带时间的本地项目，保留之前的副本。保存成功后，所有成员将停止访问。</p>
      <div className="flex justify-end gap-2"><button className={secondary} onClick={()=>dialog.current?.close()}>继续协作</button>
      <button className={button} disabled={busy} onClick={()=>{dialog.current?.close();void save(true)}}>保存并结束</button></div>
    </dialog>
  </div>
}

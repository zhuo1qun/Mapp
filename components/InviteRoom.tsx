import { ProjectNameWindow, type ProjectNameRequest } from './SubsetWindow';
import { useMessages } from '../utils/i18n';
import { ActionDialog } from './ui/ActionDialog';
import { ChromeTextField } from './ui/ChromeTextField';
import {ChromeWindow} from './ui/ChromeWindow';
import {ChromeSearchField} from './ui/ChromeSearchField';
import {ChromeActionButton} from './ui/ChromeActionButton';
import {ChromeWindowHeader} from './ui/ChromeWindowHeader';
import { WorkspaceToolbar, WorkspaceToolbarItem } from './ui/WorkspaceToolbar';
import {updateRoomRow} from '../utils/roomRows';
import { mapChromeContentStyle, MAP_CHROME_SURFACE_BORDER_CLASS } from '../utils/map/mapChromeStyle';
import { useChromeAppearance } from './ui/chromeAppearanceContext';
import { Copy, MapPin, Share2, Power, Users } from 'lucide-react';
import React, { useState } from 'react';
import type { Note } from '../types';
import { login, logout, roomConfigured } from '../features/room/roomClient';
import { projectOf, roomPermissions, type Room } from '../features/room/roomProject';
import { saveRoomCopy, archiveRoom, roomCopyName } from '../features/room/roomArchive';
import { useRoomSession } from '../features/room/useRoomSession';
import { MapView } from './MapView';
import type { Playground } from './Playground';

export default function InviteRoom({onEnded,invitation,restoring,onRestoreFailed,onEnter,sidebar,targetId,onBack,onSaveAsProject,initialMapStyle,...appearance}:React.ComponentProps<typeof Playground> & {onEnded:(message:string)=>void;invitation?:{id:string;code:string};restoring:boolean;onRestoreFailed:()=>void;onEnter:(id:string|null)=>void;sidebar:boolean;targetId?:string}){
  const msg = useMessages();
  const [inviteUsed,setInviteUsed]=useState(false);
  const invited=invitation && !inviteUsed;
  const [saveRequest, setSaveRequest] = useState<ProjectNameRequest | null>(null);
  const [modal,setModal]=useState<'share'|'copy'|'end'|null>(null);
  const dismiss=()=>setModal(null);
  const linkField=React.useRef<HTMLInputElement>(null);
  const [hidden,setHidden]=useState<Set<string>>(()=>new Set());
  const [existing,setExisting]=useState<Room|null>(null);
  const ending = React.useRef(false);
  const closing = React.useRef(false);
  function endView(roomId:string,message:string){
    if(ending.current)return;
    ending.current=true;
    updateRoomRow(roomId);
    dismiss();
    onEnded(message);
  }
  const [message,say]=useState('');
  const [pending, setPending] = useState(0);
  const busy = pending > 0;
  const { api, room, setRoom, merge, account, target, setTarget, live } = useRoomSession({
    targetId, restoring, onEnter, onRestoreFailed, say,
    onClosed: id => {
      if (!closing.current) endView(id, msg('管理员已结束共享，已保存的本地副本仍可使用'));
    }
  });
  const [editorOpen,setEditorOpen]=useState(false);
  const [edit,setEdit]=useState(true);
  const [style,setStyle]=useState(initialMapStyle);
  const [search,setSearch]=useState(false);
  const [border,setBorder]=useState<unknown>(null);
  async function run(task: () => Promise<void>, propagate = false) {
    say('');
    setPending(count => count + 1);
    try {
      await task();
    } catch (error) {
      say(error instanceof Error ? error.message : String(error));
      if (propagate) throw error;
    } finally {
      setPending(count => count - 1);
    }
  }
  const [selected,setSelected]=useState<Note|null>(null);
  const accent = appearance.themeColor;
  const chromeAppearance = useChromeAppearance();
  const glass = {
    ...mapChromeContentStyle(appearance.mapUiChromeOpacity,appearance.mapUiChromeBlurPx,chromeAppearance),
    '--room-accent': accent,
    borderColor: 'color-mix(in srgb, var(--room-accent) 28%, transparent)'
  };
  const panel = `${MAP_CHROME_SURFACE_BORDER_CLASS} shadow-xl map-chrome-content-${chromeAppearance}`;
  const notice=message&&<button role="status" onClick={()=>say('')} className="rounded-xl bg-zinc-500/10 p-3 text-left text-sm break-words max-w-full">{msg(message)} ×</button>;
  const project=React.useMemo(()=>{
    if(!room)return null;
    const view=projectOf(room);
    for(const note of view.notes) note.layerItemHidden=hidden.has(note.id);
    return view;
  },[room,hidden]);
  const { editable, pinOwned, known } = React.useMemo(() => roomPermissions(room), [room]);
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
      {!roomConfigured?<p>{msg("请先配置房间服务。")}</p>:pane==='进入房间'?<>
        {target&&<div className="flex justify-between gap-2 text-sm"><strong className="truncate">{target.name} {msg("· 协作")}</strong><ChromeActionButton themeColor={accent} onClick={()=>{updateRoomRow(target.id);setTarget(undefined)}}>{msg("移出列表")}</ChromeActionButton></div>}
      <form className="flex gap-2" onSubmit={e=>{e.preventDefault();const code=new FormData(e.currentTarget).get('code');void run(async()=>{
        const joined = await api.join(invited ? invitation.code : String(code), invited ? invitation.id : undefined, target?.id);
        setInviteUsed(true);
        setRoom(joined);
      })}}>{invited?<span className="self-center text-sm">{msg("你收到了 Mapp 协作房间邀请")}</span>:<ChromeSearchField keyboardAware themeColor={accent} showLeadingIcon={false} containerClassName="min-w-0 flex-1" autoFocus required name="code" placeholder={msg("输入房间码")}/>}<ChromeActionButton themeColor={accent} disabled={busy} type="submit" tone="primary" className="shrink-0">{msg("加入")}</ChromeActionButton></form>
        <div className="flex flex-col items-start gap-2">
          {account?<ChromeActionButton themeColor={accent} disabled={busy} tone="field" title={account} onClick={()=>void run(logout)}>{msg("退出登录")}</ChromeActionButton>:
            <ChromeActionButton themeColor={accent} disabled={busy} tone="field" onClick={()=>navigate('管理员登录')}>{msg("管理员登录")}</ChromeActionButton>}
          {account&&!target&&<ChromeActionButton themeColor={accent} disabled={busy} tone="field" onClick={()=>navigate('创建房间')}>{msg("创建房间")}</ChromeActionButton>}
        </div>
      </>:pane==='创建房间'?<>
        <form className="grid gap-3" onSubmit={e=>{e.preventDefault();const args=Object.fromEntries(new FormData(e.currentTarget));e.currentTarget.querySelector<HTMLInputElement>("input:focus")?.blur();void run(async()=>{
          const active=await api.mine();if(active){updateRoomRow(active.id,active);setExisting(active);return}
          setRoom(await api.create(args));
        })}}>
          <ChromeSearchField keyboardAware themeColor={accent} showLeadingIcon={false} containerClassName="min-w-0 flex-1"  required maxLength={80} name="name" placeholder={msg("新房间名称")}/>
          <ChromeSearchField keyboardAware themeColor={accent} showLeadingIcon={false} containerClassName="min-w-0 flex-1"  required minLength={8} maxLength={64} name="code" placeholder={msg("自定房间码，至少 8 位")}/>
          <label className="text-sm">{msg("同时在线上限（含管理员）")}<ChromeSearchField keyboardAware themeColor={accent} showLeadingIcon={false} containerClassName="min-w-0 flex-1"  name="limit" type="number" min={2} max={100} defaultValue={30} required/></label>
          <ChromeActionButton themeColor={accent} disabled={busy} type="submit" tone="primary">{msg("创建房间")}</ChromeActionButton>
        </form></>:<>
        {afterLogin==='创建房间'&&<p className="text-sm opacity-70">{msg("创建房间前，请先登录管理员账号。")}</p>}
        <form className="grid gap-3" onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);void run(async()=>{
          await login(String(data.get('email')), String(data.get('password')));
          if(!target){
            const active=await api.mine();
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
        {message&&<p role="status" className="break-words">{msg(message)}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <ChromeActionButton disabled={busy} onClick={dismissExisting}>{msg("取消")}</ChromeActionButton>
          <ChromeActionButton disabled={busy} tone="field" onClick={()=>{setRoom(existing);setExisting(null)}}>{msg("进入已有房间")}</ChromeActionButton>
          <ChromeActionButton disabled={busy} tone="primary" themeColor={accent} onClick={()=>void save(true,existing.id)}>{busy?msg("保存中…"):msg("保存并结束共享")}</ChromeActionButton></div></div>}
    </ChromeWindow></main>;

  async function copyPoint() {
    if (!room || !selected) throw Error(msg('点位已移除'));
    const copy = await saveRoomCopy(room, onSaveAsProject, room.name + ' · ' + msg('点位副本'), selected.id);
    say(msg('已保存') + ' · ' + copy.name + ' · ' + msg('请返回首页打开副本编辑'));
  }

  function save(close: boolean, previousRoomId?: string, name?: string) {
    return run(async () => {
      const id = previousRoomId ?? room?.id;
      if (!id) return;
      if (close) closing.current = true;
      try {
        const { copy, closeError } = await archiveRoom(api, id, onSaveAsProject, close, name);
        const receipt = msg('已保存') + ' · ' + copy.name + ' · ' + copy.notes.length + ' ' + msg('个点位');
        if (closeError !== null) {
          say(receipt + ' · ' + msg('未确认关闭，请检查房间状态。') + closeError);
        } else if (!close) {
          say(receipt + ' · ' + msg('共享继续'));
        } else if (previousRoomId) {
          updateRoomRow(id);
          setExisting(null);
          say(receipt + ' · ' + msg('共享已结束。可继续创建新房间。'));
        } else {
          endView(id, receipt + ' · ' + msg('共享已结束'));
          return;
        }
      } finally {
        if (close) closing.current = false;
      }
    }, !close);
  }

  const code=room.owner ? room.inviteCode || '' : '';
  const link=code ? new URL('/#'+new URLSearchParams({'mapp-room':room.id,code}),location.origin).href : '';
  const common={themeColor:accent,surfaceStyle:glass,onCancel:dismiss,busy};
  async function copyInvite(){
    try{await navigator.clipboard.writeText(link);dismiss();say(msg("房间邀请链接已复制"))}
    catch{linkField.current?.focus();linkField.current?.select()}
  }
  return <div className={"room-workspace relative h-full overflow-hidden"+(targetId?" from-project-list":"")}>
    <MapView {...appearance} roomPointList onRoomVisibility={setHidden} isWorkspaceSidebarOpen={sidebar} isUIVisible={!sidebar} isOwnPin={pinOwned} canEditNote={editable} onEditDenied={note=>{if(!known(note)){say(msg("服务器未返回点位归属，请更新房间权限函数"));return}setSelected(note);setModal('copy')}} project={project} workspaceEditMode={edit} onWorkspaceEditModeChange={setEdit}
      onAddNote={note => run(async () => merge(await api.write(room, 'add', note)), true)}
      onUpdateNote={note => run(async () => merge(await api.write(room, 'edit', note)), true)}
      onDeleteNote={point => run(async () => merge(await api.remove(room, point)), true)}
      onToggleEditor={setEditorOpen} mapStyleId={style} onMapStyleChange={setStyle} showBorderPanel={search} setShowBorderPanel={setSearch}
      borderGeoJSON={border} setBorderGeoJSON={setBorder} directMapPlacement allowPhotoImport={true}/>
    <WorkspaceToolbar visible={!sidebar && !editorOpen}
      opacity={appearance.mapUiChromeOpacity} blur={appearance.mapUiChromeBlurPx}
      status={<div className="min-w-0 max-w-[48vw] whitespace-normal text-sm">
      {notice}
      <div className="min-w-0 px-2">
        <strong className="block max-w-[44vw] truncate">{room.name}</strong>
        <div className="flex items-center gap-2 whitespace-nowrap text-xs tabular-nums opacity-80">
          <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" style={live ? { backgroundColor: accent } : undefined}>
            <span className="sr-only">{live ? msg("实时同步") : msg("定时刷新")}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <Users size={12} aria-hidden />
            <span className="sr-only">{msg("在线人数")}</span>
            {room.online}/{room.capacity}
          </span>
          <span className="inline-flex items-center gap-1">
            <MapPin size={12} aria-hidden />
            {room.points.filter(point => !hidden.has(point.id)).length} / {room.points.length}
            <span className="sr-only">{msg("个点位")}</span>
          </span>
        </div>
      </div>
      </div>}>
      <WorkspaceToolbarItem icon={Copy} primary themeColor={accent} disabled={busy}
        label={busy ? msg("处理中…") : msg("另存为项目")}
        onClick={() => setSaveRequest({
          initialName: roomCopyName(room.name),
          showError: true,
          submit: name => save(false, undefined, name)
        })} />
      {room.owner&&<WorkspaceToolbarItem icon={Share2} themeColor={accent} disabled={busy}
        label={msg("分享房间")} onClick={()=>setModal('share')} />}
      {room.owner&&<WorkspaceToolbarItem icon={Power} themeColor={accent} disabled={busy}
        label={msg("结束共享")} onClick={()=>setModal('end')} />}
    </WorkspaceToolbar>
    <ProjectNameWindow themeColor={accent} surface={glass} request={saveRequest} onRequest={setSaveRequest} />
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

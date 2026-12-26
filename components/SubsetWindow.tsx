import { useMessages } from '../utils/i18n';
import React, {useEffect, useState} from 'react';
import type {Note} from '../types';
import {saveUserProject} from '../utils/persistence/storage';
import {ChromeWindow} from './ui/ChromeWindow';
import {ChromeWindowHeader} from './ui/ChromeWindowHeader';
import {ChromeSearchField} from './ui/ChromeSearchField';
import {ChromeActionButton} from './ui/ChromeActionButton';

export function SubsetWindow({themeColor,surface}:{themeColor:string;surface?:React.CSSProperties}) {
  const msg = useMessages();
  const [notes,setNotes]=useState<Note[]>([]);
  const [name,setName]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    const open=(event:Event)=>{
      const points=(event as CustomEvent<Note[]>).detail;
      if(!points.length)return;
      setNotes(points);
      setName('筛选结果 · '+points.length+' 个点位');
      setError('');
    };
    window.addEventListener('mapp:save-subset',open);
    return ()=>window.removeEventListener('mapp:save-subset',open);
  },[]);
  const close=()=>{if(!busy)setNotes([])};
  async function save(event:React.FormEvent){
    event.preventDefault();
    if(busy||!name.trim()||!notes.length)return;
    setBusy(true);
    try{
      await saveUserProject({id:'project_'+crypto.randomUUID(),name:name.trim(),type:'map',createdAt:Date.now(),projectKind:'mapping',notes:notes.map(n=>({
        ...n,id:'note_'+crypto.randomUUID(),revision:1,layerItemHidden:false,groupId:undefined,groupName:undefined,groupIds:[],groupNames:[],noteGroupId:undefined
      }))});
      window.dispatchEvent(new Event('mapp:subset-saved'));
      setNotes([]);
    }catch{setError('保存失败，请检查本地存储空间后重试。')}
    finally{setBusy(false)}
  }
  return <ChromeWindow open={notes.length>0} onClose={close} backdropLabel={msg("关闭另存为项目")} placement="center" compactBehavior="none" presenceKind="dialog" role="dialog" aria-modal="true" aria-label={msg("另存为项目")} style={surface}
    className="flex w-[calc(100vw-1.5rem)] max-h-[min(85dvh,85vh)] min-w-0 max-w-md flex-col sm:w-[min(32rem,calc(100vw-2rem))] sm:max-w-lg">
    <ChromeWindowHeader title={msg("另存为项目")} onClose={close}/>
    <form className="grid gap-3 overflow-y-auto px-3 pt-2 pb-3" onSubmit={save}>
      <ChromeSearchField themeColor={themeColor} autoFocus showLeadingIcon={false} aria-label={msg("项目名称")} placeholder={msg("输入名称")} value={name} onFocus={e=>e.currentTarget.select()} onChange={e=>setName(e.target.value)} disabled={busy}/>
      {error&&<p role="alert" className="text-xs text-red-500">{error}</p>}
      <div className="flex gap-2">
        <ChromeActionButton className="chrome-field flex-1" disabled={busy} onClick={close}>{msg("取消")}</ChromeActionButton>
        <ChromeActionButton type="submit" themeColor={themeColor} tone="primary" className="flex-1" disabled={busy||!name.trim()}>{busy?msg("保存中…"):msg("保存")}</ChromeActionButton>
      </div>
    </form>
  </ChromeWindow>;
}

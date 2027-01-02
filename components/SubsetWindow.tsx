import type { SubsetRequest } from '../utils/ui/saveSubset';
import { useI18n, useMessages } from '../utils/i18n';
import React, {useEffect, useState} from 'react';
import type { Project } from '../types';
import {ChromeWindow} from './ui/ChromeWindow';
import {ChromeWindowHeader} from './ui/ChromeWindowHeader';
import {ChromeSearchField} from './ui/ChromeSearchField';
import {ChromeActionButton} from './ui/ChromeActionButton';

export type ProjectNameRequest = {
  create?: boolean;
  showError?: boolean;
  initialName: string;
  submit: (name: string) => Promise<void>;
};

type Props = {
  themeColor: string;
  surface?: React.CSSProperties;
  request: ProjectNameRequest | null;
  onRequest: (request: ProjectNameRequest | null) => void;
};

export function SubsetWindow({themeColor, surface, request, onRequest, saveNewProject}: Props & { saveNewProject: (project: Project) => Promise<string> }) {
  const { t } = useI18n();
  useEffect(() => {
    const open = (event: Event) => {
      const { notes } = (event as CustomEvent<SubsetRequest>).detail;
      const title = t('已选点位', 'Selected points');
      if (!notes.length) return;
      onRequest({
        initialName: title + ' · ' + notes.length + t(' 个点位', notes.length === 1 ? ' point' : ' points'),
        submit: async name => {
          await saveNewProject({
            id: 'project_' + crypto.randomUUID(), name, type: 'map', createdAt: Date.now(), projectKind: 'mapping',
            notes: notes.map(n => ({
              ...n, id: 'note_' + crypto.randomUUID(), revision: 1, layerItemHidden: false,
              groupId: undefined, groupName: undefined, groupIds: [], groupNames: [], noteGroupId: undefined
            }))
          });
        }
      });
    };
    window.addEventListener('mapp:save-subset', open);
    return () => window.removeEventListener('mapp:save-subset', open);
  }, [onRequest, saveNewProject, t]);

  return <ProjectNameWindow themeColor={themeColor} surface={surface} request={request} onRequest={onRequest} />;
}

export function ProjectNameWindow({themeColor, surface, request, onRequest}: Props) {
  const msg = useMessages();
  const [name,setName]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  useEffect(() => {
    if (request) {
      setName(request.initialName);
      setError('');
    }
  }, [request]);

  const close = () => { if (!busy) onRequest(null); };
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !name.trim() || !request) return;
    setBusy(true);
    try {
      await request.submit(name.trim());
      onRequest(null);
    } catch (cause) {
      setError(request.showError && cause instanceof Error ? cause.message : '保存失败，请检查本地存储空间后重试。');
    } finally {
      setBusy(false);
    }
  }
  const title = request?.create ? msg("新建项目") : msg("另存为项目");
  return <ChromeWindow open={!!request} onClose={close} backdropLabel={request?.create ? msg("关闭新建项目") : msg("关闭另存为项目")} placement="center" compactBehavior="none" presenceKind="dialog" role="dialog" aria-modal="true" aria-label={title} style={surface}
    className="flex w-[calc(100vw-1.5rem)] max-h-[min(85dvh,85vh)] min-w-0 max-w-md flex-col sm:w-[min(32rem,calc(100vw-2rem))] sm:max-w-lg">
    <ChromeWindowHeader title={title} onClose={close}/>
    <form className="grid gap-3 overflow-y-auto px-3 pt-2 pb-3" onSubmit={save}>
      <ChromeSearchField themeColor={themeColor} keyboardAware autoFocus showLeadingIcon={false} aria-label={msg("项目名称")} placeholder={msg("输入名称")} value={name} onFocus={e=>e.currentTarget.select()} onChange={e=>setName(e.target.value)} disabled={busy}/>
      {error&&<p role="alert" className="text-xs text-red-500">{error}</p>}
      <div className="flex gap-2">
        <ChromeActionButton tone="field" className="flex-1" disabled={busy} onClick={close}>{msg("取消")}</ChromeActionButton>
        <ChromeActionButton type="submit" themeColor={themeColor} tone="primary" className="flex-1" disabled={busy||!name.trim()}>{busy?msg("保存中…"):request?.create ? msg("创建") : msg("保存")}</ChromeActionButton>
      </div>
    </form>
  </ChromeWindow>;
}

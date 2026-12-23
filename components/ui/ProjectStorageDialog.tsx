import React, { useSyncExternalStore } from 'react';
import {
  deferStoragePrompt, requestPersistentProjectStorage, storagePromptSnapshot, subscribeStoragePrompt
} from '../../utils/permissions/projectStorage';
import { ActionDialog } from './ActionDialog';

export function ProjectStorageDialog(props: { themeColor: string; surfaceStyle: React.CSSProperties }) {
  const state = useSyncExternalStore(subscribeStoragePrompt, storagePromptSnapshot);
  if (state === 'hidden') return null;
  const declined = state === 'declined';
  const waiting = state === 'requesting';
  return (
    <ActionDialog {...props}
      title={declined ? '浏览器未开启持久存储' : '为本机项目开启持久存储？'}
      cancelLabel={declined || waiting ? undefined : '稍后再说'}
      confirmLabel={declined ? '知道了' : waiting ? '申请中…' : '申请开启'}
      busy={waiting}
      onCancel={deferStoragePrompt}
      onConfirm={declined ? deferStoragePrompt : () => void requestPersistentProjectStorage()}>
      <p>项目已保存在此浏览器中。{declined
        ? '你可以继续编辑，建议定期导出备份。'
        : '开启后，设备空间不足时，浏览器会尽量保留项目和图片。清除网站数据仍会删除本地内容。'}</p>
      <p>可随时在「资源与权限」中{declined ? '重新申请' : '申请开启'}。</p>
    </ActionDialog>
  );
}

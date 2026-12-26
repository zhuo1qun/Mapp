import { useMessages } from '../../utils/i18n';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActionDialog } from './ActionDialog';
import type { DownloadRequest } from '../../utils/resources/downloadRequest';

export function useDownloadConfirmation(active: boolean) {
  const [request, setRequest] = useState<DownloadRequest | null>(null);
  const resolve = useRef<((accept: boolean) => void) | null>(null);
  const enabled = useRef(active);
  const finish = useCallback((accept: boolean) => {
    resolve.current?.(accept);
    resolve.current = null;
    setRequest(null);
  }, []);
  useEffect(() => {
    enabled.current = active;
    if (!active) finish(false);
    return () => {
      enabled.current = false;
      resolve.current?.(false);
      resolve.current = null;
    };
  }, [active, finish]);
  const ask = useCallback((next: DownloadRequest) => new Promise<boolean>(done => {
    if (!enabled.current || resolve.current) return done(false);
    resolve.current = done;
    setRequest(next);
  }), []);
  return { request, ask, finish };
}

export function DownloadDialog({ request, finish, themeColor, surfaceStyle }: {
  request: DownloadRequest;
  finish: (accept: boolean) => void;
  themeColor: string;
  surfaceStyle: React.CSSProperties;
}) {
  const msg = useMessages();
  return (
    <ActionDialog themeColor={themeColor} surfaceStyle={surfaceStyle}
      title={`下载${request.feature}组件？`} cancelLabel={msg("取消")} confirmLabel={msg("下载并继续")}
      onCancel={() => finish(false)} onConfirm={() => finish(true)}>
      <p>{msg("需要下载")}{request.names.join('和')}{msg("，共约")} <strong>{(request.bytes / 1e6).toFixed(1)} MB</strong>。</p>
      <p>{request.detail}{msg("组件会尽量保存在此浏览器中，清理缓存后需重新下载。")}</p>
    </ActionDialog>
  );
}

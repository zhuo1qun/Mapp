import { requestPersistentProjectStorage } from '../../utils/permissions/projectStorage';
import { useEffect, useState } from 'react';
import {
  readDeviceOrientationPermission,
  requestDeviceOrientationPermission,
  subscribeDeviceOrientationPermission
} from '../../utils/permissions/deviceOrientation';

export type PermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported' | 'unknown';
type LocationAvailability = 'unknown' | 'checking' | 'available' | 'unavailable';

export function usePanelPermissions() {
  const [permissions, setPermissions] = useState<Record<string, PermissionState>>({
    location: 'unknown', orientation: readDeviceOrientationPermission(), camera: 'unknown', clipboard: 'unknown', storage: 'unknown'
  });
  const [storageText, setStorageText] = useState('正在读取…');
  const [locationAvailability, setLocationAvailability] = useState<LocationAvailability>('unknown');

  const setPermission = (id: string, state: PermissionState) => setPermissions((current) => ({ ...current, [id]: state }));

  useEffect(() => {
    let active = true;
    const permissionStatuses: PermissionStatus[] = [];
    const query = async (id: string, name: PermissionName) => {
      if (!navigator.permissions?.query) return setPermission(id, 'unknown');
      try {
        const result = await navigator.permissions.query({ name });
        if (active) {
          setPermission(id, result.state as PermissionState);
          result.onchange = () => {
            if (!active) return;
            setPermission(id, result.state);
            if (id === 'location') setLocationAvailability('unknown');
          };
          permissionStatuses.push(result);
        }
      } catch {
        if (active) setPermission(id, 'unknown');
      }
    };
    if (navigator.geolocation) void query('location', 'geolocation');
    else setPermission('location', 'unsupported');
    if (navigator.mediaDevices?.getUserMedia) void query('camera', 'camera' as PermissionName);
    else setPermission('camera', 'unsupported');
    if (navigator.clipboard?.read) void query('clipboard', 'clipboard-read' as PermissionName);
    else setPermission('clipboard', 'unsupported');
    setPermission('orientation', readDeviceOrientationPermission());
    const unsubscribeOrientation = subscribeDeviceOrientationPermission((state) => {
      if (active) setPermission('orientation', state);
    });
    void (async () => {
      const storage = navigator.storage;
      if (!storage?.persist) {
        setPermission('storage', 'unsupported');
        setStorageText('浏览器不支持申请持久存储');
        return;
      }
      const [estimate, persisted] = await Promise.all([
        storage.estimate?.().catch(() => null),
        storage.persisted?.().catch(() => false)
      ]);
      if (!active) return;
      setPermission('storage', persisted ? 'granted' : 'prompt');
      const used = (estimate?.usage || 0) / 1024 / 1024;
      const quota = (estimate?.quota || 0) / 1024 / 1024;
      const capacity = estimate ? `${used.toFixed(1)} MB / ${quota.toFixed(0)} MB` : '无法查询容量';
      setStorageText(`${capacity}，${persisted ? '已开启' : '点击申请，降低本地数据被清理的风险'}`);
    })().catch(() => {
      if (active) setStorageText('无法查询存储状态');
    });
    return () => {
      active = false;
      permissionStatuses.forEach((status) => { status.onchange = null; });
      unsubscribeOrientation();
    };
  }, []);

  const requestPermission = async (id: string) => {
    try {
      if (id === 'location') {
        setLocationAvailability('checking');
        await new Promise<void>((resolve, reject) => navigator.geolocation.getCurrentPosition(() => resolve(), reject, { enableHighAccuracy: false, maximumAge: 600000, timeout: 10000 }));
        setPermission(id, 'granted');
        setLocationAvailability('available');
      } else if (id === 'orientation') {
        setPermission(id, await requestDeviceOrientationPermission());
      } else if (id === 'camera') {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        stream.getTracks().forEach((track) => track.stop());
        setPermission(id, 'granted');
      } else if (id === 'clipboard') {
        await navigator.clipboard.read();
        setPermission(id, 'granted');
      } else if (id === 'storage') {
        const granted = await requestPersistentProjectStorage();
        setPermission(id, granted ? 'granted' : 'denied');
        setStorageText(text => text.split('，')[0] + (granted ? '，已开启' : '，浏览器未批准，可稍后重试'));
      }
    } catch (error) {
      if (id === 'location') {
        const geoError = error as GeolocationPositionError;
        if (geoError?.code === 1) setPermission(id, 'denied');
        else setPermission(id, 'unknown');
        setLocationAvailability('unavailable');
      } else {
        setPermission(id, error instanceof DOMException && error.name === 'NotAllowedError' ? 'denied' : 'unknown');
      }
    }
  };

  return { permissions, storageText, locationAvailability, requestPermission };
}

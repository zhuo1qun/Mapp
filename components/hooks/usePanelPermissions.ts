import { useI18n } from '../../utils/i18n';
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
  const { t } = useI18n();
  const [capacity, setCapacity] = useState<string | null>(null);
  const [storageError, setStorageError] = useState(false);
  const storageHint = permissions.storage === 'granted'
    ? t('已开启', 'Enabled')
    : permissions.storage === 'denied'
      ? t('浏览器未批准，可稍后重试', 'Request denied. Try again later.')
      : t('点击申请，降低本地数据被清理的风险', 'Request persistence to reduce the risk of losing local data.');
  const storageText = permissions.storage === 'unsupported'
    ? t('浏览器不支持申请持久存储', 'This browser does not support persistent storage.')
    : storageError ? t('无法查询存储状态', 'Storage status unavailable')
      : capacity === null ? t('正在读取…', 'Checking…')
        : [capacity || t('无法查询容量', 'Storage estimate unavailable'), storageHint].join(' · ');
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
      setCapacity(estimate ? `${used.toFixed(1)} MB / ${quota.toFixed(0)} MB` : '');
    })().catch(() => {
      if (active) setStorageError(true);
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
        setStorageError(false);
        setCapacity(value => value ?? '');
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

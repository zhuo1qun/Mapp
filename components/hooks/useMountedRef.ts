import { useLayoutEffect, useRef } from 'react';

/** 忽略视图卸载后才返回的定位、剪贴板或媒体加载结果。 */
export function useMountedRef() {
  const mounted = useRef(true);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  return mounted;
}

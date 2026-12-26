import { useEffect, useState } from 'react';
import { get, set } from 'idb-keyval';
import {
  DEFAULT_MAP_UI_CHROME_OPACITY,
  DEFAULT_MAP_UI_CHROME_OPACITY_BOTTOM,
  DEFAULT_MAP_UI_CHROME_BLUR_PX
} from '../map/mapChromeStyle';

export function useAppearancePreferences(setThemeColor: (color: string) => void) {
  const [mapUiChromeOpacity, setMapUiChromeOpacity] = useState(DEFAULT_MAP_UI_CHROME_OPACITY);
  const [mapUiChromeOpacityBottom, setMapUiChromeOpacityBottom] = useState(
    DEFAULT_MAP_UI_CHROME_OPACITY_BOTTOM
  );
  const [mapUiChromeBlurPx, setMapUiChromeBlurPx] = useState(DEFAULT_MAP_UI_CHROME_BLUR_PX);
  const [uiDarkMode, setUiDarkMode] = useState(false);

  function applyTheme(color: string) {
    setThemeColor(color);
    const darkHex = '#' + [1, 3, 5].map(i =>
      Math.floor(parseInt(color.slice(i, i + 2), 16) * 0.9).toString(16).padStart(2, '0')
    ).join('').toUpperCase();
    document.documentElement.style.setProperty('--theme-color', color);
    document.documentElement.style.setProperty('--theme-color-dark', darkHex);
    return darkHex;
  }

  useEffect(() => {
    let active = true;
    void get<string>('mapp-theme-color').then(color => color ?? get<string>('app-theme-color')).then(color => {
      if (active && color && /^#[0-9a-f]{6}$/i.test(color)) applyTheme(color);
    }).catch(error => console.warn('Could not load theme', error));
    return () => { active = false; };
  }, [setThemeColor]);

  const handleThemeColorChange = async (color: string) => {
    const darkHex = applyTheme(color);
    await set('mapp-theme-color', color);
    await set('mapp-theme-color-dark', darkHex);
  };

  useEffect(() => {
    const loadMapUiChrome = async () => {
      try {
        const savedOpacity = await get<number>('mapp-map-ui-chrome-opacity');
        if (typeof savedOpacity === 'number' && !Number.isNaN(savedOpacity)) {
          setMapUiChromeOpacity(Math.min(1, Math.max(0.15, savedOpacity)));
        }
        const savedOpacityBottom = await get<number>('mapp-map-ui-chrome-opacity-bottom');
        if (typeof savedOpacityBottom === 'number' && !Number.isNaN(savedOpacityBottom)) {
          setMapUiChromeOpacityBottom(Math.min(1, Math.max(0.15, savedOpacityBottom)));
        } else if (typeof savedOpacity === 'number' && !Number.isNaN(savedOpacity)) {
          // 旧版本只有一个透明度；首次升级保持上下相同，避免材质突然变化。
          setMapUiChromeOpacityBottom(Math.min(1, Math.max(0.15, savedOpacity)));
        }
        const savedBlur = await get<number>('mapp-map-ui-chrome-blur-px');
        if (typeof savedBlur === 'number' && !Number.isNaN(savedBlur)) {
          setMapUiChromeBlurPx(Math.min(48, Math.max(0, Math.round(savedBlur))));
        }
        const savedDark = await get<boolean>('mapp-ui-dark-mode');
        if (typeof savedDark === 'boolean') {
          setUiDarkMode(savedDark);
        }
      } catch (err) {
        console.error('Failed to load map UI chrome settings', err);
      }
    };
    loadMapUiChrome();
  }, []);

  const handleMapUiChromeOpacityChange = async (opacity: number) => {
    const o = Math.min(1, Math.max(0.15, opacity));
    setMapUiChromeOpacity(o);
    await set('mapp-map-ui-chrome-opacity', o);
  };

  const handleMapUiChromeOpacityBottomChange = async (opacity: number) => {
    const o = Math.min(1, Math.max(0.15, opacity));
    setMapUiChromeOpacityBottom(o);
    await set('mapp-map-ui-chrome-opacity-bottom', o);
  };

  const handleMapUiChromeBlurPxChange = async (blurPx: number) => {
    const b = Math.min(48, Math.max(0, Math.round(blurPx)));
    setMapUiChromeBlurPx(b);
    await set('mapp-map-ui-chrome-blur-px', b);
  };

  const handleUiDarkModeChange = async (dark: boolean) => {
    setUiDarkMode(dark);
    await set('mapp-ui-dark-mode', dark);
  };

  return {
    mapUiChromeOpacity, mapUiChromeOpacityBottom, mapUiChromeBlurPx, uiDarkMode,
    handleThemeColorChange, handleMapUiChromeOpacityChange, handleMapUiChromeOpacityBottomChange,
    handleMapUiChromeBlurPxChange, handleUiDarkModeChange
  };
}

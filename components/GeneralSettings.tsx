import { display } from '../utils/preferences/viewDisplay';
import { SettingsToggleSwitch } from './ui/SettingsToggleSwitch';
import { useSyncExternalStore } from 'react';
import { useI18n } from '../utils/i18n';
import { getPreferences, setLanguage, setMotion, subscribePreferences } from '../utils/preferences/store';
import { ChromeSegmentedControl } from './ui/ChromeSegmentedControl';

export function GeneralSettings({ themeColor }: { themeColor: string }) {
  const [retainSelection, setRetainSelection] = display.retainSelection.useValue();
  const { language, motion } = useSyncExternalStore(subscribePreferences, getPreferences);
  const { t, msg } = useI18n();
  const system = t('跟随系统', 'System');
  const languageLabel = t('界面语言', 'Language');
  const motionLabel = t('动画效果', 'Motion');

  return (
    <section aria-label={t('常规设置', 'General settings')} className="mb-3 grid gap-3 border-b border-gray-400/20 pb-3">
      <div className="settings-detail-heading">{msg("界面")}</div>
      <div className="grid gap-1.5">
        <span className="text-xs font-medium text-gray-600">{languageLabel}</span>
        <ChromeSegmentedControl
          aria-label={languageLabel}
          value={language}
          onChange={setLanguage}
          options={[
            { id: 'system', label: system },
            { id: 'zh-CN', label: <span lang="zh-CN">简体中文</span> },
            { id: 'en', label: <span lang="en">English</span> }
          ]}
        />
      </div>
      <div className="grid gap-1.5">
        <span className="text-xs font-medium text-gray-600">{motionLabel}</span>
        <ChromeSegmentedControl
          aria-label={motionLabel}
          value={motion}
          onChange={setMotion}
          options={[
            { id: 'system', label: system },
            { id: 'reduce', label: t('减少动画', 'Reduced') },
            { id: 'full', label: t('完整动画', 'Full') }
          ]}
        />
      </div>
      <SettingsToggleSwitch label={t('切换视图时保留选中', 'Keep selection across views')}
        themeColor={themeColor} checked={retainSelection} onChange={setRetainSelection} />
    </section>
  );
}

import { display } from '../../utils/preferences/viewDisplay';
import { useMessages } from '../../utils/i18n';
import { SettingsToggleSwitch } from '../ui/SettingsToggleSwitch';

export function BoardDisplaySettings({ themeColor }: { themeColor: string }) {
  const msg = useMessages();
  const [visible, setVisible] = display.boardMedia.useValue();
  return <div className="grid gap-3">
    <div className="settings-detail-heading">{msg('显示')}</div>
    <SettingsToggleSwitch label={msg('显示媒体')} checked={visible} onChange={setVisible} themeColor={themeColor} />
  </div>;
}

import { useMapDisplayControls } from '../hooks/useMapDisplayControls';
import { useMessages } from '../../utils/i18n';
import { HelpHint } from '../ui/HelpHint';
import { SettingsCompactSlider } from '../ui/SettingsCompactSlider';
import { SettingsToggleSwitch } from '../ui/SettingsToggleSwitch';

export function MapDisplaySettings({ themeColor }: { themeColor: string }) {
  const msg = useMessages();
  const m = useMapDisplayControls();
  const size = (label: string, hint: string, value: number, onChange: (n: number) => void) => (
    <SettingsCompactSlider label={label} hint={<HelpHint>{hint}</HelpHint>} themeColor={themeColor}
      value={value} min={0.5} max={2} step={0.1} onChange={onChange}
      formatValue={v => v.toFixed(1) + 'x'} minCaption="0.5x" maxCaption="2.0x" />
  );
  return <>
    <div className="settings-detail-heading">{msg('显示')}</div>
    <SettingsToggleSwitch label={msg('显示标签')} checked={m.showTextLabels} onChange={m.setShowTextLabels} themeColor={themeColor} />
    <SettingsToggleSwitch label={msg('显示媒体')} checked={m.showMapMedia} onChange={m.setShowMapMedia} themeColor={themeColor} />
    <SettingsToggleSwitch label={msg('显示比例尺')} checked={m.showMapScale} onChange={m.setShowMapScale} themeColor={themeColor} />
    <div className="settings-detail-heading">{msg('尺寸与聚合')}</div>
    {size(msg('图钉大小'), msg('调整文字和表情图钉的大小。'), m.pinSize, m.setPinSize)}
    {m.showTextLabels && size(msg('标签大小'), msg('缩放地图上便签标题等文字标签的整体字号与占用范围；与图钉大小相互独立。'), m.labelSize, m.setLabelSize)}
    {m.showMapMedia && size(msg('媒体大小'), msg('单独缩放地图上的媒体缩略图点位；不影响普通图钉、emoji 或文字标签。'), m.imageSize, m.setImageSize)}
    <SettingsCompactSlider label={msg('聚合距离')} themeColor={themeColor}
      hint={<HelpHint>{msg('两个便签在屏幕上的距离小于该像素阈值时，会合并显示为带数字的聚合标记；数值越大越容易聚成一团。')}</HelpHint>}
      value={m.clusterThreshold} min={1} max={100} step={5} onChange={m.setClusterThreshold}
      formatValue={v => v + 'px'} minCaption="1px" maxCaption="100px" />
  </>;
}

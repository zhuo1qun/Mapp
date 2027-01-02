import { ExpandableLabel } from './ExpandableLabel';
import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { mapChromeControlHoverBackground, mapChromeControlStyle } from '../../utils/map/mapChromeStyle';
import { useChromeAppearance } from './chromeAppearanceContext';
import { ChromeFloatingToolbar } from './ChromeFloatingToolbar';
import { ChromeActionButton } from './ChromeActionButton';
import { WorkspaceChromePresence } from './WorkspaceChromePresence';

type Props = {
  visible: boolean;
  opacity: number;
  blur: number;
  expanded?: boolean;
  showLabels?: boolean;
  containerRef?: React.Ref<HTMLDivElement>;
  status?: React.ReactNode;
  children: React.ReactNode;
};

export function WorkspaceToolbar({ visible, opacity, blur, expanded, showLabels, containerRef, status, children }: Props) {
  const appearance = useChromeAppearance();
  const style = {
    ...mapChromeControlStyle(opacity, blur, appearance),
    '--map-chrome-tab-hover-bg': mapChromeControlHoverBackground(opacity, appearance)
  };
  return (
    <WorkspaceChromePresence visible={visible} motion="slide-up"
      className={`ui-workspace-view-switcher fixed bottom-4 ui-workspace-center-x -translate-x-1/2 ${status ? 'z-[var(--z-map-toolbar)]' : 'z-[var(--z-workspace-tabs)]'}`}>
      <div ref={containerRef}>
        <ChromeFloatingToolbar placement="none" style={style}
          className="ui-workspace-bottom-bar rounded-2xl! p-1.5! justify-center gap-1!"
          data-allow-context-menu data-mobile-expanded={expanded} data-show-labels={showLabels || undefined} data-mapp-chrome-ui="">
          {status}
          {children}
        </ChromeFloatingToolbar>
      </div>
    </WorkspaceChromePresence>
  );
}

type ItemProps = {
  icon: LucideIcon;
  label: string;
  themeColor: string;
  selected?: boolean;
  primary?: boolean;
  disabled?: boolean;
  onClick: () => void;
};

export function WorkspaceToolbarItem({ icon: Icon, label, themeColor, selected, primary = selected, ...props }: ItemProps) {
  return (
    <ChromeActionButton {...props} aria-label={label} aria-pressed={selected} data-active={selected}
      themeColor={themeColor} tone={primary ? 'primary' : 'quiet'} size="toolbar">
      <Icon size={20} aria-hidden />
      <ExpandableLabel variant="tab">{label}</ExpandableLabel>
    </ChromeActionButton>
  );
}

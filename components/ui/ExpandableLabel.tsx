import type { ReactNode } from 'react';

type Props = {
  children: ReactNode;
  variant?: 'icon' | 'tab' | 'pill';
  expanded?: boolean;
};

export function ExpandableLabel({ children, variant = 'icon', expanded = false }: Props) {
  if (variant === 'pill') {
    return (
      <span className={`note-editor-add-pill-label${expanded ? ' is-expanded' : ''}`}>
        <span className="note-editor-add-pill-label-clip">
          <span className="note-editor-add-pill-label-text">{children}</span>
        </span>
      </span>
    );
  }
  return <span className={variant === 'tab' ? 'ui-workspace-view-tab-label' : 'ui-chrome-icon-button-label'}>{children}</span>;
}

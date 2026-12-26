import { useMessages } from '../../utils/i18n';
import React from 'react';
import { X } from 'lucide-react';
import { chromePanelGhostIconButtonClass } from './chromePanelIconButton';

type ChromeWindowHeaderProps = {
  title: React.ReactNode;
  titleId?: string;
  onClose?: () => void;
  closeLabel?: string;
  className?: string;
  trailing?: React.ReactNode;
};

/**
 * 所有常规窗口共用的轻量标题栏。
 * 保持标题栏在相邻滚动区的分段按钮上方，避免滚动后点击关闭误触选项。
 */
export const ChromeWindowHeader: React.FC<ChromeWindowHeaderProps> = ({
  title,
  titleId,
  onClose,
  closeLabel,
  className = '',
  trailing
}) => {
  const msg = useMessages();
  return (
    <div className={`relative z-10 flex shrink-0 items-center justify-between gap-2 px-3 pt-2.5 ${className}`.trim()}>
      <h2 id={titleId} className="min-w-0 text-xs font-medium text-gray-500">
        {title}
      </h2>
      <div className="flex shrink-0 items-center gap-1">
        {trailing}
        {onClose ? (
          <button type="button" onClick={onClose} className={chromePanelGhostIconButtonClass} aria-label={closeLabel ?? msg('关闭')}>
            <X size={16} aria-hidden />
          </button>
        ) : null}
      </div>
    </div>
  );
};

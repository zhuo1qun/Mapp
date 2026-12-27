import React from 'react';

export type ChromeActionButtonTone = 'primary' | 'quiet' | 'danger' | 'field';

export type ChromeActionButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  themeColor?: string;
  size?: 'default' | 'toolbar';
  tone?: ChromeActionButtonTone;
};

/** 主操作、次操作和危险操作共用的按钮状态；颜色仍由 Chrome 主题容器接管。 */
export const ChromeActionButton: React.FC<ChromeActionButtonProps> = ({
  themeColor,
  size = 'default',
  tone = 'quiet',
  className = '',
  style,
  type = 'button',
  children,
  title,
  ...props
}) => {
  const toneClass =
    tone === 'field' ? 'chrome-field text-gray-700' :
    tone === 'primary'
      ? 'bg-[var(--chrome-action-color)] text-theme-chrome-fg shadow-sm hover:opacity-90'
      : tone === 'danger'
        ? 'bg-red-500/12 text-red-600 hover:bg-red-500/18'
        : size === 'toolbar' ? 'ui-map-chrome-view-switcher-tab text-inherit' : 'text-gray-600 hover:bg-gray-100';
  const dimensions = tone === 'field'
    ? 'h-8 min-w-0 gap-1.5 rounded-lg px-2 text-xs font-medium'
    : size === 'toolbar'
    ? 'rounded-xl px-3 py-2 text-sm font-bold'
    : 'gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold';
  return (
    <button
      type={type}
      data-tooltip={title}
      className={`inline-flex items-center justify-center border-0 ${dimensions} transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${toneClass} ${className}`.trim()}
      style={{
        ...(themeColor ? ({ ['--chrome-action-color' as string]: themeColor } as React.CSSProperties) : null),
        ...style
      }}
      {...props}
    >
      {children}
    </button>
  );
};

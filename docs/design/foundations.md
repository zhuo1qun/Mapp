# Mapp 基础样式

2026-12-25 核对。以下值来自组件默认类和样式函数。实际显示还受调用方覆盖、断点和用户设置影响。组件选择见[组件规范](components.md)。

## 主题与玻璃表面

- 从 [chromeAppearanceContext](../../components/ui/chromeAppearanceContext.tsx) 读取当前外观。检查 [mapChromeStyle](../../utils/map/mapChromeStyle.ts) 的 resolveChromeAppearance 和调用处，地图底色与界面明暗可能不同。
- 控件表面用 mapChromeControlStyle，内容面板用 mapChromeContentStyle。已有 surface 时沿用它。共享边线 MAP_CHROME_SURFACE_BORDER_CLASS 包含 chrome-glass-edge、border 和 border-gray-100/80。
- 上下透明度默认常量分别为 0.6、0.4，模糊默认 4px。函数将透明度限制在 0–1，模糊限制在 0–48px。渐变读取 --map-ui-chrome-opacity-top 和 --map-ui-chrome-opacity-bottom，缺少分端值时回落到统一透明度。保留用户设置，包括零模糊。
- 菜单背景处理见 mapChromeMenuBackdropStyle。模态遮罩可由 mapChromeModalBackdropFromSurfaceStyle 从表面推导。改动后检查地图文字透出程度和暗色对比度。
- 主操作传当前 themeColor，使用 --chrome-action-color 与 text-theme-chrome-fg。浅底字段的日夜与悬停规则在 [index.css](../../index.css) 的 .chrome-field 和 .map-chrome-content-dark。普通文字输入的 .chrome-input-well 另有样式。

## 字号、间距与圆角

直接记录源码类名，便于和当前构建的样式表对照。作用域限于表中组件。

| 来源 | 文字与尺寸 | 间距、边缘与状态 |
| --- | --- | --- |
| [窗口标题](../../components/ui/ChromeWindowHeader.tsx) | h2 使用 text-xs font-medium text-gray-500，关闭图标 16 | px-3 pt-2.5，标题和操作 gap-2，操作间 gap-1，长标题 truncate |
| [操作按钮](../../components/ui/ChromeActionButton.tsx) | text-xs font-semibold | rounded-lg，px-3 py-1.5，gap-1.5，按下缩至 0.98，禁用 opacity-50 |
| [文字字段](../../components/ui/ChromeTextField.tsx) | text-sm，外框 h-9，sm 起 h-10 | rounded-[10px]，占位文字 opacity-45，内部输入透明 |
| [独立图标按钮](../../components/ui/ChromeIconButton.tsx) | w-10 h-10，sm 起 w-12 h-12 | p-2，sm 起 p-3，rounded-xl shadow-lg，悬停放大至 1.04，减少动态效果时取消放大 |
| [底部工具栏](../../components/ui/ChromeFloatingToolbar.tsx) | 横向居中对齐子项 | 共用 CHROME_DIALOG_SURFACE_SHELL_CLASS，px-3 py-2，gap-2 |

## 如何处理差异

面板内编辑、关闭等辅助操作使用 [chromePanelGhostIconButtonClass](../../components/ui/chromePanelIconButton.ts)。默认无填充、描边和阴影，悬停加浅灰底。独立地图工具保留自己的玻璃面。两种用途见[既有图标规则](../../.cursor/rules/glass-panel-ghost-icon-buttons.mdc)。

同组文字操作优先保持字号、字重、高度一致。quiet 默认灰字，primary 使用主题色与浅阴影，danger 使用红色强调。筛选面板的中等字重与通用按钮存在差异，详见组件规范。

房间底部浮窗采用外 rounded-2xl、内 rounded-xl。类似嵌套操作组建议外层比内层大一级。目前共享窗口有 rounded-xl 分支，房间确认弹窗沿用 ChromeDialogSurface，尚无全局统一圆角表。新增窗口先沿用组件默认值。

## Mapping 点位描边

普通水滴点位采用 3px 主题色描边，媒体点位采用 4px 主题色描边。两种宽度由 [createMapNoteIcon.ts](../../utils/map/createMapNoteIcon.ts) 中的 MAP_PIN_BORDER_PX 统一管理。普通媒体描边计入外框尺寸。套索和抠图沿透明轮廓向外描边，四向偏移共用媒体描边宽度。

# Mapp 基础样式

2026-12-26 核对。以下值来自组件默认类和样式函数。实际显示还受调用方覆盖、断点和用户设置影响。组件选择见[组件规范](components.md)。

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

普通项目页签和房间底部浮窗共用 WorkspaceToolbar，外 rounded-2xl、内 rounded-xl，内边距 6px，按钮间距 4px。宽屏底部居中，悬停或键盘聚焦显示文字。窄屏右下纵排，房间常显操作文字。类似嵌套操作组建议外层比内层大一级。目前共享窗口有 rounded-xl 分支，房间确认弹窗沿用 ChromeDialogSurface，尚无全局统一圆角表。新增窗口先沿用组件默认值。

## Mapping 点位描边

普通水滴点位采用 3px 主题色描边，媒体点位采用 4px 主题色描边。两种宽度由 [createMapNoteIcon.ts](../../utils/map/createMapNoteIcon.ts) 中的 MAP_PIN_BORDER_PX 统一管理。普通媒体描边计入外框尺寸。套索和抠图沿透明轮廓向外描边，四向偏移共用媒体描边宽度。

## 界面语言、动效与可访问性

- 在[常规设置](preferences-and-links.md)中读取用户选择。根节点 lang 与 data-motion 覆盖工作区和挂在 body 上的浮层。中英文切换时，图标的可访问名称、帮助文本与可见标签一起切换。长文案优先换行，保留图标和关闭操作的点击面积。
- 互斥选择沿用 ChromeSegmentedControl 的 radiogroup 语义，明确组名。图标选项给出 title 或 ariaLabel。焦点和选中态要在任何动画设置下可见。
- 减少动画时，CSS 过渡即时完成。依赖 animationend 的关键帧保留 1ms 单次执行，Leaflet 的缩放提交也保留必要的结束事件。JavaScript 控制的转场、飞行、自动平移和等待时长都要使用相同偏好。进度、成功、失败和选中状态要能静态辨认。

## 设置面板布局

- 分组标题使用 settings-detail-heading，组内控件间距使用 gap-3。界面语言和动画效果用分段控件，显隐用 SettingsToggleSwitch，数值用 SettingsCompactSlider。滑块标注实际控制的量，玻璃面板用不透明度，数值越大越实。
- 设置控件共用 `.chrome-well` 内凹槽。标准高度窄屏 36px、640px 起 40px，内缩 3px。紧凑槽高 28px，内缩 2px。输入框和下拉框使用 10px 圆角矩形。页签槽和滑块槽使用 `.chrome-well--pill`，槽和凸起块均为胶囊形，页签选中块、数值填充和开关手柄共用所在窗口的渐变色与上下端不透明度。亮色使用白色，暗色使用 RGB(24, 24, 27)。两种外观的开关关闭时使用槽底，开启时使用主题色，手柄只改变位置。
- 标题栏置于滚动区之上，内容区使用 min-h-0、overflow-y-auto 和 isolate，底部操作保持可见。窄屏验证滚到末尾仍能关闭窗口。常规设置打开子页后保留窗口尺寸约束，关闭主题色选择时保留父窗口。

## 工作区转场

- 主页列表占主轴 62%，广场占 38%。宽屏沿水平方向，窄屏沿垂直方向。进入项目后宽屏侧栏宽 360px，窄屏底栏高为视口高度的 46%，上限 380px。
- 从列表进入项目先展开列表，等待数据就绪再收束。点按主页广场直接展开默认项目。返回主页先取消选中，再展开列表，最后释放项目并恢复主页。
- 开启减少动画时，跳过转场定时器和绘制等待，保留实际的数据加载及房间身份检查。

### 按钮指针与悬停文字

普通按钮使用手形指针，禁用时使用禁止指针。拖拽、缩放、帮助等专用指针由对应控件指定。指针形状沿用系统设置。展开文字统一为 0.875rem、字重 600、行高 1.25rem。浮动提示采用 12px、8px 圆角、无描边和轻阴影，警告色只改变背景与文字。键盘焦点样式独立保留。

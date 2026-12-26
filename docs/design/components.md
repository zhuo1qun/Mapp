# Mapp 组件选用与差异清单

依据网页版当前工作树整理，2026-12-25。下表用于选择组件，尺寸和视觉状态见[基础样式](foundations.md)。源码集中在 [components/ui](../../components/ui)，同名文件可直接查属性定义。

| 场景 | 优先复用 | 选择依据 |
| --- | --- | --- |
| 项目命名、独立表单 | [ChromeWindow](../../components/ui/ChromeWindow.tsx) + ChromeWindowHeader | 明确窗口归属、关闭行为和窄屏模式。另存项目参考 [SubsetWindow](../../components/SubsetWindow.tsx) |
| 跟随触发器的工作区窗口 | AnchoredWorkspaceWindow、ChromePropertyPopover | 先确认锚点、工作区边界和滚动时的位置，再决定用窗口还是属性浮层 |
| 确认操作 | ActionDialog、DeleteConfirmDialog、SaveBeforeCloseDialog | 删除与关闭前保存优先使用专用对话框，保留取消及失败后的重试路径 |
| 文字操作 | [ChromeActionButton](../../components/ui/ChromeActionButton.tsx) | 默认 quiet，提交用 primary 并传 themeColor，破坏性操作用 danger。表单明确 type，提交期间传 disabled |
| 图标操作 | ChromeIconButton 或 chromePanelGhostIconButtonClass | 独立工具按钮自带玻璃面。面板内辅助图标用无框类，提供 aria-label |
| 文本与搜索 | ChromeTextField、ChromeSearchField | 普通文本先看 TextField。沿用项目命名样式时用 SearchField 并关闭 showLeadingIcon，给字段可访问名称 |
| 底部操作组 | ChromeFloatingToolbar | 默认 bottom，自行定位用 none。房间在线状态和操作布局见 [InviteRoom](../../components/InviteRoom.tsx) |
| 操作菜单 | ChromeMenuShell、ChromeMenuItem | 同一触发器下的一组操作。互斥选项同时可见时考虑 ChromeSegmentedControl |
| 设置与范围 | ChromeToggle、ChromeLabeledSlider、ChromeCapsuleSlider | 开关用于二值状态，范围值按是否需要常驻标签选择。已有设置页还使用 SettingsToggleSwitch 和 SettingsCompactSlider，先核对交互 |
| 标签与帮助 | TagChip、TagAddPanel、HelpHint、PortalTooltip | 标签展示与添加分开处理。图标本身仍需可访问名称 |
| 动画与加载 | WorkspaceChromePresence、ChromeSheetPresence、ModuleLoadProgress | 先检查父容器有无开合动画，避免叠加。模块下载进度复用已有进度组件 |

## 从另存项目窗口开始

[SubsetWindow](../../components/SubsetWindow.tsx) 将窗口、标题、输入和提交组合在一起。新增同类窗口可沿用以下步骤。

1. 用 open 控制可见性。ChromeWindow 默认 placement 为 anchored，compactBehavior 为 sheet。命名窗口显式选择 center 和 none，窄屏仍保持居中。需要窄屏全屏时可选择 fullscreen。居中范围取决于挂载容器，先确认是整页还是工作区。
2. 设置 role、aria-modal 和名称。标题关闭、遮罩和取消共用同一个关闭逻辑。表单忙碌时检查每条关闭路径。
3. 名称字段传 themeColor、autoFocus、aria-label 和 showLeadingIcon={false}。取消与提交按钮用 flex-1 等分，提交走表单 onSubmit。保存失败时保留输入。

## 协作房间

[房间](../../components/InviteRoom.tsx) 分享、复制确认和结束共享使用 ActionDialog，分享字段使用只读 ChromeTextField。全部点位与普通筛选复用 ProjectNotesLayerPanel 的底栏。显隐仅影响当前房间视图，点击隐藏项名称会显示并定位。底栏另存取可见点位，工具栏保存和结束共享取完整快照。

## 仍未统一

这些是当前差异和后续建议，尚未改动界面。

| 位置 | 源码现状 | 下次调整时的处理 |
| --- | --- | --- |
| [筛选面板](../../components/layer/ProjectNotesLayerPanel.tsx) 底部 copyVisible、saveVisible | 两个原生 button 重复写 h-8、text-xs、font-medium、禁用态，通用操作按钮默认 font-semibold | 保留设置页同款浅底与等宽布局，先比较共享按钮叠加 chrome-field 的效果 |
| 房间底部操作组 | 通过父级选择器强制修改所有内部按钮的圆角 | 若有第二个相同场景，将内外圆角一起收进工具栏变体，避免影响其他按钮 |

## 筛选面板

末级记录默认透明，悬停显示底色。Table 隐藏可见统计、复制和另存操作。Board 点击末级记录只将画布移至目标。

## Board 展示形式

单选与多选工具栏共用展示形式选择器。自动按文字和媒体决定，摘要显示首行，详情沿用展开布局，媒体跟随编辑器排序。全局媒体样式控制文字卡上的媒体装饰。旧展开记录沿用详情布局。

Board 选框仅在右下角显示主题色实心直角手柄，边长 36px，粗细 12px，两端为圆头，拐角为直角，无描边，拖动区域覆盖整个手柄。

## 手机输入与键盘

ChromeTextField 和 ChromeSearchField 传 keyboardAware 时，在聚焦期间监听可视区域高度和偏移，移动端输入字号使用 16px。窗口通过 --keyboard-view-height 和 --keyboard-view-top 决定居中或贴底。需要打开即输入时另传 autoFocus，避免影响只读和非首选字段。

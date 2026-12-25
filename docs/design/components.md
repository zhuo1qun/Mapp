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

## 仍未统一

这些是当前差异和后续建议，尚未改动界面。

| 位置 | 源码现状 | 下次调整时的处理 |
| --- | --- | --- |
| [房间流程](../../components/InviteRoom.tsx) 的 existing、shareDialog、copyDialog 和结束共享 | 已有房间用 ChromeWindow，后三者使用原生 dialog，分别设置宽度、圆角和遮罩 | 先核对焦点归还、Esc、遮罩与异步关闭，再决定迁移到共享窗口的方式 |
| 房间分享与命名 | 分享使用只读 input 和 chrome-field，命名使用 ChromeSearchField | 评估 ChromeTextField 能否保留只读、聚焦全选和复制失败后的手动选择 |
| [筛选面板](../../components/layer/ProjectNotesLayerPanel.tsx) 底部 copyVisible、saveVisible | 两个原生 button 重复写 h-8、text-xs、font-medium、禁用态，通用操作按钮默认 font-semibold | 保留设置页同款浅底与等宽布局，先比较共享按钮叠加 chrome-field 的效果 |
| 房间底部操作组 | 通过父级选择器强制修改所有内部按钮的圆角 | 若有第二个相同场景，将内外圆角一起收进工具栏变体，避免影响其他按钮 |

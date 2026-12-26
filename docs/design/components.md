# Mapp 组件选用与差异清单

依据网页版当前工作树整理，2026-12-26。下表用于选择组件，尺寸和视觉状态见[基础样式](foundations.md)。源码集中在 [components/ui](../../components/ui)，同名文件可直接查属性定义。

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
| 常规设置 | [GeneralSettings](../../components/GeneralSettings.tsx) 和 [ChromeSegmentedControl](../../components/ui/ChromeSegmentedControl.tsx) | 主页和工作区共用。分段选项使用稳定 id，Tab 只停在当前项，方向键循环选择，Home 和 End 选首尾 |
| 点位链接 | [PointShare](../../components/note-editor/PointShare.tsx) 和 [ExternalNavigationSheet](../../components/map/overlays/ExternalNavigationSheet.tsx) | 编辑与预览共用。区分复制 Mapp 网址、复制地图链接与出发。兼容范围见[界面偏好与点位链接](preferences-and-links.md) |
| 设置与范围 | ChromeToggle、ChromeLabeledSlider、ChromeCapsuleSlider | 开关用于二值状态，范围值按是否需要常驻标签选择。已有设置页还使用 SettingsToggleSwitch 和 SettingsCompactSlider，先核对交互 |
| 标签与帮助 | TagChip、TagAddPanel、HelpHint、PortalTooltip | 标签展示与添加分开处理。图标本身仍需可访问名称 |
| 动画与加载 | WorkspaceChromePresence、ChromeSheetPresence、ModuleLoadProgress | 先检查父容器有无开合动画，避免叠加。模块下载进度复用已有进度组件 |

## 从另存项目窗口开始

[SubsetWindow](../../components/SubsetWindow.tsx) 将窗口、标题、输入和提交组合在一起。新增同类窗口可沿用以下步骤。

1. 用 open 控制可见性。ChromeWindow 默认 placement 为 anchored，compactBehavior 为 sheet。命名窗口显式选择 center 和 none，窄屏仍保持居中。需要窄屏全屏时可选择 fullscreen。居中范围取决于挂载容器，先确认是整页还是工作区。
2. 设置 role、aria-modal 和名称。标题关闭、遮罩和取消共用同一个关闭逻辑。表单忙碌时检查每条关闭路径。
3. 名称字段传 themeColor、autoFocus、aria-label 和 showLeadingIcon={false}。取消与提交按钮用 flex-1 等分，提交走表单 onSubmit。保存失败时保留输入。

## 设置窗口

[GeneralSettingsWindow](../../components/settings/GeneralSettingsWindow.tsx) 集中负责标题、关闭、主题色选择和应用子页。主页、项目栏和 Table 直接打开。项目栏的资源快捷按钮可用 resourcesOnly 直达权限页。常规设置依次展示界面、外观、玻璃效果和应用。资源与权限、关于 Mapp 共用窗口内返回动作。物理参数仅在主页彩蛋开启时出现。

[SettingsPanel](../../components/SettingsPanel.tsx) 组合视图设置和底部操作。Mapping 的底图选择之后依次展示[显示和尺寸与聚合](../../components/settings/MapDisplaySettings.tsx)。关闭标签或媒体后隐藏对应大小滑块，恢复显示时沿用先前数值。Board 使用[画布显示设置](../../components/settings/BoardDisplaySettings.tsx)。两个视图底部都保留常规设置和导出快照。Table 保留独立下载按钮。

输入框 ChromeTextField、下拉触发器 chromePanelFieldClass、分段页签 ChromeSegmentedControl 和数值滑块 ChromeCapsuleSlider 共用槽底。输入框与下拉框保留圆角矩形，页签与滑块使用胶囊槽。页签选中块和数值填充都放在 `.chrome-well-rail` 内，复用 `.chrome-raised`。开关沿用同款凸起材质和圆形手柄，开启时轨道使用主题色。操作按钮继续用 `.chrome-field`。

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

单选与多选工具栏共用展示形式选择器。自动按文字和媒体决定，摘要显示首行，详情沿用展开布局，媒体跟随编辑器排序。文字卡用首选媒体作为淡化背景，独立媒体便签保留图片、缩放手柄和标题。画布设置只控制媒体显隐，不写入便签展示形式。旧展开记录沿用详情布局。

Board 选框仅在右下角显示主题色实心直角手柄，边长 36px，粗细 12px，两端为圆头，拐角为直角，无描边，拖动区域覆盖整个手柄。

## 手机输入与键盘

ChromeTextField 和 ChromeSearchField 传 keyboardAware 时，在聚焦期间监听可视区域高度和偏移，移动端输入字号使用 16px。窗口通过 --keyboard-view-height 和 --keyboard-view-top 决定居中或贴底。需要打开即输入时另传 autoFocus，避免影响只读和非首选字段。

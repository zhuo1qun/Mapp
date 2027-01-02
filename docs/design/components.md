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
| 工作区底部操作组 | [WorkspaceToolbar 与 WorkspaceToolbarItem](../../components/ui/WorkspaceToolbar.tsx) | 复用 ChromeFloatingToolbar 和 ChromeActionButton 的 toolbar 尺寸。普通项目传 selected 和 expanded，房间传 status 与主操作 primary。 |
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

输入框 ChromeTextField、下拉触发器 chromePanelFieldClass、分段页签 ChromeSegmentedControl 和数值滑块 ChromeCapsuleSlider 共用槽底。输入框与下拉框保留圆角矩形，页签与滑块使用胶囊槽。页签选中块和数值填充都放在 `.chrome-well-rail` 内，复用 `.chrome-raised`，从窗口继承 `--chrome-window-fill`，不单独覆盖颜色或透明度。开关沿用同款凸起材质和圆形手柄，开启时轨道使用主题色。设置窗口、新建项目和进入房间的次操作共用 ChromeActionButton 的 `tone="field"`，主操作保留主题色。

## 协作房间

[房间](../../components/InviteRoom.tsx) 分享、复制确认和结束共享使用 ActionDialog，分享字段使用只读 ChromeTextField。全部点位与普通筛选复用 ProjectNotesLayerPanel 的底栏。显隐仅影响当前房间视图，点击隐藏项名称会显示并定位。底栏统计可见数和总数，工具栏保存和结束共享取完整快照。

### 房间模块职责

- [会话](../../features/room/useRoomSession.ts) 管理身份、项目列表恢复与退出。[实时同步](../../features/room/useRoomRealtime.ts) 负责订阅、心跳和重新连接。并发刷新合并为一次后续读取，卸载后忽略回包。
- [客户端](../../features/room/roomClient.ts) 管理 Supabase 连接和登录。[房间 API](../../features/room/roomApi.ts) 封装房间命令，界面不直接请求数据库。
- [项目转换](../../features/room/roomProject.ts) 处理点位归属、版本和 Mapping 数据。[媒体](../../features/room/roomMedia.ts) 管理每次会话的下载缓存及上传。释放会话时仅清除缓存映射。
- [本地归档](../../features/room/roomArchive.ts) 共用单点和整房间的写入校验。管理员关闭前先校验本地副本，再按快照版本请求关闭。冲突时保留副本并提示用户重新检查房间。回归测试见 [test-room](../../scripts/test-room.mjs)。

## 仍未统一

这些是当前差异和后续建议，尚未改动界面。

| 位置 | 源码现状 | 下次调整时的处理 |
| --- | --- | --- |
| [筛选面板](../../components/layer/ProjectNotesLayerPanel.tsx) 底部 copyVisible、saveVisible | 两个原生 button 重复写 h-8、text-xs、font-medium、禁用态，通用操作按钮默认 font-semibold | 保留设置页同款浅底与等宽布局，先比较共享按钮叠加 chrome-field 的效果 |

## 筛选面板

末级记录默认透明，悬停显示底色。Table 隐藏可见统计、复制和另存操作。Board 点击末级记录只将画布移至目标。

## Board 展示形式

单选与多选工具栏共用展示形式选择器。自动按文字和媒体决定，摘要显示首行，详情沿用展开布局，媒体跟随编辑器排序。文字卡用首选媒体作为淡化背景，独立媒体便签保留图片、缩放手柄和标题。画布设置只控制媒体显隐，不写入便签展示形式。旧展开记录沿用详情布局。

Board 选框仅在右下角显示主题色实心直角手柄，边长 36px，粗细 12px，两端为圆头，拐角为直角，无描边，拖动区域覆盖整个手柄。

## 手机输入与键盘

ChromeTextField 和 ChromeSearchField 传 keyboardAware 时，在聚焦期间监听可视区域高度和偏移，移动端输入字号使用 16px。窗口通过 --keyboard-view-height 和 --keyboard-view-top 决定居中或贴底。需要打开即输入时另传 autoFocus，避免影响只读和非首选字段。

## 项目加载与文件拖放

- 项目列表和更多菜单只接收 ProjectSummary。新建时传名称，打开已保存项目时传 savedId。重命名非当前项目必须先读取完整记录，读取或保存失败时保留输入。更新列表中的其他项目不能切换当前工作区。

- [useProjectState](../../components/hooks/useProjectState.tsx) 负责启动时读取本地项目列表，首次读取成功后由[本地维护任务](../../utils/persistence/storageMaintenance.ts)延迟迁移和检查损坏媒体。普通项目不自动读写云端，房间连接独立管理。
- 主页和新建窗口共用 [useFileDropZone](../../components/hooks/useFileDropZone.ts) 管理拖放状态，窗口打开时停用主页接收区。Mapping 和 Table 通过 [useFileDrop](../../components/hooks/useFileDrop.ts) 复用同一组事件，并各自决定接收的文件类型。
- [完整项目导入](../../utils/import/prepareProjectImport.ts) 负责校验、恢复媒体、生成新标识或合并去重。调用方负责保存一次。进入项目时显式区分新建和已保存，空项目也按已保存的标识打开。

## 工作区进入与返回

[useWorkspaceTransition](../../components/hooks/useWorkspaceTransition.ts) 统一管理项目列表进入、侧栏切换、房间恢复、广场直接展开及返回主页。列表选中项由待进入的项目标识驱动，数据加载成功后才交给当前项目。房间通过恢复成功或失败回调结束等待。返回主页可中断进入过程，取消待执行的动画和过期的加载提交。

[useWorkspaceLayout](../../components/hooks/useWorkspaceLayout.ts) 根据视口计算主页、项目栏和工作区控件的边距。新增入口复用现有进入流程，业务组件只负责加载和提交数据。

### 工作区交互与媒体预览

- Mapping、Board 和 Table 共用 [ProjectSelection](../../components/ProjectSelection.tsx) 和 [SelectionActions](../../components/ui/SelectionActions.tsx)。复制、另存为项目、删除和取消选择针对选区，筛选窗口与底窗只统计可见点位和总数。同一视图中，眼睛按钮只改变可见性，勾选框只改变选中状态。Ctrl、⌘ 或 Shift 点击列表记录、地图图钉、预览正文或 Board 浏览态便签可切换该条记录的选中状态。删除确认时重新检查目标和权限，输入框和编辑器保留自己的删除键行为。
- 打开或关闭窗口不改变选区。地图预览、聚合列表和编辑器独立管理展示状态。关闭预览后再次点击同一图钉可重新预览。
- Mapping 宽屏筛选与预览同时打开时，通过 ChromeToolbarSlot 的 panelRef 测量实际高度，预览排在筛选下方并留 8px 间距。窄屏同时只展示一个底部抽屉。ChromePresence 在打开时同步挂载窗口，关闭时保留退场动画。
- 选区按项目隔离，默认切换视图时清空。开启保留后只传递目标视图可展示的记录，排除暂存点位。暂存框、房间和主页预览独立维护选区。
- Mapping、Board 和 Table 通过 [useProjectLayers](../../components/layer/useProjectLayers.ts) 合并图层设置并回传完整项目。Board 的图层面板与设置面板共用互斥状态。
- [useMediaHandler](../../components/hooks/useMediaHandler.ts) 管理媒体列表、显示来源和保存。[useEditorMediaPreview](../../components/hooks/useImageEditing.ts) 按媒体 ID 跟踪预览，排序后保持选择，删除后优先选择下一项。Table 自动展示首项时不移动画布。

### 视图模块分工

| 入口 | 状态和交互 | 界面组合 |
| --- | --- | --- |
| [MapView](../../components/MapView.tsx) | [useMapWorkspace](../../components/map/useMapWorkspace.ts) 组织地图实例、选择和定位。[useMapScene](../../components/map/useMapScene.ts) 处理可见图层与聚合。[useMapImport](../../components/map/useMapImport.ts) 接收文件和剪贴板内容。[useMapActions](../../components/map/useMapActions.ts) 连接点位操作 | 地图内的 [工具栏](../../components/map/MapWorkspaceControls.tsx) 与地图外的 [工作区浮层](../../components/map/MapWorkspaceOverlays.tsx) 分开挂载，依赖 Leaflet 上下文的组件留在 MapContainer 内 |
| [BoardView](../../components/BoardView.tsx) | [useBoardCanvas](../../components/board/useBoardCanvas.ts) 管理画布、视口和选区。[useBoardEditing](../../components/board/useBoardEditing.ts) 处理展示、筛选与批量编辑。[useBoardGestures](../../components/board/useBoardGestures.ts) 连接指针事件与编辑动作 | [框图层](../../components/board/BoardFrameLayer.tsx) 和 [选区工具](../../components/board/BoardSelectionTools.tsx) 跟随画布变换，工作区工具栏留在 BoardScene 外 |
| [NoteEditor](../../components/NoteEditor.tsx) | [useEditorSession](../../components/note-editor/useEditorSession.ts) 管理正文和焦点。[useEditorMedia](../../components/note-editor/useEditorMedia.ts) 连接媒体、预览及拍摄状态。[useEditorActions](../../components/note-editor/useEditorActions.ts) 处理标签、保存与删除 | [媒体操作](../../components/note-editor/EditorMediaActions.tsx) 持有文件输入框，[拍摄与涂鸦](../../components/note-editor/EditorCapture.tsx) 按需加载。内嵌与独立窗口共用编辑会话 |

新增交互优先放入对应领域的 Hook。选区、视口、预览等已有状态按原分组传递，按钮锚点、文件输入框等局部引用由实际渲染它们的组件持有。

### 按钮文字与悬停提示

- [ExpandableLabel](../../components/ui/ExpandableLabel.tsx) 统一工具栏、页签和编辑器胶囊的展开文字。优先使用 ChromeIconButton、WorkspaceToolbarItem 和 NoteIconButton。已展开按钮名时不重复弹出提示。
- [PortalTooltip](../../components/ui/PortalTooltip.tsx) 提供浮动提示和长按帮助。普通按钮设置 `aria-label` 和 `data-tooltip=""` 即可沿用按钮名称，额外说明写入 `data-tooltip`。由应用入口的 ButtonTooltips 统一处理悬停与键盘聚焦，避免同时设置原生 title。

### 默认项目与另存为项目

- 默认项目全屏使用 WorkspaceToolbar 显示「新建项目」和「另存为项目」，两项常显文字。预览时隐藏操作，普通本地项目继续提供 Mapping、Board、Table。
- [ProjectNameWindow](../../components/SubsetWindow.tsx) 共用名称输入、提交、取消与失败重试。列表中的复制操作、默认项目和协作房间统一叫「另存为项目」。默认项目底部提交后打开新项目，列表与房间提交后保留当前上下文。
- 完整副本通过 [copyProject](../../utils/projectCopy.ts) 生成独立项目并同步更新簇引用。选区操作栏只保存已选点位，包括选中后隐藏的记录。房间在确认时获取最新快照，保存后校验本地图片。管理员「保存并结束共享」单独确认，校验通过后再尝试关闭。

import { useWorkspaceLayout } from './components/hooks/useWorkspaceLayout';
import { useAppearancePreferences } from './utils/preferences/appearance';
import { useMessages } from './utils/i18n';
import { useReducedMotion } from './utils/preferences/motion';
import { loadEditorResource } from './utils/resources/featureResources';
import {SubsetWindow} from './components/SubsetWindow';
import {decodePoints,pointData,isPointLink,encodePoints} from './utils/clipboard/pointCode';
import {buildNewNotesFromProjectJsonRaws} from './utils/import/projectDataImport';
import { WorkspaceToolbar, WorkspaceToolbarItem } from './components/ui/WorkspaceToolbar';
import { loadProject as readPlaza } from './utils/persistence/storage';
import { ProjectStorageDialog } from './components/ui/ProjectStorageDialog';

import React, { lazy, Suspense, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Map as MapIcon, Grid, Menu, Loader2, Table2 } from 'lucide-react';
import { AnimatePresence } from 'framer-motion';
import { MotionDiv } from './components/ui/MotionDiv';
import { WorkspaceChromePresence } from './components/ui/WorkspaceChromePresence';
import { Note, ViewMode, Project } from './types';
import { get, set } from 'idb-keyval';
import {
  MAP_STYLE_OPTIONS,
  PROJECT_ENTER_SETTLE_MS,
  PROJECT_OPEN_SLIDE_DURATION_S,
  PROJECT_OPEN_SLIDE_EASE,
} from './constants';
import { useProjectState } from './components/hooks/useProjectState';
import { useViewState } from './components/hooks/useViewState';
import { useAppState } from './components/hooks/useAppState';
import {
  deleteImage,
  deleteSketch,
  getViewPositionCache,
  clearViewPositionCache,
  saveUserProject,
} from './utils/persistence/storage';
import {
  mapChromeSurfaceStyle,
  mapChromeHoverBackground,
  resolveChromeAppearance,
} from './utils/map/mapChromeStyle';
import { ChromeAppearanceContext } from './components/ui/chromeAppearanceContext';
import { applyThemeChromeCssVars } from './utils/theme/themeChrome';
import { cancelPendingMapLocate, isMapLocatePending } from './utils/map/pendingMapLocate';
import { useDataImport } from './components/hooks/useDataImport';
import { useCsvImport } from './components/hooks/useCsvImport';
import { useFileDrop } from './components/hooks/useFileDrop';
import { ChromeDropOverlay } from './components/ui/ChromeDropOverlay';
import { ModuleLoadProgress } from './components/ui/ModuleLoadProgress';
import { WorkspaceErrorBoundary } from './components/ui/WorkspaceErrorBoundary';
import { installBuiltinExamples } from './utils/builtinExamples/install';
import { useWorkspaceTransition } from './components/hooks/useWorkspaceTransition';
import { dismissWorkspaceTransients } from './utils/ui/workspaceTransientDismiss';
import { isSupabaseEnabled } from './utils/supabaseEnv';
import { loadBoardResource, loadMapResource, loadTableResource } from './utils/resources/featureResources';
import { installVisualViewportInsets } from './utils/ui/visualViewportInsets';
import { resolveAppViewportSurface, viewportSurfaceMetaColor } from './utils/ui/viewportSurface';
import { dispatchWorkspacePageResume } from './utils/ui/workspacePageLifecycle';

type NoteMediaAssets = {
  images: Set<string>;
  sketches: Set<string>;
};

/** 同一资产可被多个便签复用；删除记录时必须按剩余引用决定是否回收。 */
function collectNoteMediaAssets(notes: Note[]): NoteMediaAssets {
  const images = new Set<string>();
  const sketches = new Set<string>();
  notes.forEach((note) => {
    note.images?.forEach((assetId) => {
      if (assetId.startsWith('img-')) images.add(assetId);
    });
    note.imageRefs?.forEach((ref) => {
      if (ref.assetId.startsWith('img-')) images.add(ref.assetId);
    });
    note.media?.forEach((item) => {
      if (!item.assetId.startsWith('img-')) return;
      if (item.kind === 'sketch') sketches.add(item.assetId);
      else images.add(item.assetId);
    });
    if (note.sketch?.startsWith('img-')) sketches.add(note.sketch);
  });
  return { images, sketches };
}

async function deleteUnreferencedNoteMedia(removedNotes: Note[], remainingNotes: Note[]): Promise<void> {
  const removed = collectNoteMediaAssets(removedNotes);
  const remaining = collectNoteMediaAssets(remainingNotes);
  await Promise.all([
    ...[...removed.images]
      .filter((assetId) => !remaining.images.has(assetId))
      .map((assetId) => deleteImage(assetId)),
    ...[...removed.sketches]
      .filter((assetId) => !remaining.sketches.has(assetId))
      .map((assetId) => deleteSketch(assetId))
  ]);
}

// Keep workspace chunks separate so the home screen can load first.
const loadProjectManager = () => import('./components/ProjectManager');
const MapView = lazy(() =>
  loadMapResource().then(({ MapView }) => ({ default: MapView }))
);
const BoardView = lazy(() =>
  loadBoardResource().then(({ BoardView }) => ({ default: BoardView }))
);
const TableView = lazy(() =>
  loadTableResource().then(({ TableView }) => ({ default: TableView }))
);
const ProjectManager = lazy(() =>
  loadProjectManager().then(({ ProjectManager }) => ({ default: ProjectManager }))
);
const HomePhysicsPlayground = lazy(() =>
  import('./components/HomePhysicsPlayground').then(({ HomePhysicsPlayground }) => ({
    default: HomePhysicsPlayground
  }))
);
const loadRoom = () => import('./components/InviteRoom');
let readyRoom: Awaited<ReturnType<typeof loadRoom>>['default'] | undefined;
const LazyRoom = lazy(loadRoom);
const Playground = lazy(() =>
  import('./components/Playground').then(({ Playground }) => ({ default: Playground }))
);

export default function App() {
  const msg = useMessages();
  const emptyNotes = useMemo(() => [], []);
  const emptyFrames = useMemo(() => [], []);

  useEffect(() => installVisualViewportInsets(), []);

  /**
   * 从外部地图 App 或浏览器前进/后退回来时，优先让 bfcache 恢复整棵 UI。
   * 这里只通知依赖视口尺寸的工作区校正布局，绝不重新读取项目或重置当前视图。
   */
  useEffect(() => {
    let firstFrame: number | null = null;
    let secondFrame: number | null = null;
    let pending = false;

    const publishResume = (reason: 'bfcache' | 'visibility') => {
      if (document.visibilityState !== 'visible' || pending) return;
      pending = true;
      firstFrame = window.requestAnimationFrame(() => {
        secondFrame = window.requestAnimationFrame(() => {
          pending = false;
          dispatchWorkspacePageResume(reason);
        });
      });
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) publishResume('bfcache');
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') publishResume('visibility');
    };

    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (firstFrame !== null) window.cancelAnimationFrame(firstFrame);
      if (secondFrame !== null) window.cancelAnimationFrame(secondFrame);
    };
  }, []);

  // Use custom hooks for state management
  const projectState = useProjectState();

  /** 彩蛋模式：仅稳定主页生效 */
  const [homeEasterEggMode, setHomeEasterEggMode] = useState(false);
  const [homeEasterEggGravityY, setHomeEasterEggGravityY] = useState(1.35);
  const [homeEasterEggMouseConstraintStiffness, setHomeEasterEggMouseConstraintStiffness] = useState(0.18);
  const [roomTarget,setRoomTarget]=useState<string>();
  const [invite,setInvite]=useState<{id:string;code:string}>();
  useEffect(()=>{
    function receive(){
      if(!location.hash.startsWith('#mapp-room='))return;
      const params=new URLSearchParams(location.hash.slice(1));
      const id=params.get('mapp-room'),code=params.get('code');
      if(!id||!code||code.length>64){alert(msg("房间邀请链接不完整"));return}
      if(import.meta.env.VITE_ROOMS_ENABLED!=='true'){alert(msg("当前版本尚未开启协作房间"));return}
      history.replaceState(history.state,'',location.pathname+location.search);
      setInvite({id,code});setRoomTarget(undefined);setRoomId(null);setRoomsOpen(true);
    }
    receive();window.addEventListener('hashchange',receive);
    return ()=>window.removeEventListener('hashchange',receive);
  },[]);
  const archivePending = useRef(false);
  const [roomNotice,setRoomNotice]=useState('');
  useEffect(()=>{
    if(import.meta.env.VITE_ROOMS_ENABLED!=='true')return;
    const check=()=>{
      if(document.hidden || !navigator.onLine)return;
      void import('./features/room/roomClient').then(m=>m.pruneClosedRooms()).catch(()=>{});
    };
    check();
    const timer=setInterval(check,60000);
    window.addEventListener('online',check);
    window.addEventListener('focus',check);
    return ()=>{clearInterval(timer);window.removeEventListener('online',check);window.removeEventListener('focus',check)};
  },[]);
  useEffect(()=>{
    if(!roomNotice)return;
    const timer=setTimeout(()=>setRoomNotice(''),5000);
    return ()=>clearTimeout(timer);
  },[roomNotice]);
  const [roomsOpen, setRoomsOpen] = useState(false);
  const [arriving,setArriving]=useState(false);
  const [launching,setLaunching]=useState(false);
  const [roomId,setRoomId]=useState<string|null>(null);
  const [InviteRoom, setRoomComponent] = useState<typeof LazyRoom | NonNullable<typeof readyRoom>>(()=>LazyRoom);
  const changeRooms=(open:boolean)=>{
    if(open) setRoomComponent(()=>readyRoom ?? LazyRoom);
    setInvite(undefined);setRoomId(null);setRoomsOpen(open)};
  const [isPlaygroundOpen, setIsPlaygroundOpen] = useState(
    () =>
      isSupabaseEnabled() &&
      typeof window !== 'undefined' &&
      window.location.pathname === '/playground'
  );
  const viewState = useViewState();
  const appState = useAppState();

  // Extract commonly used values for easier access
  const {
    projectSummaries: projects,
    activeProject,
    currentProjectId,
    setCurrentProjectId,
    setActiveProject,
    isLoading,
    isLoadingProject,
    loadingProgress,
    isDeletingProject
  } = projectState;

  const {
    viewMode,
    isEditorOpen,
    mappingWorkspaceEditMode,
    navigateToMapCoords,
    navigateToBoardCoords,
    setViewMode,
    setIsEditorOpen,
    setMappingWorkspaceEditMode,
    navigateToMap,
    navigateToBoard,
    clearMapNavigation,
    clearBoardNavigation,
    saveMapPosition,
    saveBoardPosition
  } = viewState;

  /**
   * selectProject 会先 setCurrentProjectId(新 id)、异步 load 完成后再 setActiveProject。
   * 窗口期内 MapView 等会收到「project=旧数据 + currentProjectId=新 id」：地图缓存按新项目、
   * 笔记坐标仍属旧项目，表现为上一项目的视图或首次进入布局错乱。
   * 仅依赖 id 对齐，不依赖 isLoadingProject，避免与 setState 批处理竞态导致一帧错图。
   */
  const isWorkspaceProjectDataStale =
    !!activeProject &&
    !!currentProjectId &&
    activeProject.id !== currentProjectId;

  // 安装内置示例项目。正常已安装场景只读本地标记，不会阻塞项目列表加载。
  useEffect(() => {
    let disposed = false;
    void installBuiltinExamples()
      .then((changed) => {
        if (!disposed && changed) void projectState.loadProjects();
      })
      .catch(() => {
        // 示例项目是增强功能，不阻塞主流程。
      });
    return () => {
      disposed = true;
    };
  }, [projectState.loadProjects]);

  // 保存board位置（现在只在拖拽结束时调用，类似MapPositionTracker的moveend事件）
  const saveBoardPositionDirect = useCallback((projectId: string, x: number, y: number, scale: number) => {
    saveBoardPosition(projectId, x, y, scale);
  }, [saveBoardPosition]);

  const {
    themeColor,
    setThemeColor,
    sidebarButtonY,
    setSidebarButtonY,
    showMapImportMenu,
    setShowMapImportMenu,
    showBorderPanel,
    setShowBorderPanel,
    borderGeoJSON,
    setBorderGeoJSON,
    mapViewFileInputRef,
    sidebarButtonDragRef,
  } = appState;

  const reducedMotion = useReducedMotion();
  const {
    enter, enterRoom, finishRoomRestore, returnHome, openSidebar, closeProjectSidebar,
    isSidebarOpen, atSteadyProjectHome, openingRoom, pendingProjectId,
    inProjectHomeTransition, pendingEnterWorkspaceFromHome,
    isProjectEnterFullWidth, isProjectEnterTransition, sidebarExpandingToHome, returnHomeClearingSelection
  } = useWorkspaceTransition(Boolean(roomId || activeProject), reducedMotion);

  const refreshArchive = useCallback(() => {
    if (!archivePending.current) return;
    archivePending.current = false;
    void projectState.loadProjects();
  }, [projectState.loadProjects]);

  const handleBackToHome = useCallback(() => {
    const previousId = roomId ?? activeProject?.id;
    void returnHome(() => {
      if (previousId) clearViewPositionCache(previousId);
      clearMapNavigation();
      clearBoardNavigation();
      setRoomsOpen(false);
      setRoomId(null);
      setCurrentProjectId(null);
      setActiveProject(null);
      refreshArchive();
    });
  }, [roomId, activeProject?.id, returnHome, clearMapNavigation, clearBoardNavigation,
    setCurrentProjectId, setActiveProject, refreshArchive]);

  /** 加载条：全宽段内显示；一开始收束即隐藏 */
  const projectEnterLoadBarVisible =
    isProjectEnterFullWidth &&
    !isDeletingProject &&
    (!!openingRoom || isLoadingProject ||
      (!!activeProject &&
        !!currentProjectId &&
        activeProject.id === currentProjectId));
  const projectEnterLoadProgress = isLoadingProject
    ? Math.max(5, loadingProgress)
    : 100;

  // 离开稳定主页时自动退出彩蛋模式，避免把 UI/物理效果带到其他状态
  useEffect(() => {
    if (!atSteadyProjectHome && homeEasterEggMode) setHomeEasterEggMode(false);
  }, [atSteadyProjectHome, homeEasterEggMode]);

  const plazaId = useMemo(() => {
    try {
      const ids = JSON.parse(localStorage.getItem('mapp-builtin-example-project-ids') || '{}');
      return projects.find(p => p.id === JSON.parse(localStorage.getItem('mapp-builtin-example-projects-by-source-id') || '{}')['starter-board'] || p.builtinExampleId === 'starter-board')?.id
        ?? projects.find(p => p.name === '湘江' && Object.values(ids).includes(p.id))?.id;
    } catch { return undefined; }
  }, [projects]);
  const [plaza, setPlaza] = useState<Project | null>(null);
  const [plazaEdit, setPlazaEdit] = useState(false);

  useEffect(()=>{
    const refresh=()=>void projectState.loadProjects();
    window.addEventListener('mapp:subset-saved',refresh);
    return ()=>window.removeEventListener('mapp:subset-saved',refresh);
  },[projectState.loadProjects]);
  const [incoming,receivePoint]=useState<Note>();
  const [linkOpening,setLinkOpening]=useState(()=>isPointLink(location.hash));
  const [receiving,setReceiving]=useState(false);
  const [previewSaved, setPreviewSaved] = useState(false);
  useEffect(() => {
    if (!previewSaved || !atSteadyProjectHome || incoming) return;
    const timer = window.setTimeout(() => {
      setPreviewSaved(false);
      void projectState.loadProjects();
    }, reducedMotion ? 0 : PROJECT_OPEN_SLIDE_DURATION_S * 1000 + PROJECT_ENTER_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [previewSaved, atSteadyProjectHome, incoming, reducedMotion, projectState.loadProjects]);
  useEffect(()=>{
    const receive=()=>{
      if(!isPointLink(location.hash))return;
      try {
        const [raw]=decodePoints(pointData(location.hash));
        const [note]=buildNewNotesFromProjectJsonRaws([raw as Note],[]);
        if(!note?.coords)throw Error();
        setLinkOpening(false);
        receivePoint(note);
        if(activeProject||roomId)handleBackToHome();
      }catch{setLinkOpening(false);alert(msg("无法读取分享链接，请检查链接是否完整。"))}
    };
    receive();window.addEventListener('hashchange',receive);
    return ()=>window.removeEventListener('hashchange',receive);
  },[handleBackToHome]);
  function dismissPreview(){setLinkOpening(false);receivePoint(undefined);history.replaceState(history.state,'',location.pathname+location.search)}
  async function acceptPreview(edited:Note){
    if(!incoming||!plazaId||receiving)return;
    setReceiving(true);
    try{
      const save=async()=>{
        const latest=await readPlaza(plazaId,false);
        if(!latest)throw Error();
        const key=encodePoints([edited]);
        if(latest.notes.some(n=>{try{return encodePoints([n])===key}catch{return false}})){
          alert(msg("广场已保存这个点位"));setPlaza(latest);
        }else await savePlaza({...latest,notes:[...latest.notes,edited]});
        openSidebar();
        dismissPreview();
        setPreviewSaved(true);
      };
      if(navigator.locks)await navigator.locks.request('mapp-plaza-'+plazaId,save);else await save();
    }catch(error){alert(msg("保存失败，请重试"));throw error}finally{setReceiving(false)}
  }
  const showPlaza = atSteadyProjectHome && !homeEasterEggMode && !!plazaId;
  useEffect(() => {
    let cancelled = false;
    if ((showPlaza || !activeProject) && plazaId) {
      void readPlaza(plazaId, false).then(async data => {
        if(cancelled)return;
        if(data?.name==='湘江'){
          data=await saveUserProject({...data,builtinExampleId:'starter-board',name:'默认项目'});
          const registry=JSON.parse(localStorage.getItem('mapp-builtin-example-projects-by-source-id')||'{}');
          localStorage.setItem('mapp-builtin-example-projects-by-source-id',JSON.stringify({...registry,'starter-board':data.id}));
          await projectState.loadProjects();
        }
        if(!cancelled)setPlaza(data);
      }).catch(error => console.error('Loading plaza failed', error));
    } else {
      setPlaza(null);

      setPlazaEdit(false);
    }
    return () => { cancelled = true; };
  }, [showPlaza, plazaId]);
  const plazaReady = showPlaza && plaza && plaza.id === plazaId;
  const plazaRef = useRef(plaza);
  plazaRef.current = plaza;
  const savePlaza = async (next: Project) => {
    if (next.id !== plazaId) return;
    const saved = await saveUserProject(next);
    if (plazaRef.current?.id === next.id) {
      plazaRef.current = saved;
      setPlaza(saved);
    }
  };
  const changePlazaNote = (id: string, note?: Note) => {
    const current = plazaRef.current;
    if (!current) return;
    const notes = current.notes.filter(n => n.id !== id);
    if (note) notes.push(note);
    return savePlaza({ ...current, notes });
  };

  const framed = (plazaReady && !incoming) || (isSidebarOpen && !sidebarExpandingToHome && !isProjectEnterFullWidth && (!!activeProject || !!roomId));
  const projectSidebarIsFullWidth =
    atSteadyProjectHome || isProjectEnterFullWidth || sidebarExpandingToHome;

  const tableImport = { project: activeProject, onUpdateProject: projectState.updateProject };
  const { handleDataImport } = useDataImport(tableImport);
  const { handleCsvImport } = useCsvImport(tableImport);
  const tableFileDrop = useFileDrop({
    isEditorOpen,
    handleImageImport: () => {},
    handleDataImport,
    handleCsvImport,
    dataOnly: true
  });


  // 编辑模式只保留当前视图的编辑 chrome；项目侧栏沿用自身的抽屉退出动画收起。
  useEffect(() => {
    if (!mappingWorkspaceEditMode || !activeProject || !isSidebarOpen) return;
    closeProjectSidebar();
  }, [activeProject, closeProjectSidebar, isSidebarOpen, mappingWorkspaceEditMode]);

  /**
   * 非 Table 工作区的空白操作统一释放瞬时窗口；工具栏与窗口内部自行处理 toggle，
   * 避免点击同一个按钮时先关闭又立即重新打开。
   */
  const handleWorkspaceTransientDismiss = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (viewMode === 'table') return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (
        target.closest(
          '[data-allow-context-menu], [data-workspace-transient], [data-graph-top-left-panel], [data-workspace-modal], [data-map-search-chrome-panel], [data-tag-add-panel], [data-note-time-range-panel], [data-note-emoji-picker]'
        )
      ) {
        return;
      }
      dismissWorkspaceTransients();
      if (isSidebarOpen) closeProjectSidebar();
    },
    [closeProjectSidebar, isSidebarOpen, viewMode]
  );

  const workspacePreview = Boolean(plazaReady && !incoming);
  const workspaceCovered = workspacePreview || (isSidebarOpen && !plazaReady);

  const handleSelectProject = async (id: string, preview = false) => {
    if (!roomId && currentProjectId === id) {
      closeProjectSidebar();
      return false;
    }
    return enter({ id, kind: preview ? 'preview' : 'local' }, async signal => {
      clearMapNavigation();
      clearBoardNavigation();
      const loaded = await projectState.selectProject(id, signal);
      if (signal.aborted) return false;
      if (!loaded) {
        setCurrentProjectId(currentProjectId);
        return false;
      }
      if (roomsOpen) changeRooms(false);
      if (preview) setViewMode('map');
      return true;
    });
  };

  const expandWorkspace = () => {
    if (workspacePreview && plaza) return handleSelectProject(plaza.id, true);
    closeProjectSidebar();
  };

  const openRoomProject = (id?: string) => {
    if (inProjectHomeTransition) return;
    if (!id) {
      setRoomTarget(undefined);
      changeRooms(true);
      return;
    }
    if (id === roomId) return closeProjectSidebar();
    void enterRoom(id, () => {
      clearMapNavigation();
      clearBoardNavigation();
      setRoomTarget(id);
      changeRooms(true);
    });
  };

  const handleRoomEnter = (id: string | null) => {
    setRoomId(id);
    if (!id) return;
    setActiveProject(null);
    setCurrentProjectId(null);
    if (openingRoom) finishRoomRestore(id, true);
    else closeProjectSidebar();
  };

  // UI Visibility State (Tab key toggle)
  const [isUIVisible, setIsUIVisible] = useState(true);
  /** 手机端视图切换器：切换后展开名称，点到其它区域后收回为图标。 */
  const [isMobileViewSwitcherExpanded, setIsMobileViewSwitcherExpanded] = useState(true);
  const mobileViewSwitcherRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const collapseMobileViewSwitcher = (event: PointerEvent) => {
      if (!mobileViewSwitcherRef.current?.contains(event.target as Node)) {
        setIsMobileViewSwitcherExpanded(false);
      }
    };
    document.addEventListener('pointerdown', collapseMobileViewSwitcher);
    return () => document.removeEventListener('pointerdown', collapseMobileViewSwitcher);
  }, []);

  const handleWorkspaceViewTabClick = useCallback(
    (nextViewMode: ViewMode) => {
      setViewMode(nextViewMode);
      setIsMobileViewSwitcherExpanded(true);
    },
    [setViewMode]
  );

  const sidebarVisible = !incoming && !linkOpening && isSidebarOpen && isUIVisible;
  const { vertical, expanded, collapsed } = useWorkspaceLayout(
    Boolean(plazaReady), projectSidebarIsFullWidth, sidebarVisible
  );

  /**
   * 进入项目时工作区占位：中间态内不再单独展示「加载项目」屏（进度并入侧栏顶条），
   * 仅在非中间态的兜底加载才显示转圈文案。
   */
  const workspaceProjectPendingPlaceholder = (
    <div
      className={`flex h-full w-full min-h-0 flex-1 flex-col items-center justify-center gap-3 ${
        isProjectEnterTransition ? '' : 'bg-gray-100 text-gray-600'
      }`}
      style={isProjectEnterTransition ? { backgroundColor: themeColor } : undefined}
      aria-hidden={isProjectEnterTransition || undefined}
      aria-busy={!isProjectEnterTransition || undefined}
    >
      {isProjectEnterTransition ? null : (
        <>
          <Loader2 size={32} className="animate-spin shrink-0" aria-hidden />
          <span className="text-sm font-medium">{msg("加载项目…")}</span>
        </>
      )}
    </div>
  );

  const projectManagerLazyFallback = (
    <ModuleLoadProgress
      title={msg("正在加载项目模块")}
      description={msg("正在准备项目列表与工作区")}
      icon={<Grid size={22} aria-hidden />}
      themeColor={themeColor}
    />
  );

  const workspaceModuleMeta = useMemo(() => {
    if (viewMode === 'map') {
      return { title: msg("正在加载地图模块"), icon: <MapIcon size={22} aria-hidden /> };
    }
    if (viewMode === 'board') {
      return { title: msg("正在加载画布模块"), icon: <Grid size={22} aria-hidden /> };
    }
    return { title: msg("正在加载表格模块"), icon: <Table2 size={22} aria-hidden /> };
  }, [viewMode, msg]);

  const workspaceModuleLoadingFallback = (
    <ModuleLoadProgress
      key={`mapping-${viewMode}`}
      resourceId={viewMode}
      title={workspaceModuleMeta.title}
      icon={workspaceModuleMeta.icon}
      themeColor={themeColor}
    />
  );

  /** 进入/回主页中间态：列表收束与全屏壳动画（加载前后都保持，不把加载插在布局切换之间） */
  const projectManagerTransitionListOnly =
    isProjectEnterTransition || sidebarExpandingToHome;

  // Map Style State
  const [legacyStyle, setLegacyStyle] = useState('carto-light-nolabels');
  const projectStyle = (activeProject ?? plaza)?.mapStyleId;
  const mapStyle = MAP_STYLE_OPTIONS.some(option => option.id === projectStyle) ? projectStyle! : legacyStyle;
  const setProjectMapStyle = (mapStyleId: string) => {
    if (!activeProject || activeProject.id !== currentProjectId || activeProject.mapStyleId === mapStyleId) return;
    void projectState.updateProject({ ...activeProject, mapStyleId })
      .catch(() => window.alert(msg('保存失败，请重试')));
  };
  const {
    mapUiChromeOpacity, mapUiChromeOpacityBottom, mapUiChromeBlurPx, uiDarkMode,
    handleThemeColorChange, handleMapUiChromeOpacityChange, handleMapUiChromeOpacityBottomChange,
    handleMapUiChromeBlurPxChange, handleUiDarkModeChange
  } = useAppearancePreferences(setThemeColor);

  const appViewportSurface = resolveAppViewportSurface({
    hasActiveProject: Boolean(activeProject),
    viewMode,
    mapStyleId: mapStyle
  });

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.appSurface = appViewportSurface;
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (document.documentElement.dataset.displayMode === 'browser' && window.matchMedia('(pointer: coarse)').matches) {
      metaThemeColor?.removeAttribute('content');
      return;
    }
    metaThemeColor?.setAttribute(
      'content',
      viewportSurfaceMetaColor(appViewportSurface, themeColor)
    );
  }, [appViewportSurface, themeColor]);

  const forceSatelliteDark = viewMode === 'map';
  const chromeAppearance = useMemo(
    () =>
      resolveChromeAppearance({
        darkMode: uiDarkMode,
        mapStyleId: mapStyle,
        forceSatelliteDark
      }),
    [uiDarkMode, mapStyle, forceSatelliteDark]
  );

  const panelChromeStyle = useMemo(
    () => mapChromeSurfaceStyle(mapUiChromeOpacity, mapUiChromeBlurPx, chromeAppearance),
    [mapUiChromeOpacity, mapUiChromeBlurPx, chromeAppearance]
  );

  const mapChromeHoverBg = useMemo(
    () => mapChromeHoverBackground(mapUiChromeOpacity, chromeAppearance),
    [mapUiChromeOpacity, chromeAppearance]
  );

  useEffect(() => {
    applyThemeChromeCssVars(document.documentElement, themeColor);
  }, [themeColor]);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--map-ui-chrome-opacity', String(mapUiChromeOpacity));
    root.style.setProperty('--map-ui-chrome-opacity-top', String(mapUiChromeOpacity));
    root.style.setProperty('--map-ui-chrome-opacity-bottom', String(mapUiChromeOpacityBottom));
    const b = Math.min(48, Math.max(0, Math.round(mapUiChromeBlurPx)));
    root.style.setProperty('--map-ui-chrome-blur-px', b === 0 ? '0px' : `${b}px`);
  }, [mapUiChromeOpacity, mapUiChromeOpacityBottom, mapUiChromeBlurPx]);

  // Load Map Style from IndexedDB
  useEffect(() => {
    const loadMapStyle = async () => {
      try {
        const savedStyle = await get<string>('mapp-map-style');
        if (savedStyle && MAP_STYLE_OPTIONS.some(option => option.id === savedStyle)) {
          setLegacyStyle(savedStyle);
        }
      } catch (err) {
        console.error("Failed to load map style", err);
      }
    };
    loadMapStyle();
  }, []);

  useEffect(() => {
    const loadHomeEasterEggSettings = async () => {
      try {
        const g = await get<number>('mapp-home-easter-egg-gravity-y');
        if (typeof g === 'number' && !Number.isNaN(g)) {
          setHomeEasterEggGravityY(Math.min(3, Math.max(0, g)));
        }
        const s = await get<number>('mapp-home-easter-egg-mouse-stiffness');
        if (typeof s === 'number' && !Number.isNaN(s)) {
          setHomeEasterEggMouseConstraintStiffness(Math.min(0.5, Math.max(0.02, s)));
        }
      } catch (err) {
        console.error('Failed to load home easter egg settings', err);
      }
    };
    loadHomeEasterEggSettings();
  }, []);

  // 禁止浏览器页面双指/捏合缩放；画布（地图/看板）自行处理 pinch。
  useEffect(() => {
    const CANVAS_PINCH_SELECTOR = [
      '.leaflet-container',
      '#board-view-container',
      '[data-mapp-canvas-pinch]'
    ].join(',');

    const CHROME_UI_SELECTOR = [
      '[data-chrome-window-surface]',
      '[data-compact-window-backdrop]',
      '[data-mapp-chrome-ui]',
      '[data-mapp-export-ui]',
      '.ui-workspace-bottom-bar'
    ].join(',');

    const asElement = (target: EventTarget | null): Element | null => {
      if (target instanceof Element) return target;
      if (target instanceof Text) return target.parentElement;
      return null;
    };

    const isChromeUi = (el: Element | null): boolean =>
      !!el?.closest(CHROME_UI_SELECTOR);

    const isCanvasPinchZone = (el: Element | null): boolean => {
      if (!el) return false;
      // 叠在画布上的 Chrome 窗口/工具条：手指落在 UI 上时一律拦页面缩放
      if (isChromeUi(el)) return false;
      return !!el.closest(CANVAS_PINCH_SELECTOR);
    };

    const touchHitsChromeUi = (touches: TouchList): boolean => {
      for (let i = 0; i < touches.length; i++) {
        const t = touches.item(i);
        if (!t) continue;
        const el = document.elementFromPoint(t.clientX, t.clientY);
        if (isChromeUi(el)) return true;
      }
      return false;
    };

    const allTouchesOnCanvas = (touches: TouchList): boolean => {
      if (touches.length < 2) return false;
      for (let i = 0; i < touches.length; i++) {
        const t = touches.item(i);
        if (!t) return false;
        const el = document.elementFromPoint(t.clientX, t.clientY);
        if (!isCanvasPinchZone(el)) return false;
      }
      return true;
    };

    const preventZoom = (e: TouchEvent) => {
      if (e.touches.length < 2) return;
      const targetEl = asElement(e.target);
      // 窗口 / 工具条上的双指：一律禁止浏览器整页缩放
      if (isChromeUi(targetEl) || touchHitsChromeUi(e.touches)) {
        if (e.cancelable) e.preventDefault();
        return;
      }
      // 画布内双指：交给 Leaflet / Board / Graph，不要在这里 preventDefault
      if (isCanvasPinchZone(targetEl) || allTouchesOnCanvas(e.touches)) {
        return;
      }
      if (e.cancelable) e.preventDefault();
    };

    const preventGesture = (e: Event) => {
      // Safari 页面捏合走 gesture*；即便落在画布上也不要浏览器缩放（画布自管）
      if (e.cancelable) e.preventDefault();
    };

    const preventCtrlWheelPageZoom = (e: WheelEvent) => {
      // 触控板捏合在桌面表现为 ctrl/meta + wheel，会缩放整页
      if (!(e.ctrlKey || e.metaKey)) return;
      if (isCanvasPinchZone(asElement(e.target))) return;
      if (e.cancelable) e.preventDefault();
    };

    const preventContextMenu = (e: Event) => {
      const target = e.target as HTMLElement;
      // 允许在 UI 上使用右键：输入框、按钮、或带 data-allow-context-menu 的容器内
      if (
        target.closest('[data-allow-context-menu]') ||
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.tagName === 'BUTTON'
      ) {
        return;
      }
      e.preventDefault();
    };

    // Tab key to toggle UI visibility
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'Tab' &&
        !isEditorOpen &&
        (!mappingWorkspaceEditMode || viewMode === 'board')
      ) {
        e.preventDefault();
        setIsUIVisible(prev => !prev);
      }
    };

    document.addEventListener('touchstart', preventZoom, { passive: false });
    document.addEventListener('touchmove', preventZoom, { passive: false });

    document.addEventListener('gesturestart', preventGesture, { passive: false } as AddEventListenerOptions);
    document.addEventListener('gesturechange', preventGesture, { passive: false } as AddEventListenerOptions);
    document.addEventListener('gestureend', preventGesture, { passive: false } as AddEventListenerOptions);

    document.addEventListener('wheel', preventCtrlWheelPageZoom, { passive: false });

    document.addEventListener('contextmenu', preventContextMenu);

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('touchstart', preventZoom);
      document.removeEventListener('touchmove', preventZoom);
      document.removeEventListener('gesturestart', preventGesture);
      document.removeEventListener('gesturechange', preventGesture);
      document.removeEventListener('gestureend', preventGesture);
      document.removeEventListener('wheel', preventCtrlWheelPageZoom);
      document.removeEventListener('contextmenu', preventContextMenu);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const addNote = async (note: Note) => {
    if (!currentProjectId) return;
    await projectState.addNoteToProject(currentProjectId, note);
  };

  const updateNote = async (updatedNote: Note) => {
    if (!currentProjectId) return;
    await projectState.updateNoteInProject(currentProjectId, updatedNote.id, updatedNote);
  };

  const deleteNote = async (noteId: string) => {
    if (!currentProjectId) return;
    const removedNotes = activeProject?.notes.filter((note) => note.id === noteId) || [];
    const remainingNotes = activeProject?.notes.filter((note) => note.id !== noteId) || [];

    // 先写入项目，再回收最后一个引用消失的资产；共享图片不会被提前删掉。
    await projectState.deleteNoteFromProject(currentProjectId, noteId);
    try {
      await deleteUnreferencedNoteMedia(removedNotes, remainingNotes);
    } catch (error) {
      console.error('Failed to clean unreferenced note media:', error);
    }
  };

  // 批量删除便签 - 优化版本，一次性处理多个便签
  const deleteNotesBatch = async (noteIds: string[]) => {
    if (!currentProjectId || noteIds.length === 0) return;

    console.log('Batch deleting notes:', noteIds);

    // 收集所有要删除的便签
    const notesToDelete = activeProject?.notes.filter(n => noteIds.includes(n.id)) || [];

    // 一次性更新项目并删除所有便签
    const updatedProject = {
      ...activeProject,
      notes: activeProject.notes.filter(note => !noteIds.includes(note.id))
    };

    await projectState.updateProject(updatedProject);
    try {
      await deleteUnreferencedNoteMedia(notesToDelete, updatedProject.notes);
    } catch (error) {
      console.error('Failed to clean unreferenced note media:', error);
    }
  };

  const handleCreateProject = async (request: { name: string } | { savedId: string }) => {
    if ('savedId' in request) {
      await projectState.loadProjects();
      return handleSelectProject(request.savedId);
    }
    const id = await projectState.createProject(request.name);
    setViewMode('map');
    return handleSelectProject(id);
  };

  const openPlayground = useCallback(() => {
    if (!isSupabaseEnabled()) return;
    window.history.pushState({}, '', '/playground');
    setIsPlaygroundOpen(true);
  }, []);

  const closePlayground = useCallback(() => {
    window.history.pushState({}, '', '/');
    setIsPlaygroundOpen(false);
  }, []);

  useEffect(() => {
    const syncRoute = () => {
      const wantsPlayground = window.location.pathname === '/playground';
      if (wantsPlayground && !isSupabaseEnabled()) {
        window.history.replaceState({}, '', '/');
        setIsPlaygroundOpen(false);
        return;
      }
      setIsPlaygroundOpen(wantsPlayground);
    };
    syncRoute();
    window.addEventListener('popstate', syncRoute);
    return () => window.removeEventListener('popstate', syncRoute);
  }, []);

  React.useEffect(() => {
    if (isLoading) return;
    let cancelled = false;
    let cancelIdle: (() => void) | undefined;
    const preload = () => {
      if (!cancelled && import.meta.env.VITE_ROOMS_ENABLED === 'true') void loadRoom().then(m=>{readyRoom=m.default}).catch(()=>{});
      if (!cancelled) void Promise.allSettled([loadEditorResource(), loadBoardResource(), loadTableResource()]);
    };
    void Promise.all([loadProjectManager(), loadMapResource()]).then(() => {
      if (cancelled) return;
      if (typeof window.requestIdleCallback === 'function') {
        const handle = window.requestIdleCallback(preload, { timeout: 1500 });
        cancelIdle = () => window.cancelIdleCallback(handle);
      } else {
        const handle = window.setTimeout(preload, 100);
        cancelIdle = () => window.clearTimeout(handle);
      }
    }, () => { /* Skip speculative downloads if a primary module failed. */ });
    return () => { cancelled = true; cancelIdle?.(); };
  }, [isLoading]);

  if (isLoading) {
    return (
      <>
        <div
          className="w-full min-h-dvh flex flex-col items-center justify-center text-theme-chrome-fg"
          style={{ backgroundColor: themeColor }}
        >
          <Loader2 size={48} className="animate-spin mb-4" />
          <div className="font-bold text-xl">Loading your maps...</div>
        </div>
      </>
    );
  }

  if (isPlaygroundOpen) {
    return (
      <ChromeAppearanceContext.Provider value={chromeAppearance}>
        <Suspense fallback={<div className="flex h-dvh items-center justify-center bg-gray-100"><Loader2 className="animate-spin" style={{ color: themeColor }} /></div>}>
          <Playground
            onBack={closePlayground}
            themeColor={themeColor}
            onThemeColorChange={handleThemeColorChange}
            uiDarkMode={uiDarkMode}
            onUiDarkModeChange={handleUiDarkModeChange}
            initialMapStyle={legacyStyle}
            mapUiChromeOpacity={mapUiChromeOpacity}
            mapUiChromeOpacityBottom={mapUiChromeOpacityBottom}
            mapUiChromeBlurPx={mapUiChromeBlurPx}
            onMapUiChromeOpacityChange={handleMapUiChromeOpacityChange}
            onMapUiChromeOpacityBottomChange={handleMapUiChromeOpacityBottomChange}
            onMapUiChromeBlurPxChange={handleMapUiChromeBlurPxChange}
            onSaveAsProject={async (project) => {
              await saveUserProject(project);
              closePlayground();
              await handleCreateProject({ savedId: project.id });
            }}
          />
        </Suspense>
      </ChromeAppearanceContext.Provider>
    );
  }

  return (
    <ChromeAppearanceContext.Provider value={chromeAppearance}>
    {roomNotice&&<div role="status" className="fixed left-1/2 top-12 z-[9999] w-max max-w-[90vw] -translate-x-1/2 rounded-2xl bg-zinc-900/90 px-4 py-3 text-sm text-white shadow-lg">{roomNotice}</div>}
    <SubsetWindow themeColor={themeColor} surface={panelChromeStyle}/>
    <ProjectStorageDialog themeColor={themeColor} surfaceStyle={panelChromeStyle} />
    <div
      data-vertical={vertical || undefined}
      data-launching={launching || undefined}
      data-rooms={(roomsOpen && !roomId && !openingRoom) || undefined}
      data-app-surface={appViewportSurface}
      className={`app-root w-full h-dvh max-h-dvh flex flex-col overflow-hidden relative ${
        uiDarkMode ? 'bg-zinc-800' : 'bg-gray-50'
      }`}
      style={{
        touchAction: 'manipulation'
      }}
    >
      {atSteadyProjectHome && homeEasterEggMode ? (
        <Suspense fallback={null}>
          <HomePhysicsPlayground
            enabled
            easterEggMode
            gravityY={homeEasterEggGravityY}
            mouseConstraintStiffness={homeEasterEggMouseConstraintStiffness}
            projectNames={projects.map((p) => p.name)}
            themeColor={themeColor}
          />
        </Suspense>
      ) : null}
      {/* 删除项目：保留简短阻断提示（加载项目改由 ProjectManager 顶部分条） */}
      {isDeletingProject && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/40 backdrop-blur-[2px]">
          <div
            className="mx-4 flex max-w-sm flex-col items-center gap-4 rounded-2xl border border-gray-100/80 p-8 shadow-2xl"
            style={panelChromeStyle}
          >
            <Loader2 size={28} className="animate-spin shrink-0 text-gray-700" aria-hidden />
            <p className="text-center text-sm font-medium text-gray-700">{msg("正在删除项目文件…")}</p>
          </div>
        </div>
      )}

      <div className={`relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden ${uiDarkMode ? 'bg-zinc-800' : 'bg-gray-50'}`}>
        <div data-project-layout style={{ backgroundColor: themeColor }} className={`flex h-full min-h-0 min-w-0 w-full flex-1 flex-row ${uiDarkMode ? 'bg-zinc-800' : 'bg-gray-50'}`}>
          <AnimatePresence initial={false}>
            {sidebarVisible && (
              <MotionDiv
                data-home-pane=""
                key="project-sidebar"
                className="relative z-[1990] h-full min-h-0 shrink-0 overflow-hidden"
                style={{
                  borderRightWidth: projectSidebarIsFullWidth ? 0 : 1,
                  borderRightStyle: 'solid',
                  borderRightColor: themeColor,
                  backgroundColor: themeColor,
                  willChange: vertical ? 'height' : 'width'
                }}
                initial={collapsed}
                animate={expanded}
                exit={collapsed}
                transition={{
                  [vertical ? 'height' : 'width']: {
                    type: 'tween',
                    duration: PROJECT_OPEN_SLIDE_DURATION_S,
                    ease: PROJECT_OPEN_SLIDE_EASE
                  }
                }}
              >
                <Suspense fallback={projectManagerLazyFallback}>
                  <ProjectManager
                  isSidebar
                  expandToHomeLayout={
                    (!roomId && !activeProject) || isProjectEnterTransition || sidebarExpandingToHome
                  }
                  transitionListOnly={projectManagerTransitionListOnly}
                  showHomeHeroInTransition={pendingEnterWorkspaceFromHome}
                  sidebarExpandingToHome={sidebarExpandingToHome}
                  clearSelectionInTransition={
                    returnHomeClearingSelection || sidebarExpandingToHome
                  }
                  easterEggMode={atSteadyProjectHome && homeEasterEggMode}
                  onToggleEasterEggMode={() => {
                    setHomeEasterEggMode((v) => !v);
                  }}
                  easterEggGravityY={homeEasterEggGravityY}
                  onEasterEggGravityYChange={async (v) => {
                    const next = Math.min(3, Math.max(0, v));
                    setHomeEasterEggGravityY(next);
                    await set('mapp-home-easter-egg-gravity-y', next);
                  }}
                  easterEggMouseConstraintStiffness={homeEasterEggMouseConstraintStiffness}
                  onEasterEggMouseConstraintStiffnessChange={async (v) => {
                    const next = Math.min(0.5, Math.max(0.02, v));
                    setHomeEasterEggMouseConstraintStiffness(next);
                    await set('mapp-home-easter-egg-mouse-stiffness', next);
                  }}
                  showProjectLoadBar={projectEnterLoadBarVisible}
                  projectLoadProgress={projectEnterLoadProgress}
                  projects={projects}
                  currentProjectId={pendingProjectId ?? roomId ?? currentProjectId}
                  onCreateProject={async request => {
                    const fromHome = !currentProjectId && !roomId;
                    if (fromHome) setLaunching(true);
                    try {
                      const entered = await handleCreateProject(request);
                      if (fromHome && entered && !reducedMotion) setArriving(true);
                    } finally {
                      if (fromHome) setLaunching(false);
                    }
                  }}
                  onSelectProject={id => void handleSelectProject(id)}
                  onDeleteProject={projectState.deleteProject}
                  onUpdateProject={projectState.updateProject}
                  onRenameProject={projectState.renameProject}
                  onDuplicateProject={projectState.duplicateProject}
                  onCloseSidebar={closeProjectSidebar}
                  onBackToHome={handleBackToHome}
                  plazaId={plazaId}
                  onOpenRooms={import.meta.env.VITE_ROOMS_ENABLED === 'true' ? openRoomProject : undefined}
                  onOpenPlayground={isSupabaseEnabled() ? openPlayground : undefined}
                  activeProject={activeProject}
                  themeColor={themeColor}
                  onThemeColorChange={handleThemeColorChange}
                  mapUiChromeOpacity={mapUiChromeOpacity}
                  onMapUiChromeOpacityChange={handleMapUiChromeOpacityChange}
                  mapUiChromeOpacityBottom={mapUiChromeOpacityBottom}
                  onMapUiChromeOpacityBottomChange={handleMapUiChromeOpacityBottomChange}
                  mapUiChromeBlurPx={mapUiChromeBlurPx}
                  onMapUiChromeBlurPxChange={handleMapUiChromeBlurPxChange}
                  uiDarkMode={uiDarkMode}
                  onUiDarkModeChange={handleUiDarkModeChange}
                  />
                </Suspense>
              </MotionDiv>
            )}
          </AnimatePresence>
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <MotionDiv
        data-project-workspace=""
        onAnimationEnd={event=>{if(event.target === event.currentTarget && ['launch-workspace', 'launch-vertical'].includes(event.animationName)) setArriving(false)}}
        initial={false}
        animate={{ borderRadius: framed ? 24 : 0, marginLeft: framed ? (vertical ? 16 : 8) : 0, marginRight: framed ? 16 : 0, marginTop: framed ? 16 : 0, marginBottom: framed ? (vertical ? 8 : 16) : 0 }}
        transition={{ duration: PROJECT_OPEN_SLIDE_DURATION_S, ease: PROJECT_OPEN_SLIDE_EASE }}
        className={`${roomsOpen && !roomId && !openingRoom ? "room-host " : ""}${arriving?'new-workspace ':''}relative z-0 min-w-0 min-h-0 flex-1 overflow-hidden`}
        style={{ contain: plazaReady || (vertical && framed) ? 'layout paint' : undefined, backgroundColor: uiDarkMode ? '#27272a' : '#f9fafb' }}
        {...(viewMode === 'table' ? tableFileDrop.rootProps : {})}
        onPointerDownCapture={event => {
          if (!(event.target instanceof Element && event.target.closest('[data-expand-workspace]'))) {
            handleWorkspaceTransientDismiss(event);
            return;
          }
          event.stopPropagation();
          if (!event.isPrimary || event.button !== 0) return;
          event.preventDefault();
          void expandWorkspace();
        }}
      >
        <ChromeDropOverlay
          open={
            viewMode === 'table' && tableFileDrop.isDragging
          }
          themeColor={themeColor}
          chromeOpacity={mapUiChromeOpacity}
          chromeBlurPx={mapUiChromeBlurPx}
          title={msg("拖入 JSON 或 CSV 以导入")}
          description={msg("数据会导入当前表格项目")}
          onDismiss={tableFileDrop.dismissDrag}
        />
        <Suspense fallback={workspaceModuleLoadingFallback}>
        <WorkspaceErrorBoundary themeColor={themeColor}>
      {roomsOpen && <div className={roomId || openingRoom?"absolute inset-0":"fixed inset-0 z-[4000]"} style={{backgroundColor:'transparent'}}><Suspense fallback={null}>
          <InviteRoom onEnded={msg=>{setRoomNotice(msg);handleBackToHome()}} invitation={invite} restoring={!!openingRoom} onRestoreFailed={() => {
              if (openingRoom) finishRoomRestore(openingRoom, false);
            }} key={invite?.id??roomTarget??'entry'} sidebar={!!roomId && isSidebarOpen}
            onEnter={handleRoomEnter} targetId={roomTarget}
            onBack={() => {
              if (openingRoom) finishRoomRestore(openingRoom, false);
              changeRooms(false);
              refreshArchive();
            }}
            themeColor={themeColor}
            onThemeColorChange={handleThemeColorChange}
            uiDarkMode={uiDarkMode}
            onUiDarkModeChange={handleUiDarkModeChange}
            initialMapStyle={legacyStyle}
            mapUiChromeOpacity={mapUiChromeOpacity}
            mapUiChromeOpacityBottom={mapUiChromeOpacityBottom}
            mapUiChromeBlurPx={mapUiChromeBlurPx}
            onMapUiChromeOpacityChange={handleMapUiChromeOpacityChange}
            onMapUiChromeOpacityBottomChange={handleMapUiChromeOpacityBottomChange}
            onMapUiChromeBlurPxChange={handleMapUiChromeBlurPxChange}
            onSaveAsProject={async (project) => {
              await saveUserProject(project);
              archivePending.current=true; // Refresh the roster after the room transition, without unmounting the live map.
            }}
          />
      </Suspense></div>}
        {(roomId || activeProject) && !(!roomId && roomsOpen) && (
        vertical ? (
          !isEditorOpen && !mappingWorkspaceEditMode && isUIVisible && !inProjectHomeTransition &&
          <button type="button" aria-label={isSidebarOpen?msg("收起项目栏"):msg("展开项目栏")} aria-expanded={isSidebarOpen}
            className="bottom-project-handle absolute bottom-0 left-1/2 z-[2005] flex w-14 -translate-x-1/2 items-center justify-center rounded-t-xl pt-2 text-theme-chrome-fg shadow-lg"
            style={{backgroundColor:themeColor,paddingBottom:isSidebarOpen?'8px':'max(8px, var(--app-safe-bottom, 0px))'}}
            onClick={isSidebarOpen ? closeProjectSidebar : openSidebar}>
            <Menu size={18}/>
          </button>
        ) : (
        <WorkspaceChromePresence
          visible={!isEditorOpen && !mappingWorkspaceEditMode && isUIVisible && !isSidebarOpen}
          motion="slide-left"
          className="absolute left-0 z-[900]"
          style={{ top: `${sidebarButtonY}px` }}
        >
          <button
             onClick={() => {
               // 只有在没有拖动时才触发点击
               if (!sidebarButtonDragRef.current.isDragging) {
                 openSidebar();
               }
             }}
             onMouseDown={(e) => {
               sidebarButtonDragRef.current = {
                 isDragging: false,
                 startY: e.clientY,
                 startButtonY: sidebarButtonY
               };
             }}
             onMouseMove={(e) => {
               const dragState = sidebarButtonDragRef.current;
               if (e.buttons === 1) { // 左键按下
                 const deltaY = e.clientY - dragState.startY;
                 if (Math.abs(deltaY) > 5) {
                   dragState.isDragging = true;
                   const newY = Math.max(0, Math.min(window.innerHeight - 50, dragState.startButtonY + deltaY));
                   setSidebarButtonY(newY);
                 }
               }
             }}
             onMouseUp={() => {
               // 延迟重置isDragging，确保onClick不会触发
               setTimeout(() => {
                 sidebarButtonDragRef.current.isDragging = false;
               }, 10);
             }}
             onTouchStart={(e) => {
               const touch = e.touches[0];
               sidebarButtonDragRef.current = {
                 isDragging: false,
                 startY: touch.clientY,
                 startButtonY: sidebarButtonY
               };
             }}
             onTouchMove={(e) => {
               const touch = e.touches[0];
               const dragState = sidebarButtonDragRef.current;
               const deltaY = touch.clientY - dragState.startY;
               if (Math.abs(deltaY) > 5) {
                 dragState.isDragging = true;
                 const newY = Math.max(0, Math.min(window.innerHeight - 50, dragState.startButtonY + deltaY));
                 setSidebarButtonY(newY);
               }
             }}
             onTouchEnd={() => {
               setTimeout(() => {
                 sidebarButtonDragRef.current.isDragging = false;
               }, 10);
             }}
            className="sidebar-drawer-handle rounded-r-xl shadow-lg text-theme-chrome-fg transition-none cursor-move"
             style={{ backgroundColor: themeColor }}
             onMouseEnter={(e) => {
               const darkR = Math.max(0, Math.floor(parseInt(themeColor.slice(1, 3), 16) * 0.9));
               const darkG = Math.max(0, Math.floor(parseInt(themeColor.slice(3, 5), 16) * 0.9));
               const darkB = Math.max(0, Math.floor(parseInt(themeColor.slice(5, 7), 16) * 0.9));
               const darkHex = '#' + [darkR, darkG, darkB].map(x => {
                 const hex = x.toString(16);
                 return hex.length === 1 ? '0' + hex : hex;
               }).join('').toUpperCase();
               e.currentTarget.style.backgroundColor = darkHex;
             }}
             onMouseLeave={(e) => e.currentTarget.style.backgroundColor = themeColor}
          >
             <Menu size={18} />
          </button>
        </WorkspaceChromePresence>
        )
        )}
        {roomsOpen ? null : activeProject ? (
          <>
        {viewMode === 'map' ? (
          isWorkspaceProjectDataStale ? (
          workspaceProjectPendingPlaceholder
          ) : (
          <MapView 
            project={activeProject}
            workspaceEditMode={mappingWorkspaceEditMode}
            onWorkspaceEditModeChange={setMappingWorkspaceEditMode}
            onAddNote={addNote}
            onUpdateNote={updateNote}
            onDeleteNote={deleteNote}
            onToggleEditor={setIsEditorOpen}
            onUpdateProject={projectState.updateProject}
            fileInputRef={mapViewFileInputRef}
            navigateToCoords={navigateToMapCoords}
            onNavigateComplete={() => {
              clearMapNavigation();
            }}
            onSwitchToBoardView={(coords, mapInstance) => {
              // PRIORITY 1: Save current map position BEFORE any other operations
              if (mapInstance && currentProjectId) {
                saveMapPosition(currentProjectId, mapInstance);
              }

              // PRIORITY 2: Close editor and prepare navigation
              setIsEditorOpen(false);

              // PRIORITY 3: Set navigation coordinates and switch view
                if (coords) {
                navigateToBoard(coords);
                }
                setViewMode('board');
            }}
            themeColor={themeColor}
            mapStyleId={mapStyle}
            onMapStyleChange={setProjectMapStyle}
            showImportMenu={showMapImportMenu}
            setShowImportMenu={setShowMapImportMenu}
            showBorderPanel={showBorderPanel}
            setShowBorderPanel={setShowBorderPanel}
            borderGeoJSON={borderGeoJSON}
            setBorderGeoJSON={setBorderGeoJSON}
            onMapClick={() => {
              if (isEditorOpen) {
                setIsEditorOpen(false);
              }
            }}
            isUIVisible={isUIVisible && !workspaceCovered}
            isWorkspaceSidebarOpen={workspaceCovered}
            onThemeColorChange={handleThemeColorChange}
            uiDarkMode={uiDarkMode}
            onUiDarkModeChange={handleUiDarkModeChange}
            mapUiChromeOpacity={mapUiChromeOpacity}
            mapUiChromeOpacityBottom={mapUiChromeOpacityBottom}
            mapUiChromeBlurPx={mapUiChromeBlurPx}
            onMapUiChromeOpacityChange={handleMapUiChromeOpacityChange}
            onMapUiChromeOpacityBottomChange={handleMapUiChromeOpacityBottomChange}
            onMapUiChromeBlurPxChange={handleMapUiChromeBlurPxChange}
          />
          )
        ) : viewMode === 'board' ? (
          isWorkspaceProjectDataStale ? (
          workspaceProjectPendingPlaceholder
          ) : (
          <BoardView 
            notes={activeProject.notes || emptyNotes}
            workspaceEditMode={mappingWorkspaceEditMode}
            onWorkspaceEditModeChange={setMappingWorkspaceEditMode}
            onAddNote={addNote}
            onUpdateNote={updateNote}
            onDeleteNote={deleteNote}
            onDeleteNotesBatch={deleteNotesBatch}
            onToggleEditor={setIsEditorOpen}
            frames={activeProject.frames || emptyFrames}
            onUpdateFrames={async (frames) => {
              if (!currentProjectId || !activeProject) return;
              await projectState.updateProject({ ...activeProject, frames });
            }}
            project={activeProject}
            onUpdateProject={projectState.updateProject}
            navigateToCoords={navigateToBoardCoords}
            projectId={currentProjectId || ''}
            onNavigateComplete={() => {
              clearBoardNavigation();
            }}
            onTransformChange={(x: number, y: number, scale: number) => {
              if (currentProjectId) {
                saveBoardPositionDirect(currentProjectId, x, y, scale);
              }
            }}
            onSwitchToMapView={(coords?: { lat: number; lng: number; zoom?: number }) => {
                    // Close editor first to ensure UI state is correct
                    setIsEditorOpen(false);

                    if (coords) {
                      if (currentProjectId) cancelPendingMapLocate(currentProjectId);
                      navigateToMap(coords);
                      setViewMode('map');
                      return;
                    }

                    // GPS locate still in flight / waiting to apply: don't restore
                    // a stale cached camera over it.
                    if (currentProjectId && isMapLocatePending(currentProjectId)) {
                      navigateToMap(undefined);
                      setViewMode('map');
                      return;
                    }

                    // Prepare navigation coordinates
                    let navigationCoords = coords;
                    if (!navigationCoords && currentProjectId) {
                      // Read cached position from previous map session
                      const cached = getViewPositionCache(currentProjectId, 'map');
                      if (cached?.center && cached.zoom) {
                        navigationCoords = {
                          lat: cached.center[0],
                          lng: cached.center[1],
                          zoom: cached.zoom
                        };
                      }
                    }

                    // Set navigation coordinates and switch view
                    navigateToMap(navigationCoords || undefined);
                    setViewMode('map');
                  }
            }
            themeColor={themeColor}
            panelChromeStyle={panelChromeStyle}
            isUIVisible={isUIVisible && !isSidebarOpen}
            chromeHoverBackground={mapChromeHoverBg}
            onThemeColorChange={handleThemeColorChange}
            uiDarkMode={uiDarkMode}
            onUiDarkModeChange={handleUiDarkModeChange}
            mapUiChromeOpacity={mapUiChromeOpacity}
            onMapUiChromeOpacityChange={handleMapUiChromeOpacityChange}
            mapUiChromeOpacityBottom={mapUiChromeOpacityBottom}
            onMapUiChromeOpacityBottomChange={handleMapUiChromeOpacityBottomChange}
            mapUiChromeBlurPx={mapUiChromeBlurPx}
            onMapUiChromeBlurPxChange={handleMapUiChromeBlurPxChange}
            mapStyleId={mapStyle}
          />
          )
        ) : (
          isWorkspaceProjectDataStale ? (
          workspaceProjectPendingPlaceholder
          ) : (
          <TableView 
            project={activeProject}
            onUpdateNote={updateNote}
            onDeleteNote={deleteNote}
            onToggleEditor={setIsEditorOpen}
            onSwitchToBoardView={(coords?: { x: number; y: number }) => {
              setIsEditorOpen(false);
              if (coords) {
                navigateToBoard(coords);
              }
              setViewMode('board');
            }}
            onSwitchToMapView={(coords?: { lat: number; lng: number; zoom?: number }) => {
                    setIsEditorOpen(false);
                    if (coords && currentProjectId) cancelPendingMapLocate(currentProjectId);
                    navigateToMap(coords);
                    setViewMode('map');
                  }
            }
            themeColor={themeColor}
            panelChromeStyle={panelChromeStyle}
            isUIVisible={isUIVisible && !isSidebarOpen}
            chromeHoverBackground={mapChromeHoverBg}
            onThemeColorChange={handleThemeColorChange}
            uiDarkMode={uiDarkMode}
            onUiDarkModeChange={handleUiDarkModeChange}
            mapUiChromeOpacity={mapUiChromeOpacity}
            onMapUiChromeOpacityChange={handleMapUiChromeOpacityChange}
            mapUiChromeOpacityBottom={mapUiChromeOpacityBottom}
            onMapUiChromeOpacityBottomChange={handleMapUiChromeOpacityBottomChange}
            mapUiChromeBlurPx={mapUiChromeBlurPx}
            onMapUiChromeBlurPxChange={handleMapUiChromeBlurPxChange}
            mapStyleId={mapStyle}
            projectId={currentProjectId ?? ''}
            onUpdateProject={projectState.updateProject}
          />
          )
        )}
          </>
        ) : plazaReady && plaza ? (
          <section data-plaza-host data-preview={incoming?true:undefined} aria-label={msg("广场")} className="relative h-full w-full">
            <div className="h-full w-full" inert={!incoming}>
            <MapView previewPoint={incoming} key={plaza.id} project={plaza}
              workspaceEditMode={plazaEdit} onWorkspaceEditModeChange={setPlazaEdit}
              onToggleEditor={open=>{

                if(!open && incoming)dismissPreview();
              }} onUpdateProject={savePlaza}
              onAddNote={note => incoming ? acceptPreview(note) : changePlazaNote(note.id, note)}
              onUpdateNote={note => changePlazaNote(note.id, note)}
              onDeleteNote={id => changePlazaNote(id)}
              themeColor={themeColor} mapStyleId={mapStyle} uiDarkMode={uiDarkMode}
              isUIVisible={!workspaceCovered} isWorkspaceSidebarOpen={workspaceCovered} />
            </div>
          </section>
        ) : isProjectEnterTransition || isLoadingProject ? (
          workspaceProjectPendingPlaceholder
        ) : (
          <div className="h-full min-h-0 flex-1 bg-gray-100" aria-hidden />
        )}
        </WorkspaceErrorBoundary>
        </Suspense>
        {workspaceCovered && framed && !roomsOpen && !inProjectHomeTransition && (
          <button type="button" aria-label={workspacePreview ? msg("全屏打开广场") : msg("收起项目栏")}
            className="absolute inset-0 z-[3000] w-full cursor-pointer touch-manipulation bg-transparent focus-visible:ring-2 focus-visible:ring-inset"
            data-expand-workspace=""
            onClick={event => { if (event.detail === 0) void expandWorkspace(); }} />
        )}
      </MotionDiv>

      <WorkspaceToolbar
        visible={!roomsOpen && !isEditorOpen && !!activeProject && !mappingWorkspaceEditMode && isUIVisible && !isSidebarOpen}
        opacity={mapUiChromeOpacity} blur={mapUiChromeBlurPx}
        containerRef={mobileViewSwitcherRef} expanded={isMobileViewSwitcherExpanded}
      >
        <WorkspaceToolbarItem icon={MapIcon} label="Mapping" themeColor={themeColor}
          selected={viewMode === 'map'} onClick={() => handleWorkspaceViewTabClick('map')} />
        <WorkspaceToolbarItem icon={Grid} label="Board" themeColor={themeColor}
          selected={viewMode === 'board'} onClick={() => handleWorkspaceViewTabClick('board')} />
        <WorkspaceToolbarItem icon={Table2} label="Table" themeColor={themeColor}
          selected={viewMode === 'table'} onClick={() => handleWorkspaceViewTabClick('table')} />
      </WorkspaceToolbar>
            </div>
        </div>
      </div>

    </div>
    </ChromeAppearanceContext.Provider>
  );
}

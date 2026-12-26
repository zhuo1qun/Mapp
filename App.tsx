import { loadEditorResource } from './utils/resources/featureResources';
import {SubsetWindow} from './components/SubsetWindow';
import {decodePoints,pointData,isPointLink,encodePoints} from './utils/clipboard/pointCode';
import {buildNewNotesFromProjectJsonRaws} from './utils/import/projectDataImport';
import {ChromeFloatingToolbar} from './components/ui/ChromeFloatingToolbar';
import { loadProject as readPlaza } from './utils/persistence/storage';
import { ProjectStorageDialog } from './components/ui/ProjectStorageDialog';

import React, { lazy, Suspense, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Map as MapIcon, Grid, Menu, Loader2, Table2, Cloud, CloudOff, CheckCircle2, AlertCircle, Plus } from 'lucide-react';
import { AnimatePresence } from 'framer-motion';
import { MotionDiv } from './components/ui/MotionDiv';
import { WorkspaceChromePresence } from './components/ui/WorkspaceChromePresence';
import { Note, ViewMode, Project } from './types';
import { get, set } from 'idb-keyval';
import {
  MAP_STYLE_OPTIONS,
  PROJECT_ENTER_SETTLE_MS,
  PROJECT_OPEN_OVERLAY_FADE_S,
  PROJECT_OPEN_SLIDE_DURATION_S,
  PROJECT_OPEN_SLIDE_EASE,
  PROJECT_RETURN_HOME_SELECTION_DURATION_S,
  PROJECT_RETURN_HOME_LIST_MOVE_DURATION_S,
  PROJECT_SIDEBAR_DRAWER_WIDTH_PX,
  PROJECT_SIDEBAR_DOCKED_WIDTH_PX,
  PROJECT_LIST_MAX_WIDTH_PX,
  PROJECT_SIDEBAR_FIXED_WIDTH_MIN_VIEWPORT_PX
} from './constants';
import { useProjectState } from './components/hooks/useProjectState';
import { useViewState } from './components/hooks/useViewState';
import { useAppState } from './components/hooks/useAppState';
import { 
  syncProjectsToCloud, 
  loadProjectsFromCloud, 
  mergeProjects, 
  shouldSync,
  getLastSyncTime,
  type SyncStatus 
} from './utils/persistence/sync';
import {
  migrateFromOldFormat,
  deleteImage,
  deleteSketch,
  getViewPositionCache,
  clearViewPositionCache,
  checkStorageUsage,
  checkStorageDetails,
  analyzeStorageRedundancy,
  cleanupCorruptedImages,
  loadNoteImages,
  loadAllProjects,
  saveUserProject,
  ProjectSummary
} from './utils/persistence/storage';
import {
  mapChromeSurfaceStyle,
  mapChromeHoverBackground,
  mapChromeControlStyle,
  mapChromeControlHoverBackground,
  resolveChromeAppearance,
  DEFAULT_MAP_UI_CHROME_OPACITY,
  DEFAULT_MAP_UI_CHROME_OPACITY_BOTTOM,
  DEFAULT_MAP_UI_CHROME_BLUR_PX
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
import { afterNextPaint, waitForAnimation } from './utils/ui/animationTiming';
import { dismissWorkspaceTransients } from './utils/ui/workspaceTransientDismiss';
import { hasSupabaseClientConfig, isSupabaseEnabled } from './utils/supabaseEnv';
import { loadBoardResource, loadMapResource, loadTableResource } from './utils/resources/featureResources';
import { installVisualViewportInsets } from './utils/ui/visualViewportInsets';
import { resolveAppViewportSurface, viewportSurfaceMetaColor } from './utils/ui/viewportSurface';
import { dispatchWorkspacePageResume } from './utils/ui/workspacePageLifecycle';

type ProjectEnterMode = 'from-home' | 'project-switch' | 'steady';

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

  const [sidebarExpandingToHome, setSidebarExpandingToHome] = useState(false);
  /** 回主页：先取消选中当前项目卡，完成后再展开侧栏。 */
  const [returnHomeClearingSelection, setReturnHomeClearingSelection] = useState(false);
  /** 在项目内切换到另一项目时：先全宽展开再给关闭动画，避免「直接收起」难以感知是否切换成功 */
  const [sidebarExpandForProjectSwitch, setSidebarExpandForProjectSwitch] = useState(false);
  /** 进入项目收束段：宽度先收到抽屉，全屏壳布局延后到宽度动画结束再卸，避免生硬同切 */
  const [projectEnterCollapsing, setProjectEnterCollapsing] = useState(false);
  /** 从主页点进项目：先进入工作区壳层，左侧由全宽收束为侧栏（非从屏幕外滑入） */
  const [pendingEnterWorkspaceFromHome, setPendingEnterWorkspaceFromHome] = useState(false);
  const [sidebarDockedInline, setSidebarDockedInline] = useState(false);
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
      if(!id||!code||code.length>64){alert('房间邀请链接不完整');return}
      if(import.meta.env.VITE_ROOMS_ENABLED!=='true'){alert('当前版本尚未开启协作房间');return}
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
      void import('./components/InviteRoom').then(m=>m.pruneClosedRooms()).catch(()=>{});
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
  const [openingRoom,setOpeningRoom]=useState<string>();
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
  const expandToHomeProjectIdRef = useRef<string | null>(null);
  /**
   * 窄屏主页→项目：进入/收束全程留在 docked，结束后再交接 overlay。
   * 用 ref 避免额外 state；与 projectEnterCollapsing 同帧读取即可。
   */
  const enterFromHomeKeepDockedRef = useRef(false);

  const viewState = useViewState();
  const appState = useAppState();

  // Extract commonly used values for easier access
  const {
    projects,
    projectSummaries,
    activeProject,
    currentProjectId,
    setCurrentProjectId,
    setActiveProject,
    duplicateProject,
    isLoading,
    setIsLoading,
    isLoadingProject,
    setIsLoadingProject,
    loadingProgress,
    setLoadingProgress,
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
    isSidebarOpen,
    setIsSidebarOpen,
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
    isRouteMode,
    setIsRouteMode,
    waypoints,
    setWaypoints
  } = appState;

  const [projectSidebarLargeViewport, setProjectSidebarLargeViewport] = useState(() =>
    typeof window !== 'undefined' &&
      window.matchMedia(`(min-width: ${PROJECT_SIDEBAR_FIXED_WIDTH_MIN_VIEWPORT_PX}px)`).matches
  );
  const projectSidebarLargeViewportRef = useRef(projectSidebarLargeViewport);
  projectSidebarLargeViewportRef.current = projectSidebarLargeViewport;
  const [viewportWidthPx, setViewportWidthPx] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : PROJECT_LIST_MAX_WIDTH_PX
  );
  useEffect(() => {
    const mq = window.matchMedia(`(min-width: ${PROJECT_SIDEBAR_FIXED_WIDTH_MIN_VIEWPORT_PX}px)`);
    const onMq = () => setProjectSidebarLargeViewport(mq.matches);
    const onResize = () => setViewportWidthPx(window.innerWidth);
    onMq();
    onResize();
    mq.addEventListener('change', onMq);
    window.addEventListener('resize', onResize);
    return () => {
      mq.removeEventListener('change', onMq);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  const inProjectHomeTransition =
    pendingEnterWorkspaceFromHome ||
    returnHomeClearingSelection ||
    sidebarExpandingToHome ||
    sidebarExpandForProjectSwitch ||
    projectEnterCollapsing;

  /** 点击项目进入/切换：含展开、加载、收束整段中间态 */
  const isProjectEnterTransition =
    pendingEnterWorkspaceFromHome ||
    sidebarExpandForProjectSwitch ||
    projectEnterCollapsing;

  /** 仅「保持全宽」：展开+加载；收束时改为抽屉宽以驱动宽度动画 */
  const isProjectEnterFullWidth =
    (pendingEnterWorkspaceFromHome || sidebarExpandForProjectSwitch) &&
    !projectEnterCollapsing;

  const projectEnterExpandMs = useMemo(
    () => Math.round(PROJECT_OPEN_SLIDE_DURATION_S * 1000),
    []
  );

  /**
   * 项目进入前半段：维持原有的全宽展开与两帧绘制等待。
   * 各入口仅决定来源模式与是否需要展开，避免把同一节奏复制到新建/导入路径。
   */
  const beginProjectEnter = useCallback(
    async ({
      projectId,
      mode,
      waitForExpand,
      setCurrentId
    }: {
      projectId: string;
      mode: ProjectEnterMode;
      waitForExpand: boolean;
      setCurrentId: boolean;
    }) => {
      setSidebarExpandingToHome(false);
      setProjectEnterCollapsing(false);
      enterFromHomeKeepDockedRef.current = mode === 'from-home';
      setSidebarDockedInline(true);
      setIsSidebarOpen(true);
      setPendingEnterWorkspaceFromHome(mode === 'from-home');
      setSidebarExpandForProjectSwitch(mode === 'project-switch');

      if (setCurrentId) setCurrentProjectId(projectId);
      if (!waitForExpand) return;

      await afterNextPaint();
      await waitForAnimation(projectEnterExpandMs);
    },
    [projectEnterExpandMs, setCurrentProjectId, setIsSidebarOpen]
  );

  /** 项目进入后半段：全宽短暂停留后收束为侧栏。 */
  const completeProjectEnter = useCallback(async () => {
    await waitForAnimation(projectEnterExpandMs + PROJECT_ENTER_SETTLE_MS);
    setIsSidebarOpen(true);
    setSidebarDockedInline(true);
    setProjectEnterCollapsing(true);
    setPendingEnterWorkspaceFromHome(false);
    setSidebarExpandForProjectSwitch(false);

    await afterNextPaint();
    await waitForAnimation(projectEnterExpandMs);
    enterFromHomeKeepDockedRef.current = false;
    setProjectEnterCollapsing(false);
  }, [projectEnterExpandMs, setIsSidebarOpen]);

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

  const atSteadyProjectHome = !roomId && !activeProject && !inProjectHomeTransition;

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
      }catch{setLinkOpening(false);alert('无法读取分享链接，请检查链接是否完整。')}
    };
    receive();window.addEventListener('hashchange',receive);
    return ()=>window.removeEventListener('hashchange',receive);
  },[activeProject?.id,roomId]);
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
          alert('广场已保存这个点位');setPlaza(latest);
        }else await savePlaza({...latest,notes:[...latest.notes,edited]});
        setSidebarDockedInline(true);
        setIsSidebarOpen(true);
        dismissPreview();
        window.setTimeout(() => void projectState.loadProjects(), Math.ceil(PROJECT_OPEN_SLIDE_DURATION_S * 1000) + 80);
      };
      if(navigator.locks)await navigator.locks.request('mapp-plaza-'+plazaId,save);else await save();
    }catch(error){alert('保存失败，请重试');throw error}finally{setReceiving(false)}
  }
  const vertical = !projectSidebarLargeViewport;
  const [viewportH,setViewportH]=useState(window.innerHeight);
  useEffect(()=>{
    const resize=()=>setViewportH(window.innerHeight);
    window.addEventListener('resize',resize);
    return ()=>window.removeEventListener('resize',resize);
  },[]);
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

  const projectSidebarDrawerWidthPx = useMemo(() => {
    if (plazaReady) return Math.round(viewportWidthPx * 0.62);
    // 用数值 px，避免 '100%' ↔ 'min(62vw, Npx)' 无法插值导致收束瞬切
    if (atSteadyProjectHome || sidebarExpandingToHome || isProjectEnterFullWidth) {
      return viewportWidthPx;
    }
    return projectSidebarLargeViewport
      ? PROJECT_SIDEBAR_DOCKED_WIDTH_PX
      : Math.min(PROJECT_SIDEBAR_DRAWER_WIDTH_PX, Math.max(0, viewportWidthPx - 48));
  }, [
    isProjectEnterFullWidth,
    sidebarExpandingToHome,
    atSteadyProjectHome,
    projectSidebarLargeViewport,
    viewportWidthPx, plazaReady
  ]);

  const framed = (plazaReady && !incoming) || (isSidebarOpen && (vertical || sidebarDockedInline) && !sidebarExpandingToHome && !isProjectEnterFullWidth && (!!activeProject || !!roomId));
  const projectSidebarIsFullWidth =
    atSteadyProjectHome || isProjectEnterFullWidth || sidebarExpandingToHome;
  /**
   * 宽屏始终 docked；窄屏稳定主页 docked，项目内 overlay。
   * 过渡期不换壳：回主页/项目切换留在 overlay 上改 width；仅「主页进项目」全程 docked（含收束）。
   */
  const projectSidebarIsDocked = vertical ||
    sidebarDockedInline &&
    (projectSidebarLargeViewport ||
      atSteadyProjectHome ||
      pendingEnterWorkspaceFromHome ||
      (projectEnterCollapsing && enterFromHomeKeepDockedRef.current));

  const { handleDataImport: handleProjectDataImport } = useDataImport({
    project: activeProject as Project,
    onUpdateProject: async (p) => {
      await projectState.updateProject(p);
    }
  });
  const { handleCsvImport: handleProjectCsvImport } = useCsvImport({
    project: activeProject as Project,
    onUpdateProject: async (p) => {
      await projectState.updateProject(p);
    }
  });
  const tableGraphDataFileDrop = useFileDrop({
    isEditorOpen,
    handleImageImport: () => {},
    handleDataImport: handleProjectDataImport,
    handleCsvImport: handleProjectCsvImport,
    dataOnly: true
  });



  // Load complete project data with progress

  // Convert ProjectSummary to basic Project for display
  const summariesToProjects = useCallback((summaries: ProjectSummary[]): Project[] => {
    return summaries.map(summary => ({
      id: summary.id,
      name: summary.name,
      type: summary.type,
      createdAt: summary.createdAt,
      backgroundImage: undefined,
      notes: [], // Empty for now, will be loaded when selected
      frames: [],
      backgroundOpacity: 1,
      themeColor: themeColor
    }));
  }, []);
  
  const closeProjectSidebar = useCallback((openingProject = false) => {
    setSidebarExpandForProjectSwitch(false);
    setPendingEnterWorkspaceFromHome(false);
    setProjectEnterCollapsing(false);
    if (!openingProject && !activeProject && !roomId) {
      // 无项目时侧栏即启动页：保持全宽 docked，不收到「空工作区」
      setIsSidebarOpen(true);
      setSidebarDockedInline(true);
      return;
    }
    setSidebarDockedInline(false);
    setIsSidebarOpen(false);
  }, [activeProject,roomId]);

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

  /**
   * 进入项目节奏：动画（切全屏）→ 加载 → 动画（收束进项目）
   * 收束时先只改宽度，全屏壳布局等宽度动画结束后再卸，避免与宽度动画同帧硬切。
   */
  const workspacePreview = Boolean(plazaReady && !incoming);
  const workspaceCovered = workspacePreview || (isSidebarOpen && !plazaReady);
  const openingPreview = useRef(false);
  const expandWorkspace = async () => {
    if (openingPreview.current || inProjectHomeTransition) return;
    if (!workspacePreview || !plaza) {
      closeProjectSidebar();
      return;
    }
    openingPreview.current = true;
    try {
      if (await projectState.selectProject(plaza.id)) {
        setViewMode('map');
        closeProjectSidebar(true);
      }
    } finally {
      openingPreview.current = false;
    }
  };

  const handleSelectProject = useCallback(async (id: string) => {
    if (currentProjectId === id) {
      closeProjectSidebar();
      return;
    }
    if (
      pendingEnterWorkspaceFromHome ||
      sidebarExpandForProjectSwitch ||
      projectEnterCollapsing
    ) {
      return;
    }

    const fromHome = !currentProjectId;
    const switchingProject = !!currentProjectId && currentProjectId !== id;
    const previousProjectId = currentProjectId;

    clearMapNavigation();
    clearBoardNavigation();

    // —— 1) 先切到全屏中间态（此时还不加载）——
    await beginProjectEnter({
      projectId: id,
      mode: fromHome ? 'from-home' : switchingProject ? 'project-switch' : 'steady',
      waitForExpand: true,
      setCurrentId: true
    });

    // —— 2) 全屏已就位，开始加载 ——
    const loaded = await projectState.selectProject(id);
    if (!loaded) {
      if (fromHome) {
        setCurrentProjectId(null);
        setPendingEnterWorkspaceFromHome(false);
        enterFromHomeKeepDockedRef.current = false;
      } else {
        setCurrentProjectId(previousProjectId);
        setSidebarExpandForProjectSwitch(false);
      }
      setProjectEnterCollapsing(false);
      return;
    }

    // —— 3) 加载完成后先停在全屏一拍，再收束 ——
    await completeProjectEnter();
  }, [
    currentProjectId,
    pendingEnterWorkspaceFromHome,
    sidebarExpandForProjectSwitch,
    projectEnterCollapsing,
    projectState,
    clearMapNavigation,
    clearBoardNavigation,
    closeProjectSidebar,
    beginProjectEnter,
    completeProjectEnter
  ]);

  const openRoomProject = async (id?:string) => {
    if(openingRoom || isProjectEnterTransition)return;
    if(id && id===roomId)return closeProjectSidebar();
    if(id){
      setOpeningRoom(id);
      clearMapNavigation();
      clearBoardNavigation();
      await beginProjectEnter({projectId:id,mode:roomId || currentProjectId?'project-switch':'from-home',waitForExpand:true,setCurrentId:false});
    }
    setRoomTarget(id);
    changeRooms(true);
  };
  const finishRoomRestore = () => {
    setOpeningRoom(undefined);
    setSidebarExpandForProjectSwitch(false);
    setPendingEnterWorkspaceFromHome(false);
    enterFromHomeKeepDockedRef.current=false;
  };

  const handleBackToHome = useCallback(() => {
    if (sidebarExpandingToHome || returnHomeClearingSelection) return;
    // 窄屏留在 overlay、宽屏留在 docked：只改 width 拉到全屏，不换壳（避免先收到 0 再展开）。
    setSidebarExpandForProjectSwitch(false);
    setPendingEnterWorkspaceFromHome(false);
    setProjectEnterCollapsing(false);
    setIsSidebarOpen(true);
    if (projectSidebarLargeViewport) {
      setSidebarDockedInline(true);
    }
    expandToHomeProjectIdRef.current = roomId ?? currentProjectId;
    setReturnHomeClearingSelection(true);
  }, [
    sidebarExpandingToHome,
    returnHomeClearingSelection,
    currentProjectId,roomId,
    projectSidebarLargeViewport,
    setIsSidebarOpen
  ]);

  useEffect(() => {
    if (!returnHomeClearingSelection || sidebarExpandingToHome) return;
    const id = window.setTimeout(() => {
      setSidebarExpandingToHome(true);
    }, Math.round(PROJECT_RETURN_HOME_SELECTION_DURATION_S * 1000));
    return () => window.clearTimeout(id);
  }, [returnHomeClearingSelection, sidebarExpandingToHome]);

  useEffect(() => {
    if (!sidebarExpandingToHome) return;
    const expandMs = Math.round(PROJECT_OPEN_SLIDE_DURATION_S * 1000);
    const verticalMoveMs = Math.round(PROJECT_RETURN_HOME_LIST_MOVE_DURATION_S * 1000);
    // 选中态已在展开前播完；这里等侧栏宽度与 Hero/列表落位走完再切主页数据。
    const ms = Math.max(expandMs * 2 + 80, verticalMoveMs + 80);
    const id = window.setTimeout(() => {
      const pid = expandToHomeProjectIdRef.current;
      expandToHomeProjectIdRef.current = null;
      if (pid) clearViewPositionCache(pid);
      clearMapNavigation();
      clearBoardNavigation();
      if(archivePending.current){archivePending.current=false;void projectState.loadProjects()}
      setRoomsOpen(false);setRoomId(null);
      setCurrentProjectId(null);
      setActiveProject(null);
      setIsSidebarOpen(true);
      setSidebarDockedInline(true);
      /** 先保留 sidebarExpandingToHome，下一帧再关 transitionListOnly：列表与主页共用 expand 壳与同一套 scroll 区，避免整块列表瞬切 */
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setSidebarExpandingToHome(false);
          setReturnHomeClearingSelection(false);
          setSidebarExpandForProjectSwitch(false);
          setPendingEnterWorkspaceFromHome(false);
          setProjectEnterCollapsing(false);
        });
      });
    }, ms);
    return () => window.clearTimeout(id);
  }, [
    sidebarExpandingToHome,
    clearMapNavigation,
    clearBoardNavigation,
    setCurrentProjectId,
    setActiveProject,
    setIsSidebarOpen
  ]);

  /** 稳定无项目：全宽 docked 侧栏即启动页 */
  useEffect(() => {
    if (isLoading) return;
    if (
      !roomId && !activeProject &&
      !pendingEnterWorkspaceFromHome &&
      !sidebarExpandingToHome &&
      !sidebarExpandForProjectSwitch
    ) {
      setSidebarDockedInline(true);
      setIsSidebarOpen(true);
    }
  }, [
    isLoading,
    activeProject,roomId,
    pendingEnterWorkspaceFromHome,
    sidebarExpandingToHome,
    sidebarExpandForProjectSwitch
  ]);

  // Cloud Sync State
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const syncTimeoutRef = useRef<NodeJS.Timeout | null>(null);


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

  /** 侧栏打开且非全宽时，工作区 UI 以侧栏右缘为左界（CSS --workspace-ui-left-inset） */
  useEffect(() => {
    const root = document.documentElement;
    const computeInsetPx = () => {
      const sidebarVisible =
        isUIVisible && isSidebarOpen && projectSidebarIsDocked && !projectSidebarIsFullWidth;
      if (vertical || incoming || !sidebarVisible) return 0;
      return PROJECT_SIDEBAR_DOCKED_WIDTH_PX;
    };
    const apply = () => {
      root.style.setProperty('--workspace-ui-left-inset', `${Math.round(computeInsetPx())}px`);
    };
    apply();
    window.addEventListener('resize', apply);
    return () => {
      window.removeEventListener('resize', apply);
      root.style.setProperty('--workspace-ui-left-inset', '0px');
    };
  }, [
    isUIVisible,
    isSidebarOpen,
    projectSidebarIsDocked,
    projectSidebarIsFullWidth,
    incoming,
    projectSidebarLargeViewport
  ]);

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
          <span className="text-sm font-medium">加载项目…</span>
        </>
      )}
    </div>
  );

  const projectManagerLazyFallback = (
    <ModuleLoadProgress
      title="正在加载项目模块"
      description="正在准备项目列表与工作区"
      icon={<Grid size={22} aria-hidden />}
      themeColor={themeColor}
    />
  );

  const workspaceModuleMeta = useMemo(() => {
    if (viewMode === 'map') {
      return { title: '正在加载地图模块', icon: <MapIcon size={22} aria-hidden /> };
    }
    if (viewMode === 'board') {
      return { title: '正在加载画布模块', icon: <Grid size={22} aria-hidden /> };
    }
    return { title: '正在加载表格模块', icon: <Table2 size={22} aria-hidden /> };
  }, [viewMode]);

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
  const [mapStyle, setMapStyle] = useState<string>('carto-light-nolabels');

  const [mapUiChromeOpacity, setMapUiChromeOpacity] = useState(DEFAULT_MAP_UI_CHROME_OPACITY);
  const [mapUiChromeOpacityBottom, setMapUiChromeOpacityBottom] = useState(
    DEFAULT_MAP_UI_CHROME_OPACITY_BOTTOM
  );
  const [mapUiChromeBlurPx, setMapUiChromeBlurPx] = useState(DEFAULT_MAP_UI_CHROME_BLUR_PX);
  const [uiDarkMode, setUiDarkMode] = useState(false);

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

  const mapViewSwitcherChromeStyle = mapChromeControlStyle(
    mapUiChromeOpacity,
    mapUiChromeBlurPx,
    chromeAppearance
  );
  const mapViewSwitcherInactiveStyle = { color: mapViewSwitcherChromeStyle.color };
  const mapViewSwitcherInactiveClass = 'ui-map-chrome-view-switcher-tab';
  const mapViewSwitcherStyle = {
    ...mapViewSwitcherChromeStyle,
    '--map-chrome-tab-hover-bg': mapChromeControlHoverBackground(
      mapUiChromeOpacity,
      chromeAppearance
    )
  };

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

  // Load Theme Color from IndexedDB
  useEffect(() => {
    const loadThemeColor = async () => {
      try {
        const savedColor = await get<string>('mapp-theme-color');
        if (savedColor) {
          setThemeColor(savedColor);
          // Update CSS variables
          const darkR = Math.max(0, Math.floor(parseInt(savedColor.slice(1, 3), 16) * 0.9));
          const darkG = Math.max(0, Math.floor(parseInt(savedColor.slice(3, 5), 16) * 0.9));
          const darkB = Math.max(0, Math.floor(parseInt(savedColor.slice(5, 7), 16) * 0.9));
          const darkHex = '#' + [darkR, darkG, darkB].map(x => {
            const hex = x.toString(16);
            return hex.length === 1 ? '0' + hex : hex;
          }).join('').toUpperCase();
          
          document.documentElement.style.setProperty('--theme-color', savedColor);
          document.documentElement.style.setProperty('--theme-color-dark', darkHex);
          
          // Update meta theme-color
          const metaThemeColor = document.querySelector('meta[name="theme-color"]');
          if (metaThemeColor) {
            metaThemeColor.setAttribute('content', savedColor);
          }
        }
      } catch (err) {
        console.error("Failed to load theme color", err);
      }
    };
    loadThemeColor();
  }, []);

  // Load Map Style from IndexedDB
  useEffect(() => {
    const loadMapStyle = async () => {
      try {
        const savedStyle = await get<string>('mapp-map-style');
        if (savedStyle) {
          setMapStyle(savedStyle);
        }
      } catch (err) {
        console.error("Failed to load map style", err);
      }
    };
    loadMapStyle();
  }, []);

  useEffect(() => {
    const loadMapUiChrome = async () => {
      try {
        const savedOpacity = await get<number>('mapp-map-ui-chrome-opacity');
        if (typeof savedOpacity === 'number' && !Number.isNaN(savedOpacity)) {
          setMapUiChromeOpacity(Math.min(1, Math.max(0.15, savedOpacity)));
        }
        const savedOpacityBottom = await get<number>('mapp-map-ui-chrome-opacity-bottom');
        if (typeof savedOpacityBottom === 'number' && !Number.isNaN(savedOpacityBottom)) {
          setMapUiChromeOpacityBottom(Math.min(1, Math.max(0.15, savedOpacityBottom)));
        } else if (typeof savedOpacity === 'number' && !Number.isNaN(savedOpacity)) {
          // 旧版本只有一个透明度；首次升级保持上下相同，避免材质突然变化。
          setMapUiChromeOpacityBottom(Math.min(1, Math.max(0.15, savedOpacity)));
        }
        const savedBlur = await get<number>('mapp-map-ui-chrome-blur-px');
        if (typeof savedBlur === 'number' && !Number.isNaN(savedBlur)) {
          setMapUiChromeBlurPx(Math.min(48, Math.max(0, Math.round(savedBlur))));
        }
        const savedDark = await get<boolean>('mapp-ui-dark-mode');
        if (typeof savedDark === 'boolean') {
          setUiDarkMode(savedDark);
        }
      } catch (err) {
        console.error('Failed to load map UI chrome settings', err);
      }
    };
    loadMapUiChrome();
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

  // Load Projects from IndexedDB and Cloud
  useEffect(() => {
    const loadProjects = async () => {
      try {
        // 1. 快速加载项目（只显示项目列表）
        await projectState.loadProjects();
        
        // 2. 后台执行所有维护和同步任务（不阻塞UI）
        setTimeout(async () => {
          try {
            // 检查存储使用情况和详情
            const storageUsage = await checkStorageUsage();
            if (storageUsage) {
              console.log(`Storage usage: ${storageUsage.used.toFixed(2)}MB used, ${storageUsage.available.toFixed(2)}MB available (${storageUsage.percentage.toFixed(1)}%)`);
              if (storageUsage.percentage > 80) {
                console.warn('Storage usage is high, images may be automatically cleaned up by browser');
              }
            }

            // 检查存储详情
            const storageDetails = await checkStorageDetails();
            if (storageDetails) {
              console.log('Storage details:', {
                totalKeys: storageDetails.totalKeys,
                images: storageDetails.imageKeys,
                sketches: storageDetails.sketchKeys,
                projects: storageDetails.projectKeys,
                totalImageSize: `${storageDetails.totalImageSize.toFixed(2)}MB`,
                largestImages: storageDetails.largestImages.slice(0, 5).map(img =>
                  `${img.key.split('-').pop()}: ${img.size.toFixed(2)}MB`
                )
              });
            }

            // 分析存储冗余
            const redundancyAnalysis = await analyzeStorageRedundancy();
            if (redundancyAnalysis) {
              console.log('Storage redundancy analysis:', {
                uniqueImages: redundancyAnalysis.uniqueImages,
                duplicateImages: redundancyAnalysis.duplicateImages,
                uniqueSketches: redundancyAnalysis.uniqueSketches,
                duplicateSketches: redundancyAnalysis.duplicateSketches,
                redundantSpace: `${redundancyAnalysis.redundantSpace.toFixed(2)}MB`,
                topDuplicateGroups: redundancyAnalysis.duplicateGroups.slice(0, 3).map(group => ({
                  hash: group.hash.substring(0, 8),
                  count: group.count,
                  totalSize: `${group.size.toFixed(2)}MB`,
                  ids: group.ids.slice(0, 3).join(', ') + (group.ids.length > 3 ? '...' : '')
                }))
              });
        }
        
            // 数据迁移（后台执行）
            await migrateFromOldFormat();

            // 保守清理明显损坏的数据（后台执行）
            const cleanupResult = await cleanupCorruptedImages();
            if (cleanupResult.imagesCleaned > 0 || cleanupResult.sketchesCleaned > 0) {
              console.log(`Cleaned ${cleanupResult.imagesCleaned} corrupted images and ${cleanupResult.sketchesCleaned} corrupted sketches`);
            }
        
            // 云端同步（后台执行）
        // 服务暂停时，即使环境仍留有密钥也不发起任何云端请求。
        const hasSupabaseConfig = hasSupabaseClientConfig();
        
        if (hasSupabaseConfig) {
          try {
            setSyncStatus('syncing');
            const cloudResult = await loadProjectsFromCloud();
            
            if (cloudResult.success && cloudResult.projects) {
              // 旧图谱项目已迁出；不要在云端合并时重新带回 Mapping，下一次同步会覆盖云端旧列表。
              const cloudMappingProjects = cloudResult.projects.filter(
                (project) => (project as { projectKind?: unknown }).projectKind !== 'graph'
              );
                  // 获取完整的本地项目数据用于合并
                  const fullLocalProjects = await loadAllProjects(true);
              // 合并本地和云端数据
                  const merged = mergeProjects(fullLocalProjects, cloudMappingProjects);
              
              // 如果合并后的数据与本地不同，更新本地
                  const localIds = new Set(fullLocalProjects.map(p => p.id));
              const mergedIds = new Set(merged.map(p => p.id));
                  const hasChanges = fullLocalProjects.length !== merged.length ||
                [...localIds].some(id => !mergedIds.has(id)) ||
                merged.some(p => {
                      const local = fullLocalProjects.find(lp => lp.id === p.id);
                  return !local || (local.version || 0) < (p.version || 0);
                });
        
              if (hasChanges) {
                // Note: Projects are now managed by useProjectState hook
                // Update project summaries
                await projectState.loadProjects();
              }
              
              // 如果云端有更新，同步到云端
              if (!cloudResult.isNewDevice) {
                await syncProjectsToCloud(merged);
              }
              
              setSyncStatus('success');
              setTimeout(() => setSyncStatus('idle'), 2000);
            } else if (cloudResult.error) {
              console.warn('Cloud load failed, using local data:', cloudResult.error);
              setSyncStatus('error');
              setSyncError(cloudResult.error);
              setTimeout(() => {
                setSyncStatus('idle');
                setSyncError(null);
              }, 3000);
        } else {
              // 新设备，上传本地数据到云端
                  const fullLocalProjects = await loadAllProjects(true);
                  if (fullLocalProjects.length > 0) {
                    await syncProjectsToCloud(fullLocalProjects);
              }
              setSyncStatus('success');
              setTimeout(() => setSyncStatus('idle'), 2000);
            }
          } catch (err) {
            console.error("云端同步失败:", err);
            setSyncStatus('error');
            setSyncError(err instanceof Error ? err.message : '同步失败');
            setTimeout(() => {
              setSyncStatus('idle');
              setSyncError(null);
            }, 3000);
             }
        }
          } catch (error) {
            console.warn('Background tasks failed:', error);
          }
        }, 200);
      } catch (err) {
        console.error("Failed to load projects", err);
        setIsLoading(false);
      }
    };
    loadProjects();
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

  // Save to IndexedDB and Cloud
  useEffect(() => {
    if (!isLoading && projects.length > 0) {
      // Note: Projects are now automatically saved by useProjectState hook
      
      // 2. 延迟同步到云端（服务暂停时该分支完全跳过）
      const hasSupabaseConfig = hasSupabaseClientConfig();
      
      if (hasSupabaseConfig) {
        if (syncTimeoutRef.current) {
          clearTimeout(syncTimeoutRef.current);
        }
        
        syncTimeoutRef.current = setTimeout(async () => {
          if (shouldSync()) {
            try {
              setSyncStatus('syncing');
              const result = await syncProjectsToCloud(projects);
              
              if (result.success) {
                setSyncStatus('success');
                setTimeout(() => setSyncStatus('idle'), 2000);
              } else {
                setSyncStatus('error');
                setSyncError(result.error || '同步失败');
                setTimeout(() => {
                  setSyncStatus('idle');
                  setSyncError(null);
                }, 3000);
              }
            } catch (err) {
              console.error("云端同步失败:", err);
              setSyncStatus('error');
              setSyncError(err instanceof Error ? err.message : '同步失败');
              setTimeout(() => {
                setSyncStatus('idle');
                setSyncError(null);
              }, 3000);
            }
          }
        }, 2000); // 2秒后同步
      }
    }
    
    return () => {
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
      }
    };
  }, [projects, isLoading]);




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

  const handleCreateProject = async (project: Project) => {
    const enteringFromHome = !currentProjectId;
    const hasImportedPayload =
      (project.notes?.length ?? 0) > 0 ||
      (project.frames?.length ?? 0) > 0;

    const runEnterRhythm = async (projectId: string) => {
      await beginProjectEnter({
        projectId,
        mode: enteringFromHome ? 'from-home' : 'steady',
        waitForExpand: enteringFromHome,
        setCurrentId: enteringFromHome
      });
      await projectState.selectProject(projectId);
      if (enteringFromHome) {
        await completeProjectEnter();
      }
    };

    if (hasImportedPayload) {
      await projectState.loadProjects();
      await runEnterRhythm(project.id);
      return;
    }

    const projectId = await projectState.createProject({
      name: project.name,
      projectKind: 'mapping'
    });

    setViewMode('map');
    await runEnterRhythm(projectId);
  };

  const handleDeleteProject = async (id: string) => {
    await projectState.deleteProject(id);
  };

  const handleDuplicateProject = async (project: Project) => {
    await duplicateProject(project);
  };

  const handleUpdateProject = async (projectOrId: Project | string, updates?: Partial<Project>) => {
    if (typeof projectOrId === 'string') {
      // Update by id and updates
      const currentProject = activeProject;
      if (currentProject && updates) {
        await projectState.updateProject({ ...currentProject, ...updates });
      }
    } else {
      // Update by full project object (optionally with updates patch)
      if (updates) {
        await projectState.updateProject({ ...projectOrId, ...updates });
      } else {
        await projectState.updateProject(projectOrId);
      }
    }
  };

  const handleThemeColorChange = async (color: string) => {
    // Update React state first
    setThemeColor(color);

    // Calculate dark variant
    const darkR = Math.max(0, Math.floor(parseInt(color.slice(1, 3), 16) * 0.9));
    const darkG = Math.max(0, Math.floor(parseInt(color.slice(3, 5), 16) * 0.9));
    const darkB = Math.max(0, Math.floor(parseInt(color.slice(5, 7), 16) * 0.9));
    const darkHex = '#' + [darkR, darkG, darkB].map(x => {
      const hex = x.toString(16);
      return hex.length === 1 ? '0' + hex : hex;
    }).join('').toUpperCase();

    // Update CSS variables for immediate visual feedback
    document.documentElement.style.setProperty('--theme-color', color);
    document.documentElement.style.setProperty('--theme-color-dark', darkHex);

    // Update meta theme-color
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      metaThemeColor.setAttribute('content', color);
    }

    // Save to IndexedDB
    await set('mapp-theme-color', color);
    await set('mapp-theme-color-dark', darkHex);
  };

  const handleMapUiChromeOpacityChange = async (opacity: number) => {
    const o = Math.min(1, Math.max(0.15, opacity));
    setMapUiChromeOpacity(o);
    await set('mapp-map-ui-chrome-opacity', o);
  };

  const handleMapUiChromeOpacityBottomChange = async (opacity: number) => {
    const o = Math.min(1, Math.max(0.15, opacity));
    setMapUiChromeOpacityBottom(o);
    await set('mapp-map-ui-chrome-opacity-bottom', o);
  };

  const handleMapUiChromeBlurPxChange = async (blurPx: number) => {
    const b = Math.min(48, Math.max(0, Math.round(blurPx)));
    setMapUiChromeBlurPx(b);
    await set('mapp-map-ui-chrome-blur-px', b);
  };

  const handleUiDarkModeChange = async (dark: boolean) => {
    setUiDarkMode(dark);
    await set('mapp-ui-dark-mode', dark);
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
            initialMapStyle={mapStyle}
            mapUiChromeOpacity={mapUiChromeOpacity}
            mapUiChromeOpacityBottom={mapUiChromeOpacityBottom}
            mapUiChromeBlurPx={mapUiChromeBlurPx}
            onMapUiChromeOpacityChange={handleMapUiChromeOpacityChange}
            onMapUiChromeOpacityBottomChange={handleMapUiChromeOpacityBottomChange}
            onMapUiChromeBlurPxChange={handleMapUiChromeBlurPxChange}
            onSaveAsProject={async (project) => {
              await saveUserProject(project);
              await projectState.loadProjects();
              closePlayground();
              await handleCreateProject(project);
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
            projectNames={projectSummaries.map((p) => p.name)}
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
            <p className="text-center text-sm font-medium text-gray-700">正在删除项目文件…</p>
          </div>
        </div>
      )}

      <div className={`relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden ${uiDarkMode ? 'bg-zinc-800' : 'bg-gray-50'}`}>
        <div data-project-layout style={{ backgroundColor: themeColor }} className={`flex h-full min-h-0 min-w-0 w-full flex-1 flex-row ${uiDarkMode ? 'bg-zinc-800' : 'bg-gray-50'}`}>
          <AnimatePresence initial={false}>
            {!incoming && !linkOpening && isSidebarOpen && isUIVisible && (
              <MotionDiv
                data-home-pane=""
                key="project-sidebar"
                className={
                  projectSidebarIsDocked
                    ? 'relative z-[1990] h-full min-h-0 shrink-0 overflow-hidden shadow-2xl'
                    : 'fixed inset-y-0 left-0 z-[2001] h-full min-h-0 shrink-0 overflow-hidden shadow-2xl'
                }
                style={{
                  borderRightWidth: projectSidebarIsFullWidth ? 0 : 1,
                  borderRightStyle: 'solid',
                  borderRightColor: themeColor,
                  backgroundColor: themeColor,
                  willChange: projectSidebarIsDocked ? 'width' : 'transform, width',
                  boxShadow: projectSidebarIsFullWidth || projectSidebarIsDocked ? 'none' : undefined
                }}
                initial={vertical ? {height:0,width:"100%"} : projectSidebarIsDocked ? { width: 0 } : { x: '-100%' }}
                animate={vertical ? {x:0,width:'100%',height:plazaReady ? Math.round(viewportH*.62) : projectSidebarIsFullWidth ? viewportH : Math.min(380,Math.round(viewportH*.46))} : {x:0,width:projectSidebarDrawerWidthPx,height:'100%'}}
                exit={vertical ? {height:0} : projectSidebarIsDocked ? { width: 0 } : { x: '-100%' }}
                transition={{
                  width: {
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
                  projects={summariesToProjects(projectSummaries)}
                  currentProjectId={openingRoom ?? roomId ?? currentProjectId}
                  onCreateProject={async project=>{
                    if(currentProjectId)return handleCreateProject(project);
                    setLaunching(true);
                    try { await handleCreateProject(project); setArriving(true); } finally { setLaunching(false); }
                  }}
                  onSelectProject={id=>{changeRooms(false);void handleSelectProject(id)}}
                  onDeleteProject={handleDeleteProject}
                  onUpdateProject={handleUpdateProject}
                  onDuplicateProject={handleDuplicateProject}
                  onCloseSidebar={() => closeProjectSidebar()}
                  onBackToHome={handleBackToHome}
                  plazaId={plazaId}
                  onOpenRooms={import.meta.env.VITE_ROOMS_ENABLED === 'true' ? openRoomProject : undefined}
                  onOpenPlayground={isSupabaseEnabled() ? openPlayground : undefined}
                  viewMode={viewMode}
                  activeProject={activeProject}
                  syncStatus={syncStatus}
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
                  currentMapStyle={mapStyle}
                  onMapStyleChange={(styleId) => {
                    setMapStyle(styleId);
                    set('mapp-map-style', styleId);
                  }}
                  />
                </Suspense>
              </MotionDiv>
            )}
          </AnimatePresence>
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <AnimatePresence>
      {isSidebarOpen && isUIVisible && !projectSidebarIsDocked && (
          <div className="fixed inset-0 z-[2000] flex overflow-hidden">
             <MotionDiv
               className="fixed inset-0 bg-black/20"
               onClick={() => {
                 if (sidebarExpandingToHome || sidebarExpandForProjectSwitch || returnHomeClearingSelection) return;
                 closeProjectSidebar();
               }}
               initial={{ opacity: 0 }}
               animate={{ opacity: sidebarExpandingToHome || sidebarExpandForProjectSwitch ? 0 : 1 }}
               exit={{ opacity: 0 }}
               transition={{ duration: PROJECT_OPEN_OVERLAY_FADE_S }}
               style={{
                 willChange: 'opacity',
                 pointerEvents:
                   sidebarExpandingToHome || sidebarExpandForProjectSwitch ? 'none' : 'auto'
               }}
             />
        </div>
      )}
      </AnimatePresence>

      <MotionDiv
        data-project-workspace=""
        onAnimationEnd={event=>{if(event.animationName==='launch-workspace')setArriving(false)}}
        initial={false}
        animate={{ borderRadius: framed ? 24 : 0, marginLeft: framed ? (vertical ? 16 : 8) : 0, marginRight: framed ? 16 : 0, marginTop: framed ? 16 : 0, marginBottom: framed ? (vertical ? 8 : 16) : 0 }}
        transition={{ duration: PROJECT_OPEN_SLIDE_DURATION_S, ease: PROJECT_OPEN_SLIDE_EASE }}
        className={`${roomsOpen && !roomId && !openingRoom ? "room-host " : ""}${arriving?'new-workspace ':''}relative z-0 min-w-0 min-h-0 flex-1 overflow-hidden${viewMode === 'table' ? ` ${tableGraphDataFileDrop.rootProps.className}` : ''}`}
        style={{ ...(viewMode === 'table' ? tableGraphDataFileDrop.rootProps.style : {}), contain: plazaReady || (vertical && framed) ? 'layout paint' : undefined, backgroundColor: uiDarkMode ? '#27272a' : '#f9fafb' }}
        onDragEnter={viewMode === 'table' ? tableGraphDataFileDrop.rootProps.onDragEnter : undefined}
        onDragOver={viewMode === 'table' ? tableGraphDataFileDrop.rootProps.onDragOver : undefined}
        onDragLeave={viewMode === 'table' ? tableGraphDataFileDrop.rootProps.onDragLeave : undefined}
        onDrop={viewMode === 'table' ? tableGraphDataFileDrop.rootProps.onDrop : undefined}
        onDragEnd={viewMode === 'table' ? tableGraphDataFileDrop.rootProps.onDragEnd : undefined}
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
            viewMode === 'table' && tableGraphDataFileDrop.isDragging
          }
          themeColor={themeColor}
          chromeOpacity={mapUiChromeOpacity}
          chromeBlurPx={mapUiChromeBlurPx}
          title="拖入 JSON 或 CSV 以导入"
          description="数据会导入当前表格项目"
          onDismiss={tableGraphDataFileDrop.dismissDrag}
        />
        <Suspense fallback={workspaceModuleLoadingFallback}>
        <WorkspaceErrorBoundary themeColor={themeColor}>
      {roomsOpen && <div className={roomId || openingRoom?"absolute inset-0":"fixed inset-0 z-[4000]"} style={{backgroundColor:'transparent'}}><Suspense fallback={null}>
          <InviteRoom onEnded={msg=>{setRoomNotice(msg);handleBackToHome()}} invitation={invite} restoring={!!openingRoom} onRestoreFailed={finishRoomRestore} key={invite?.id??roomTarget??'entry'} sidebar={!!roomId && isSidebarOpen} onEnter={id=>{
              setRoomId(id);
              if(id && openingRoom){
                setActiveProject(null);
                setCurrentProjectId(null);
                void completeProjectEnter().finally(()=>setOpeningRoom(undefined));
                return;
              }
              if(id){setSidebarDockedInline(false);setIsSidebarOpen(false)}
            }} targetId={roomTarget}
            onBack={() => {
              changeRooms(false);
              if(archivePending.current){archivePending.current=false;void projectState.loadProjects()}
            }}
            themeColor={themeColor}
            onThemeColorChange={handleThemeColorChange}
            uiDarkMode={uiDarkMode}
            onUiDarkModeChange={handleUiDarkModeChange}
            initialMapStyle={mapStyle}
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
          <button type="button" aria-label={isSidebarOpen?'收起项目栏':'展开项目栏'} aria-expanded={isSidebarOpen}
            className="bottom-project-handle absolute bottom-0 left-1/2 z-[2005] flex w-14 -translate-x-1/2 items-center justify-center rounded-t-xl pt-2 text-theme-chrome-fg shadow-lg"
            style={{backgroundColor:themeColor,paddingBottom:isSidebarOpen?'8px':'max(8px, var(--app-safe-bottom, 0px))'}}
            onClick={()=>{if(isSidebarOpen)closeProjectSidebar();else{setSidebarDockedInline(true);setIsSidebarOpen(true)}}}>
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
             onClick={(e) => {
               // 只有在没有拖动时才触发点击
               if (!sidebarButtonDragRef.current.isDragging) {
                 setSidebarExpandForProjectSwitch(false);
                 // 与主页进入 / 侧栏切换项目同一终态：内联打开
                 setSidebarDockedInline(true);
                 setIsSidebarOpen(true);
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
            onUpdateProject={async (project) => {
              await projectState.updateProject(project);
            }}
            fileInputRef={mapViewFileInputRef}
            navigateToCoords={navigateToMapCoords}
            projectId={currentProjectId || ''}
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
            onMapStyleChange={setMapStyle}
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
            isRouteMode={isRouteMode}
            setIsRouteMode={setIsRouteMode}
            waypoints={waypoints}
            setWaypoints={setWaypoints}
            onThemeColorChange={handleThemeColorChange}
            uiDarkMode={uiDarkMode}
            onUiDarkModeChange={handleUiDarkModeChange}
            mapUiChromeOpacity={mapUiChromeOpacity}
            mapUiChromeOpacityBottom={mapUiChromeOpacityBottom}
            mapUiChromeBlurPx={mapUiChromeBlurPx}
            onMapUiChromeOpacityChange={handleMapUiChromeOpacityChange}
            onMapUiChromeOpacityBottomChange={handleMapUiChromeOpacityBottomChange}
            onMapUiChromeBlurPxChange={handleMapUiChromeBlurPxChange}
            panelChromeStyle={panelChromeStyle}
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
            onUpdateProject={handleUpdateProject}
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
            onMapStyleChange={setMapStyle}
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
            onUpdateFrames={async (frames) => {
              if (!currentProjectId || !activeProject) return;
              await projectState.updateProject({ ...activeProject, frames });
            }}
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
            onMapStyleChange={setMapStyle}
            projectId={currentProjectId ?? ''}
            onUpdateProject={handleUpdateProject}
          />
          )
        )}
          </>
        ) : plazaReady && plaza ? (
          <section data-plaza-host data-preview={incoming?true:undefined} aria-label="广场" className="relative h-full w-full">
            <div className="h-full w-full" inert={!incoming}>
            <MapView previewPoint={incoming} key={plaza.id} project={plaza} projectId={plaza.id}
              workspaceEditMode={plazaEdit} onWorkspaceEditModeChange={setPlazaEdit}
              onToggleEditor={open=>{

                if(!open && incoming)dismissPreview();
              }} onUpdateProject={savePlaza}
              onAddNote={note => incoming ? acceptPreview(note) : changePlazaNote(note.id, note)}
              onUpdateNote={note => changePlazaNote(note.id, note)}
              onDeleteNote={id => changePlazaNote(id)}
              themeColor={themeColor} mapStyleId={mapStyle} uiDarkMode={uiDarkMode}
              panelChromeStyle={panelChromeStyle} isUIVisible={!workspaceCovered} isWorkspaceSidebarOpen={workspaceCovered} />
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
          <button type="button" aria-label={workspacePreview ? '全屏打开广场' : '收起项目栏'}
            className="absolute inset-0 z-[3000] w-full cursor-pointer touch-manipulation bg-transparent focus-visible:ring-2 focus-visible:ring-inset"
            data-expand-workspace=""
            onClick={event => { if (event.detail === 0) void expandWorkspace(); }} />
        )}
      </MotionDiv>

      <WorkspaceChromePresence
        visible={!roomsOpen && !isEditorOpen && !!activeProject && !mappingWorkspaceEditMode && isUIVisible && !isSidebarOpen}
        motion="slide-up"
        className="ui-workspace-view-switcher fixed bottom-4 ui-workspace-center-x -translate-x-1/2 z-[var(--z-workspace-tabs)]"
      >
        <div ref={mobileViewSwitcherRef}>
        <ChromeFloatingToolbar placement="none" style={mapViewSwitcherStyle}
          className="ui-workspace-bottom-bar !p-1.5 flex-nowrap justify-center !gap-1"
          data-allow-context-menu data-mobile-expanded={isMobileViewSwitcherExpanded ? 'true' : 'false'} data-mapp-chrome-ui="">
          <button
              onClick={() => handleWorkspaceViewTabClick('map')}
              data-active={viewMode === 'map' ? 'true' : 'false'}
              className={`
              flex items-center gap-2 ${viewMode === 'map' ? 'px-4' : 'px-3'} py-2 rounded-xl transition-all font-bold text-sm
              ${viewMode === 'map' 
                ? 'text-theme-chrome-fg shadow-md scale-105' 
                : `${mapViewSwitcherInactiveClass} text-gray-500`}
            `}
              style={viewMode === 'map' ? { backgroundColor: themeColor } : mapViewSwitcherInactiveStyle}
            >
              <MapIcon size={20} />
              <span className="ui-workspace-view-tab-label">Mapping</span>
            </button>
          <button
            onClick={() => handleWorkspaceViewTabClick('board')}
            data-active={viewMode === 'board' ? 'true' : 'false'}
            className={`
              flex items-center gap-2 ${viewMode === 'board' ? 'px-4' : 'px-3'} py-2 rounded-xl transition-all font-bold text-sm
              ${viewMode === 'board' 
                ? 'text-theme-chrome-fg shadow-md scale-105' 
                : `${mapViewSwitcherInactiveClass} text-gray-500`}
            `}
            style={viewMode === 'board' ? { backgroundColor: themeColor } : mapViewSwitcherInactiveStyle}
          >
            <Grid size={20} />
            <span className="ui-workspace-view-tab-label">Board</span>
          </button>
          <button
            onClick={() => handleWorkspaceViewTabClick('table')}
            data-active={viewMode === 'table' ? 'true' : 'false'}
            className={`
              flex items-center gap-2 ${viewMode === 'table' ? 'px-4' : 'px-3'} py-2 rounded-xl transition-all font-bold text-sm
              ${viewMode === 'table' 
                ? 'text-theme-chrome-fg shadow-md scale-105' 
                : `${mapViewSwitcherInactiveClass} text-gray-500`}
            `}
            style={viewMode === 'table' ? { backgroundColor: themeColor } : mapViewSwitcherInactiveStyle}
          >
            <Table2 size={20} />
            <span className="ui-workspace-view-tab-label">Table</span>
          </button>
        </ChromeFloatingToolbar>
        </div>
      </WorkspaceChromePresence>
            </div>
        </div>
      </div>

    </div>
    </ChromeAppearanceContext.Provider>
  );
}

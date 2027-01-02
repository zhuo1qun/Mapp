import { isNoteBoardPlaced } from '../../utils/note/notePlacement';
import { ProjectNotesLayerPanel } from '../layer/ProjectNotesLayerPanel';
import { Settings } from 'lucide-react';
import { DEFAULT_THEME_COLOR } from '../../constants';
import { SettingsPanel } from '../SettingsPanel';
import { BoardTopChrome } from './BoardTopChrome';
import { BoardTopRightEditToggle } from './BoardTopRightEditToggle';
import { BoardTopCenterEditToolbar } from './BoardTopCenterEditToolbar';
import { ChromeIconButton } from '../ui/ChromeIconButton';
import { LayerToolbarIcon } from '../ui/LayerToolbarIcon';
import { ChromeToolbarSlot, CHROME_TOOLBAR_WINDOW_CLASS } from '../ui/ChromeToolbarSlot';
import type { BoardViewOptions } from '../BoardView';
import type { BoardCanvas } from './useBoardCanvas';
import type { BoardEditing } from './useBoardEditing';
import type { BoardGestures } from './useBoardGestures';

type Props = {
  options: BoardViewOptions;
  canvas: BoardCanvas;
  editing: BoardEditing;
  gestures: BoardGestures;
};

export function BoardWorkspaceControls({ options, canvas, editing, gestures }: Props) {
  const { notes, onUpdateNote, workspaceEditMode, frames, onUpdateFrames, project, onUpdateProject, projectId,
    themeColor, panelChromeStyle, isUIVisible, onThemeColorChange, uiDarkMode, onUiDarkModeChange,
    mapUiChromeOpacity, onMapUiChromeOpacityChange, mapUiChromeOpacityBottom,
    onMapUiChromeOpacityBottomChange, mapUiChromeBlurPx, onMapUiChromeBlurPxChange } = options;
  const { msg, ch, chHover, chromeAppearance } = canvas;
  const { editingNote, isIntroPending } = canvas.motion;
  const { panBoardToNoteCenter } = canvas.viewport;
  const { isSelectingNotePosition, setIsSelectingNotePosition, isBoxSelecting, isDrawingFrame,
    enterBoardEditMode, exitBoardEditMode, toggleSelectNotePosition, enableDrawFrame, toggleBoxSelect } =
    canvas.tools;
  const { boardToolbarKind, setToolbar, showSettingsPanel, showLayerPanel, settingsButtonRef,
    boardLayerBtnRef, boardToolbarRef, boardLayerMenuTop, graphLayerGroupStandard, mergedProjectBoardLayers,
    handleBoardGraphLayersChange, handleBoardLayerStandardChange, commitProjectNotes, handleBoardUpdateFrame
    } = editing;
  const { boardImport } = gestures;

  return (
    <>
      <BoardTopChrome
        visible={isUIVisible}
        leftToolbarRef={boardToolbarRef}
        onLeftPointerDown={(event) => event.stopPropagation()}
        left={
          <>
              <ChromeIconButton
                ref={settingsButtonRef}
                themeColor={themeColor}
                chromeSurfaceStyle={ch}
                chromeHoverBackground={chHover}
                nonChromeIdleHover="imperative-gray100"
                active={showSettingsPanel}
                pressThemeFlash
                onClick={() => setToolbar(showSettingsPanel ? null : 'settings')}
                tooltip={msg("设置")}
              >
                <Settings size={18} className="sm:w-5 sm:h-5" />
              </ChromeIconButton>
              {!workspaceEditMode && (
              <div className="relative" ref={boardLayerBtnRef}>
                  <ChromeIconButton
                      themeColor={themeColor}
                      chromeSurfaceStyle={ch}
                      chromeHoverBackground={chHover}
                      active={showLayerPanel}
                      pressThemeFlash
                      nonChromeIdleHover="imperative-gray100"
                      onClick={() => setToolbar(showLayerPanel ? null : 'layer')}
                      tooltip={msg("筛选")}
                  >
                      <LayerToolbarIcon layerGroupStandard={graphLayerGroupStandard} />
                  </ChromeIconButton>
              </div>
              )}
              <ChromeToolbarSlot
                kind={boardToolbarKind}
                appearance={chromeAppearance}
                onClose={() => {
                  setToolbar(null);
                }}
                top={boardLayerMenuTop}
                dismissIgnoreRefs={[boardToolbarRef]}
                resolve={(kind) => {
                  if (kind === 'settings') {
                    return {
                      align: 'start' as const,
                      surface: 'window' as const,
                      backdropLabel: msg("关闭设置"),
                      className: CHROME_TOOLBAR_WINDOW_CLASS,
                      style: panelChromeStyle,
                      role: 'dialog',
                      'aria-label': msg("画布设置"),
                      children: (
                        <SettingsPanel
                          shell={false}
                          isOpen={showSettingsPanel}
                          onClose={() => setToolbar(current => current === 'settings' ? null : current)}
                          anchorRef={settingsButtonRef}
                          settingsContextView="board"
                          themeColor={themeColor}
                          onThemeColorChange={onThemeColorChange ?? (() => {})}
                          uiDarkMode={uiDarkMode}
                          onUiDarkModeChange={onUiDarkModeChange}
                          mapUiChromeOpacity={mapUiChromeOpacity}
                          onMapUiChromeOpacityChange={onMapUiChromeOpacityChange ?? (() => {})}
                          mapUiChromeOpacityBottom={mapUiChromeOpacityBottom}
                          onMapUiChromeOpacityBottomChange={onMapUiChromeOpacityBottomChange ?? (() => {})}
                          mapUiChromeBlurPx={mapUiChromeBlurPx}
                          onMapUiChromeBlurPxChange={onMapUiChromeBlurPxChange ?? (() => {})}
                        />
                      )
                    };
                  }
                  return {
                    align: 'start' as const,
                    surface: 'window' as const,
                    backdropLabel: msg("关闭筛选"),
                    className: CHROME_TOOLBAR_WINDOW_CLASS,
                    style: panelChromeStyle,
                    role: 'dialog',
                    'aria-label': msg("筛选"),
                    children: project ? (
                      <div className="pointer-events-auto flex min-h-0 min-w-0 flex-1 flex-col">
                        <ProjectNotesLayerPanel selection={canvas.selection} canSelect={isNoteBoardPlaced}
                          themeColor={themeColor ?? DEFAULT_THEME_COLOR}
                          variant="dock"
                          flow
                          hosted
                          dockAlign="start"
                          projectId={projectId ?? ''}
                          merged={mergedProjectBoardLayers}
                          layerGroupStandard={graphLayerGroupStandard}
                          onLayerGroupStandardChange={handleBoardLayerStandardChange}
                          onStateChange={handleBoardGraphLayersChange}
                          notes={notes}
                          onUpdateNote={onUpdateNote}
                          onBatchUpdateNotes={commitProjectNotes}
                          frames={frames ?? []}
                          onUpdateFrame={
                            onUpdateFrames || onUpdateProject
                              ? handleBoardUpdateFrame
                              : undefined
                          }
                          onActivateNote={panBoardToNoteCenter}
                          linkedNoteId={editingNote && !isIntroPending ? editingNote.id : null}
                        />
                      </div>
                    ) : null
                  };
                }}
              />
          </>
        }
        right={
          <BoardTopRightEditToggle
          isUIVisible={isUIVisible}
          isEditMode={workspaceEditMode}
          themeColor={themeColor}
          chromeSurfaceStyle={panelChromeStyle}
          chromeHoverBackground={chHover}
          onEnterEditMode={enterBoardEditMode}
          onExitEditMode={exitBoardEditMode}
          />
        }
        center={
          <BoardTopCenterEditToolbar
          isEditMode={workspaceEditMode}
          isSelectingNotePosition={isSelectingNotePosition}
          isDrawingFrame={isDrawingFrame}
          isBoxSelecting={isBoxSelecting}
          themeColor={themeColor}
          chromeSurfaceStyle={panelChromeStyle}
          chromeHoverBackground={chHover}
          onEnterEditMode={enterBoardEditMode}
          onExitEditMode={exitBoardEditMode}
          onClearSelectingNotePosition={() => setIsSelectingNotePosition(false)}
          onToggleSelectNotePosition={toggleSelectNotePosition}
          onAddImage={() => {
            if (isSelectingNotePosition) setIsSelectingNotePosition(false);
            boardImport.handleAddImageClick();
          }}
          onEnableDrawFrame={enableDrawFrame}
          onToggleBoxSelect={toggleBoxSelect}
          />
        }
      />

    </>
  );
}

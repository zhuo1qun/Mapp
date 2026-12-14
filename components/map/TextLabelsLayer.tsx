import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Marker, Pane, useMap, useMapEvents } from 'react-leaflet';
import type { Note, Coordinates } from '../../types';
import { DivIcon, Marker as LeafletMarker } from 'leaflet';
import { lngWrapOffsetsForBounds } from '../../utils/map/lngWorldWrap';
import {
  DEFAULT_MAP_UI_CHROME_BLUR_PX,
  DEFAULT_MAP_UI_CHROME_OPACITY,
  mapChromeTextLabelInlineCss,
  type MapChromeAppearance
} from '../../utils/map/mapChromeStyle';
import {
  MAP_ELEMENT_PANE_Z,
  MAP_TEXT_LABEL_PANE,
  mapTextLabelAnchorY,
  mapTextLabelZIndexOffset
} from '../../utils/map/mapElementZOrder';
import { buildMapNoteIconModel } from '../../utils/map/createMapNoteIcon';

interface TextLabelsLayerProps {
  notes: Note[];
  showTextLabels: boolean;
  pinSize: number;
  imageSize: number;
  showMedia: boolean;
  labelSize: number;
  themeColor: string;
  clusteredMarkers?: Array<{ notes: Note[]; position: [number, number] }>;
  selectedNoteId?: string | null;
  /** 普通地图模式多选：与 Board Shift 多选一致，用于同时展示多个 label */
  selectedNoteIds?: ReadonlySet<string> | null;
  preSelectedNotes?: Note[] | null;
  isPreviewMode?: boolean;
  onSelectNote?: (noteId: string) => void;
  onClearSelection?: () => void;
  /** hover 未聚合 pin 时显示该 pin 的 label（层级高于选中项） */
  hoveredNoteId?: string | null;
  // 拖拽过程中使用坐标覆盖（避免 label/连线与 pin 位置不一致）
  noteCoordOverrides?: Record<string, Coordinates>;
  /** 地图编辑模式：双击已展示的文字标签打开完整便签编辑器 */
  onLabelDoubleClickEdit?: (noteId: string) => void;
  /** 浏览模式：已选中对象再次点击标签，与再次点击图钉相同，直接打开编辑器。 */
  onSelectedLabelClick?: (noteId: string) => void;
  /** 与全局 UI chrome 一致的玻璃面（透明度 / 模糊） */
  mapUiChromeOpacity?: number;
  mapUiChromeBlurPx?: number;
  chromeAppearance?: MapChromeAppearance;
}

function getLabelText(rawText: string): string {
  if (!rawText) return '';
  const separators = ['\n', ', '];
  let endIndex = rawText.length;
  for (const sep of separators) {
    const idx = rawText.indexOf(sep);
    if (idx !== -1) endIndex = Math.min(endIndex, idx);
  }
  const firstChunk = rawText.slice(0, endIndex).trim();
  if (!firstChunk) return '';
  return firstChunk.replace(/^#{1,6}\s+/, '').trim();
}

/**
 * 标签属于便签内容，而不是图钉外观。照片型点位补充文字后也应与普通点位
 * 一样参与选中、悬停与「显示标签」模式；否则导入路径会产生不可见的标题。
 */
function hasMapTextLabel(note: Note): boolean {
  return Boolean(getLabelText(note.text || ''));
}

function getTimeText(note: Note): string {
  if (note.startYear == null) return '';
  if (note.endYear != null && note.endYear !== note.startYear) {
    return `${note.startYear}–${note.endYear}`;
  }
  return String(note.startYear);
}

function isNoteShownAsSelectedLabel(
  isPreviewMode: boolean,
  noteId: string,
  selectedNoteId: string | null | undefined,
  selectedNoteIds: ReadonlySet<string> | null | undefined
): boolean {
  if (isPreviewMode) return selectedNoteId === noteId;
  if (selectedNoteIds && selectedNoteIds.size > 0) return selectedNoteIds.has(noteId);
  return selectedNoteId === noteId;
}

function textLabelZIndexOffset(
  hoveredNoteId: string | null | undefined,
  selectedNoteId: string | null | undefined,
  selectedNoteIds: ReadonlySet<string> | null | undefined,
  noteId: string,
  isFavorite: boolean
): number {
  return mapTextLabelZIndexOffset({
    hovered: hoveredNoteId === noteId,
    selected:
      (selectedNoteIds != null && selectedNoteIds.size > 0 && selectedNoteIds.has(noteId)) ||
      selectedNoteId === noteId,
    favorite: isFavorite
  });
}

/** 玻璃框 + 文字排版（强调态只改字色/字重，框本身跟全局 chrome 一致） */
function chromeLabelShellStyle(opts: {
  chromeCss: string;
  color: string;
  paddingY: number;
  paddingX: number;
  fontSize: number;
  fontWeight: string | number;
  pointerEvents: string;
  display?: string;
  extra?: string;
}): string {
  return [
    opts.chromeCss,
    `color:${opts.color}`,
    `padding:${opts.paddingY}px ${opts.paddingX}px`,
    `font-size:${opts.fontSize}px`,
    `font-weight:${opts.fontWeight}`,
    'white-space:nowrap',
    'overflow:hidden',
    'text-overflow:ellipsis',
    `pointer-events:${opts.pointerEvents}`,
    `display:${opts.display ?? 'inline-flex'}`,
    'align-items:flex-start',
    'width:fit-content',
    opts.extra ?? ''
  ]
    .filter(Boolean)
    .join(';');
}

function labelInnerHtml(
  text: string,
  timeText: string,
  timeFontSize: number,
  isFavorite: boolean,
  themeColor: string,
  mutedTextColor: string
): string {
  return `<div style="display:flex;flex-direction:column;gap:2px;">
    <span style="flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${text}</span>
    ${
      timeText
        ? `<span style="font-size:${timeFontSize}px;font-weight:500;color:${isFavorite ? themeColor : mutedTextColor};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${timeText}</span>`
        : ''
    }
  </div>`;
}

/** 保持同一个 DivIcon DOM，让选中状态的位移可以连续过渡。 */
const StableTextLabelMarker: React.FC<{
  position: React.ComponentProps<typeof Marker>['position'];
  html: string;
  labelHeight: number;
  pinVisualHeight: number;
  anchorGap: number;
  selected: boolean;
  pointerInteractive: boolean;
  zIndexOffset: number;
  eventHandlers?: React.ComponentProps<typeof Marker>['eventHandlers'];
}> = ({
  position,
  html,
  labelHeight,
  pinVisualHeight,
  anchorGap,
  selected,
  pointerInteractive,
  zIndexOffset,
  eventHandlers
}) => {
  const markerRef = useRef<LeafletMarker | null>(null);
  const icon = useMemo(
    () =>
      new DivIcon({
        html,
        className: 'custom-text-label',
        iconSize: [0, labelHeight],
        iconAnchor: [0, mapTextLabelAnchorY(labelHeight, pinVisualHeight, anchorGap)]
      }),
    [html, labelHeight, pinVisualHeight, anchorGap]
  );

  useLayoutEffect(() => {
    const element = markerRef.current?.getElement();
    if (!element) return;
    element.classList.toggle('custom-text-label--selected-centered', selected);
    element.classList.toggle('custom-text-label--interactive', pointerInteractive);
  }, [selected, pointerInteractive, icon]);

  return (
    <Marker
      ref={markerRef}
      position={position}
      icon={icon}
      interactive={true}
      zIndexOffset={zIndexOffset}
      eventHandlers={eventHandlers}
    />
  );
};

export const TextLabelsLayer: React.FC<TextLabelsLayerProps> = ({
  notes,
  showTextLabels,
  pinSize,
  imageSize,
  showMedia,
  labelSize,
  themeColor,
  clusteredMarkers = [],
  selectedNoteId,
  selectedNoteIds = null,
  preSelectedNotes,
  isPreviewMode = false,
  onSelectNote,
  onClearSelection,
  hoveredNoteId,
  noteCoordOverrides = {},
  onLabelDoubleClickEdit,
  onSelectedLabelClick,
  mapUiChromeOpacity = DEFAULT_MAP_UI_CHROME_OPACITY,
  mapUiChromeBlurPx = DEFAULT_MAP_UI_CHROME_BLUR_PX,
  chromeAppearance = 'light'
}) => {
  const map = useMap();
  const [, bump] = useState(0);
  const rafRef = useRef<number | null>(null);
  const isGestureZoomingRef = useRef(false);
  const chromeCss = useMemo(
    () => mapChromeTextLabelInlineCss(mapUiChromeOpacity, mapUiChromeBlurPx, themeColor, chromeAppearance),
    [mapUiChromeOpacity, mapUiChromeBlurPx, themeColor, chromeAppearance]
  );
  const labelColor = chromeAppearance === 'dark' ? 'rgba(255,255,255,0.92)' : '#000000';
  const mutedLabelColor = chromeAppearance === 'dark' ? 'rgba(255,255,255,0.58)' : '#6b7280';
  const pinVisualHeight = (note: Note) => buildMapNoteIconModel(note, {
    themeColor,
    pinSize,
    imageSize,
    showMedia
  }).size[1];

  useMapEvents({
    zoomstart: () => {
      isGestureZoomingRef.current = true;
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    },
    zoomend: () => {
      isGestureZoomingRef.current = false;
      if (map._mappSmoothZooming || map._animatingZoom || map._mappZoomCommitGuard) return;
      bump((n) => n + 1);
    },
    moveend: () => {
      if (map._mappSmoothZooming || map._animatingZoom || map._mappZoomCommitGuard) return;
      bump((n) => n + 1);
    },
    // @ts-expect-error custom event from smoothMapZoom commit
    mappzoomcommitdone: () => bump((n) => n + 1),
    move: () => {
      if (
        isGestureZoomingRef.current ||
        map._mappSmoothZooming ||
        map._animatingZoom ||
        map._mappZoomCommitGuard
      ) {
        return;
      }
      if (rafRef.current != null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        bump((n) => n + 1);
      });
    }
  });

  const hasMultiOrSingleSelection =
    !!selectedNoteId || (selectedNoteIds != null && selectedNoteIds.size > 0);

  if (
    !showTextLabels &&
    !preSelectedNotes &&
    !isPreviewMode &&
    !hasMultiOrSingleSelection &&
    !hoveredNoteId
  ) {
    return null;
  }

  if (
    isPreviewMode &&
    !hasMultiOrSingleSelection &&
    !hoveredNoteId &&
    !preSelectedNotes &&
    !showTextLabels
  ) {
    return null;
  }

  const visibleIndividualNoteIds = new Set<string>();

  clusteredMarkers.forEach((cluster) => {
    if (cluster.notes.length === 1) {
      visibleIndividualNoteIds.add(cluster.notes[0].id);
    }
  });

  return (
    <Pane name={MAP_TEXT_LABEL_PANE} style={{ zIndex: MAP_ELEMENT_PANE_Z.labels }}>
      {preSelectedNotes && preSelectedNotes.length > 0 && (() => {
        const pos = preSelectedNotes[0].coords;
        const fontSize = 10 * labelSize;
        const timeFontSize = Math.max(8, Math.floor(fontSize * 0.75));
        const itemHeight = fontSize + timeFontSize + 16;
        const totalHeight = preSelectedNotes.length * itemHeight;
        const bPre = map.getBounds();
        const ksPre = lngWrapOffsetsForBounds(pos.lng, bPre.getWest(), bPre.getEast());
        const ksPreSafe = ksPre.length ? ksPre : [0];

        const makePreSelectedIcon = () =>
          new DivIcon({
            className: 'pre-selected-labels-container',
            html: `
                <div style="display: flex; flex-direction: column; gap: 4px; align-items: flex-start;">
                  ${preSelectedNotes
                    .map((note) => {
                      const text =
                        getLabelText(note.text || '') ||
                        note.emoji ||
                        (note.variant === 'image' ? '照片' : '点位');
                      const timeText = getTimeText(note);
                      const isFav = note.isFavorite === true;
                      const rowZ =
                        !isPreviewMode && selectedNoteIds && selectedNoteIds.size > 0
                          ? selectedNoteIds.has(note.id)
                            ? 2
                            : 0
                          : selectedNoteId === note.id
                            ? 2
                            : 0;

                      return `
                      <div 
                        data-note-id="${note.id}"
                        class="pre-selected-label-item"
                        style="${chromeLabelShellStyle({
                          chromeCss,
                          color: isFav ? themeColor : labelColor,
                          paddingY: 4,
                          paddingX: 4,
                          fontSize,
                          fontWeight: isFav ? 'bold' : 500,
                          pointerEvents: 'auto',
                          display: 'flex',
                          extra: `position:relative;z-index:${rowZ};cursor:pointer;margin-bottom:4px;gap:6px;justify-content:flex-start`
                        })}"
                      >
                        ${labelInnerHtml(text, timeText, timeFontSize, isFav, themeColor, mutedLabelColor)}
                      </div>
                    `;
                    })
                    .join('')}
                </div>
              `,
            iconSize: [0, totalHeight],
            iconAnchor: [0, totalHeight / 2]
          });

        return (
          <>
            {ksPreSafe.map((k) => (
              <Marker
                key={`pre-selected-stack-w${k}`}
                position={[pos.lat, pos.lng + 360 * k]}
                interactive={true}
                zIndexOffset={1000}
                icon={makePreSelectedIcon()}
                eventHandlers={{
                  mousedown: (e) => {
                    e.originalEvent.stopPropagation();
                    e.originalEvent.stopImmediatePropagation();
                    const target = e.originalEvent.target as HTMLElement;
                    const noteId =
                      target.getAttribute('data-note-id') ||
                      target.closest('.pre-selected-label-item')?.getAttribute('data-note-id');

                    if (noteId && onSelectNote) {
                      onSelectNote(noteId);
                    } else if (onClearSelection) {
                      onClearSelection();
                    }
                  },
                  dblclick: (e) => {
                    e.originalEvent.stopPropagation();
                    e.originalEvent.stopImmediatePropagation();
                    if (!onLabelDoubleClickEdit) return;
                    const target = e.originalEvent.target as HTMLElement;
                    const noteId =
                      target.getAttribute('data-note-id') ||
                      target.closest('.pre-selected-label-item')?.getAttribute('data-note-id');
                    if (noteId) onLabelDoubleClickEdit(noteId);
                  }
                }}
              />
            ))}
          </>
        );
      })()}

      {(() => {
        const wb = map.getBounds();
        const west = wb.getWest();
        const east = wb.getEast();
        return notes
          .filter((note) => {
            if (isPreviewMode) {
              if (preSelectedNotes) return false;
              if (selectedNoteId && note.id === selectedNoteId && hasMapTextLabel(note)) {
                return visibleIndividualNoteIds.has(note.id);
              }
              if (hoveredNoteId && note.id === hoveredNoteId && hasMapTextLabel(note)) {
                return visibleIndividualNoteIds.has(note.id);
              }
              return (
                showTextLabels &&
                hasMapTextLabel(note) &&
                visibleIndividualNoteIds.has(note.id)
              );
            }
            if (preSelectedNotes) return false;
            const baseOk = hasMapTextLabel(note);
            const isHovered = hoveredNoteId != null && note.id === hoveredNoteId;
            if (isHovered) return baseOk && visibleIndividualNoteIds.has(note.id);
            const isSelected = isNoteShownAsSelectedLabel(
              false,
              note.id,
              selectedNoteId,
              selectedNoteIds
            );
            if (isSelected) return baseOk && visibleIndividualNoteIds.has(note.id);
            return showTextLabels && baseOk && visibleIndividualNoteIds.has(note.id);
          })
          .flatMap((note) => {
            const text = getLabelText(note.text || '');
            const timeText = getTimeText(note);
            const isFavorite = note.isFavorite === true;
            const scale = isFavorite ? 1.5 : 1;
            const fontSize = 10 * labelSize * scale;
            const paddingY = Math.max(4, Math.round(2 * scale + 2));
            const paddingX = paddingY;
            const timeFontSize = Math.max(8, Math.floor(fontSize * 0.75));
            const labelHeight = paddingY * 2 + fontSize + timeFontSize + 6;
            const override = noteCoordOverrides[note.id];
            const lat = override?.lat ?? note.coords.lat;
            const lng = override?.lng ?? note.coords.lng;
            const isSelected = isNoteShownAsSelectedLabel(
              isPreviewMode,
              note.id,
              selectedNoteId,
              selectedNoteIds
            );
            const labelPointerInteractive = !isPreviewMode && isSelected;
            const zOff = textLabelZIndexOffset(
              hoveredNoteId,
              selectedNoteId,
              selectedNoteIds,
              note.id,
              isFavorite
            );
            const ks = lngWrapOffsetsForBounds(lng, west, east);
            const ksSafe = ks.length ? ks : [0];

            return ksSafe.map((k) => {
              const html = `<div style="${chromeLabelShellStyle({
                  chromeCss,
                  color: isFavorite ? themeColor : labelColor,
                  paddingY,
                  paddingX,
                  fontSize,
                  fontWeight: isFavorite ? 'bold' : 500,
                  pointerEvents: 'none',
                  display: 'flex'
                })}">${labelInnerHtml(text, timeText, timeFontSize, isFavorite, themeColor, mutedLabelColor)}</div>`;

              return (
                <StableTextLabelMarker
                  key={`text-${note.id}-w${k}`}
                  position={[lat, lng + 360 * k]}
                  html={html}
                  labelHeight={labelHeight}
                  pinVisualHeight={pinVisualHeight(note)}
                  anchorGap={isFavorite ? 10 : 5}
                  selected={isSelected}
                  pointerInteractive={labelPointerInteractive}
                  zIndexOffset={zOff}
                  eventHandlers={{
                    mousedown: (e) => {
                      e.originalEvent?.stopPropagation();
                      e.originalEvent?.stopImmediatePropagation();
                    },
                    click: (e) => {
                      e.originalEvent?.stopPropagation();
                      e.originalEvent?.stopImmediatePropagation();
                      // 标签属于同一可操作对象，重复点击行为与图钉保持一致。
                      if (isSelected && onSelectedLabelClick) onSelectedLabelClick(note.id);
                    },
                    dblclick: (e) => {
                      e.originalEvent?.stopPropagation();
                      e.originalEvent?.stopImmediatePropagation();
                      if (!isSelected || !onLabelDoubleClickEdit) return;
                      onLabelDoubleClickEdit(note.id);
                    }
                  }}
                />
              );
            });
          });
      })()}

    </Pane>
  );
};

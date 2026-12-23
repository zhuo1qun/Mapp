import { useCallback, useMemo, useRef, useState } from 'react';
import type { Note } from '../../types';
import {
  collectSortedUniqueTagLabelsFromSelection,
  computeTimeRangeFromAllNotes,
  computeTimeRangeFromSelection,
  noteMatchesBoardTagFilter,
  noteTimeRangeFullyContainedInFilter,
  selectionHasTimedNotesInSelection,
  selectionHasUntaggedNotes
} from '../../utils/board/boardSelectionFilters';

interface Options {
  notes: Note[];
  selectedNoteIds: Set<string>;
  replaceSelection: (ids: Set<string>) => void;
  filterFrameIds: Set<string>;
}

export function useBoardBrowseFilters({
    notes, selectedNoteIds, replaceSelection, filterFrameIds
}: Options) {
  /** 非编辑模式：画板级按标签筛选（与多选面板预览无关） */
  const [boardFilterTagLabels, setBoardFilterTagLabels] = useState<Set<string>>(new Set());
  /** 与 boardFilterTagLabels 并集：无标签便签是否通过画板级标签筛选 */
  const [boardFilterIncludeUntagged, setBoardFilterIncludeUntagged] = useState(false);
  /** 浏览多选：标签筛选面板 */
  const [browseTagFilterPanelOpen, setBrowseTagFilterPanelOpen] = useState(false);
  /** 为 true：预览/确定均不按标签收窄（与「无标签」选项分离） */
  const [browseTagFilterPendingDefault, setBrowseTagFilterPendingDefault] = useState(true);
  const [browseTagFilterPendingLabels, setBrowseTagFilterPendingLabels] = useState<Set<string>>(
    () => new Set()
  );
  const [browseTagFilterPendingUntagged, setBrowseTagFilterPendingUntagged] = useState(false);
  const boardBrowseTagFilterButtonRef = useRef<HTMLButtonElement>(null);
  /** 浏览多选：按时间筛选面板（portal，与画板级时间筛选分离） */
  const [browseTimeFilterPanelOpen, setBrowseTimeFilterPanelOpen] = useState(false);
  const [browseTimeFilterPendingMin, setBrowseTimeFilterPendingMin] = useState(1900);
  const [browseTimeFilterPendingMax, setBrowseTimeFilterPendingMax] = useState(2100);
  const [browseTimeFilterSliderMinBound, setBrowseTimeFilterSliderMinBound] = useState(1900);
  const [browseTimeFilterSliderMaxBound, setBrowseTimeFilterSliderMaxBound] = useState(2100);
  const boardBrowseTimeFilterButtonRef = useRef<HTMLButtonElement>(null);
  /** 非编辑模式：按起止年区间筛选（与便签时间段有交集） */
  const [boardFilterTimeRange, setBoardFilterTimeRange] = useState<{ min: number; max: number } | null>(
    null
  );
  const browseTagLabelsInSelection = useMemo(
    () => collectSortedUniqueTagLabelsFromSelection(selectedNoteIds, notes),
    [selectedNoteIds, notes]
  );
  const browseSelectionHasUntagged = useMemo(
    () => selectionHasUntaggedNotes(selectedNoteIds, notes),
    [selectedNoteIds, notes]
  );
  const browseTimeSelectionHasTimedNotes = useMemo(
    () => selectionHasTimedNotesInSelection(selectedNoteIds, notes),
    [selectedNoteIds, notes]
  );
  const browseTagFilterCanApply = useMemo(
    () =>
      browseTagFilterPendingDefault ||
      browseTagFilterPendingUntagged ||
      browseTagFilterPendingLabels.size > 0,
    [
      browseTagFilterPendingDefault,
      browseTagFilterPendingUntagged,
      browseTagFilterPendingLabels,
    ]
  );

  const applyBrowseTagFilterFromPanel = () => {
    if (!browseTagFilterCanApply) return;
    let nextIds: Set<string>;
    if (browseTagFilterPendingDefault) {
      nextIds = new Set(selectedNoteIds);
    } else {
      const labelSet = new Set(browseTagFilterPendingLabels);
      const incU = browseTagFilterPendingUntagged;
      nextIds = new Set<string>();
      notes.forEach((n) => {
        if (!selectedNoteIds.has(n.id)) return;
        if (noteMatchesBoardTagFilter(n, labelSet, incU)) nextIds.add(n.id);
      });
    }
    setBoardFilterTagLabels(new Set());
    setBoardFilterIncludeUntagged(false);
    replaceSelection(nextIds);
    setBrowseTagFilterPanelOpen(false);
  };

  const applyBrowseTimeFilterFromPanel = () => {
    setBoardFilterTimeRange(null);
    if (!browseTimeSelectionHasTimedNotes) {
      setBrowseTimeFilterPanelOpen(false);
      return;
    }
    const range = {
      min: browseTimeFilterPendingMin,
      max: browseTimeFilterPendingMax,
    };
    const nextIds = new Set<string>();
    notes.forEach((n) => {
      if (!selectedNoteIds.has(n.id)) return;
      if (noteTimeRangeFullyContainedInFilter(n, range)) nextIds.add(n.id);
    });
    replaceSelection(nextIds);
    setBrowseTimeFilterPanelOpen(false);
  };

  const notePassesBoardVisibilityFilters = useCallback(
    (note: Note) => {
      if (filterFrameIds.size > 0) {
        const groupIds = note.groupIds || (note.groupId ? [note.groupId] : []);
        if (!groupIds.some((id) => filterFrameIds.has(id))) return false;
      }
      const tagFilterActive =
        boardFilterTagLabels.size > 0 || boardFilterIncludeUntagged;
      if (tagFilterActive) {
        if (
          !noteMatchesBoardTagFilter(
            note,
            boardFilterTagLabels,
            boardFilterIncludeUntagged
          )
        ) {
          return false;
        }
      }
      if (
        browseTagFilterPanelOpen &&
        !browseTagFilterPendingDefault
      ) {
        if (!selectedNoteIds.has(note.id)) return false;
        if (
          !noteMatchesBoardTagFilter(
            note,
            browseTagFilterPendingLabels,
            browseTagFilterPendingUntagged
          )
        ) {
          return false;
        }
      }
      if (
        browseTimeFilterPanelOpen &&
        browseTimeSelectionHasTimedNotes
      ) {
        if (!selectedNoteIds.has(note.id)) return false;
        if (
          !noteTimeRangeFullyContainedInFilter(note, {
            min: browseTimeFilterPendingMin,
            max: browseTimeFilterPendingMax,
          })
        ) {
          return false;
        }
      }
      if (boardFilterTimeRange != null) {
        if (!noteTimeRangeFullyContainedInFilter(note, boardFilterTimeRange))
          return false;
      }
      return true;
    },
    [
      filterFrameIds,
      boardFilterTagLabels,
      boardFilterIncludeUntagged,
      boardFilterTimeRange,
      browseTagFilterPanelOpen,
      browseTagFilterPendingDefault,
      browseTagFilterPendingLabels,
      browseTagFilterPendingUntagged,
      browseTimeFilterPanelOpen,
      browseTimeSelectionHasTimedNotes,
      browseTimeFilterPendingMin,
      browseTimeFilterPendingMax,
      selectedNoteIds,
    ]
  );

  const toggleTagFilter = () => {
    setBrowseTagFilterPanelOpen((open) => {
      if (open) return false;
      setBrowseTimeFilterPanelOpen(false);
      setBrowseTagFilterPendingDefault(true);
      setBrowseTagFilterPendingLabels(new Set());
      setBrowseTagFilterPendingUntagged(false);
      return true;
    });
  };

  const toggleTimeFilter = () => {
    setBrowseTagFilterPanelOpen(false);
    setBrowseTimeFilterPanelOpen((open) => {
      if (open) return false;
      const sel = computeTimeRangeFromSelection(selectedNoteIds, notes);
      const globalSpan = computeTimeRangeFromAllNotes(notes);
      const fallback = { min: 1900, max: 2100 };
      if (sel) {
        let lo = sel.min;
        let hi = sel.max;
        if (lo === hi) {
          lo -= 1;
          hi += 1;
        }
        setBrowseTimeFilterSliderMinBound(lo);
        setBrowseTimeFilterSliderMaxBound(hi);
        setBrowseTimeFilterPendingMin(sel.min);
        setBrowseTimeFilterPendingMax(sel.max);
      } else {
        const g = globalSpan ?? fallback;
        const pad = 2;
        const lo = g.min - pad;
        const hi = g.max + pad;
        setBrowseTimeFilterSliderMinBound(lo);
        setBrowseTimeFilterSliderMaxBound(hi);
        setBrowseTimeFilterPendingMin(lo);
        setBrowseTimeFilterPendingMax(hi);
      }
      return true;
    });
  };

  return {
    boardFilterTagLabels, setBoardFilterTagLabels, boardFilterIncludeUntagged,
    setBoardFilterIncludeUntagged, browseTagFilterPanelOpen, setBrowseTagFilterPanelOpen,
    browseTagFilterPendingDefault, setBrowseTagFilterPendingDefault,
    browseTagFilterPendingLabels, setBrowseTagFilterPendingLabels,
    browseTagFilterPendingUntagged, setBrowseTagFilterPendingUntagged,
    boardBrowseTagFilterButtonRef, browseTimeFilterPanelOpen, setBrowseTimeFilterPanelOpen,
    browseTimeFilterPendingMin, setBrowseTimeFilterPendingMin, browseTimeFilterPendingMax,
    setBrowseTimeFilterPendingMax, browseTimeFilterSliderMinBound,
    browseTimeFilterSliderMaxBound, boardBrowseTimeFilterButtonRef, boardFilterTimeRange,
    setBoardFilterTimeRange, browseTagLabelsInSelection, browseSelectionHasUntagged,
    browseTimeSelectionHasTimedNotes, browseTagFilterCanApply, applyBrowseTagFilterFromPanel,
    applyBrowseTimeFilterFromPanel,
    notePassesBoardVisibilityFilters, toggleTagFilter, toggleTimeFilter
  };
}

/**
 * Mapping 元素只跨两层比较：pin/聚合 < 标签。
 * 媒体是否显示只改变 pin 的外观与尺寸，不得改变其所在层。
 */
export const MAP_TEXT_LABEL_PANE = 'map-text-labels';

export const MAP_ELEMENT_PANE_Z = {
  pins: 600,
  labels: 650
} as const;

/** 同一标签层内只比较交互强调，不再拿它与 pin 的偏移量竞争。 */
export function mapTextLabelZIndexOffset(opts: {
  hovered?: boolean;
  selected?: boolean;
  favorite?: boolean;
}): number {
  if (opts.hovered) return 3000;
  if (opts.selected) return 2000;
  if (opts.favorite) return 1000;
  return 0;
}

/**
 * 标签贴近图钉下半部，而非机械地放到完整图标高度之外。
 * 媒体 pin 尺寸更大，若使用完整高度会让所有标签显得脱离所属点位。
 */
export function mapTextLabelAnchorY(labelHeight: number, pinVisualHeight: number, gap: number): number {
  const visualClearance = Math.max(0, pinVisualHeight) * 0.25;
  return Math.max(0, labelHeight) + visualClearance + Math.max(0, gap);
}

/** 同一 pin 层内的顺序；媒体与非媒体、显示与隐藏媒体都使用同一规则。 */
export function mapPinZIndexOffset(opts: {
  stackRank?: number;
  favorite?: boolean;
  selected?: boolean;
}): number {
  const stackRank = Number.isFinite(opts.stackRank) ? Math.max(0, opts.stackRank ?? 0) : 0;
  return stackRank * 2 + (opts.favorite ? 200 : 0) + (opts.selected ? 10000 : 0);
}

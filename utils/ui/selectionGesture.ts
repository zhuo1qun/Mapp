type SelectionKeys = Pick<MouseEvent, 'ctrlKey' | 'metaKey' | 'shiftKey'>;

export function isSelectionGesture(event?: SelectionKeys) {
  return !!(event?.ctrlKey || event?.metaKey || event?.shiftKey);
}

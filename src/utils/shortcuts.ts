export interface ShortcutDefinition {
  id: string;
  category: 'File' | 'Edit' | 'Tools' | 'Viewport' | 'Timeline' | 'Workspace' | 'Help';
  label: string;
  keys: string;
  ctrlOrMeta?: boolean;
  shift?: boolean;
  key: string;
}

export const STUDIO_SHORTCUTS: readonly ShortcutDefinition[] = [
  { id: 'file.new', category: 'File', label: 'New Project', keys: 'Ctrl+N', ctrlOrMeta: true, key: 'n' },
  { id: 'file.open', category: 'File', label: 'Open Project', keys: 'Ctrl+O', ctrlOrMeta: true, key: 'o' },
  { id: 'file.save', category: 'File', label: 'Save Project', keys: 'Ctrl+S', ctrlOrMeta: true, key: 's' },
  {
    id: 'file.saveAs',
    category: 'File',
    label: 'Save Project As',
    keys: 'Ctrl+Shift+S',
    ctrlOrMeta: true,
    shift: true,
    key: 's',
  },
  { id: 'edit.undo', category: 'Edit', label: 'Undo', keys: 'Ctrl+Z', ctrlOrMeta: true, key: 'z' },
  {
    id: 'edit.redo',
    category: 'Edit',
    label: 'Redo',
    keys: 'Ctrl+Shift+Z',
    ctrlOrMeta: true,
    shift: true,
    key: 'z',
  },
  { id: 'edit.redoY', category: 'Edit', label: 'Redo (Alt)', keys: 'Ctrl+Y', ctrlOrMeta: true, key: 'y' },
  { id: 'tool.brush', category: 'Tools', label: 'Brush Tool', keys: 'B', key: 'b' },
  { id: 'tool.pencil', category: 'Tools', label: 'Pencil Tool', keys: 'P', key: 'p' },
  { id: 'tool.eraser', category: 'Tools', label: 'Eraser Tool', keys: 'E', key: 'e' },
  { id: 'tool.hand', category: 'Tools', label: 'Hand (Pan) Tool', keys: 'H', key: 'h' },
  { id: 'tool.sizeDown', category: 'Tools', label: 'Decrease Brush Size', keys: '[', key: '[' },
  { id: 'tool.sizeUp', category: 'Tools', label: 'Increase Brush Size', keys: ']', key: ']' },
  { id: 'view.zoomIn', category: 'Viewport', label: 'Zoom In', keys: 'Ctrl+=', ctrlOrMeta: true, key: '=' },
  { id: 'view.zoomInPlus', category: 'Viewport', label: 'Zoom In (+)', keys: 'Ctrl++', ctrlOrMeta: true, shift: true, key: '+' },
  { id: 'view.zoomOut', category: 'Viewport', label: 'Zoom Out', keys: 'Ctrl+-', ctrlOrMeta: true, key: '-' },
  { id: 'view.fit', category: 'Viewport', label: 'Fit Canvas to View', keys: 'Ctrl+0', ctrlOrMeta: true, key: '0' },
  { id: 'view.actual', category: 'Viewport', label: 'Actual Size (100%)', keys: 'Shift+1', shift: true, key: '!' },
  { id: 'timeline.prevFrame', category: 'Timeline', label: 'Previous Frame', keys: ',', key: ',' },
  { id: 'timeline.nextFrame', category: 'Timeline', label: 'Next Frame', keys: '.', key: '.' },
  { id: 'timeline.blankCel', category: 'Timeline', label: 'Insert Blank Cel', keys: 'F7', key: 'f7' },
  { id: 'timeline.holdPlus', category: 'Timeline', label: 'Extend Cel Hold (+1)', keys: 'F5', key: 'f5' },
  { id: 'workspace.prefs', category: 'Workspace', label: 'Open Preferences', keys: 'Ctrl+,', ctrlOrMeta: true, key: ',' },
  { id: 'workspace.left', category: 'Workspace', label: 'Toggle Left Panel', keys: 'Ctrl+1', ctrlOrMeta: true, key: '1' },
  { id: 'workspace.right', category: 'Workspace', label: 'Toggle Inspector Panel', keys: 'Ctrl+2', ctrlOrMeta: true, key: '2' },
  { id: 'workspace.timeline', category: 'Workspace', label: 'Toggle Timeline Panel', keys: 'Ctrl+3', ctrlOrMeta: true, key: '3' },
  { id: 'help.shortcuts', category: 'Help', label: 'Keyboard Shortcuts', keys: 'F1', key: 'f1' },
];

export function isEditableElement(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

export function matchShortcut(event: KeyboardEvent): string | null {
  const key = event.key.toLowerCase();
  const hasModifier = event.ctrlKey || event.metaKey;

  for (const def of STUDIO_SHORTCUTS) {
    const wantsModifier = Boolean(def.ctrlOrMeta);
    const wantsShift = Boolean(def.shift);
    if (
      key === def.key &&
      hasModifier === wantsModifier &&
      event.shiftKey === wantsShift &&
      !event.altKey
    ) {
      return def.id;
    }
  }
  return null;
}

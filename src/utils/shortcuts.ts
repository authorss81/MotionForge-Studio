export interface ShortcutDefinition {
  id: string;
  category: 'File' | 'Edit' | 'Workspace' | 'Help';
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
  { id: 'edit.undo', category: 'Edit', label: 'Undo Document Edit', keys: 'Ctrl+Z', ctrlOrMeta: true, key: 'z' },
  {
    id: 'edit.redo',
    category: 'Edit',
    label: 'Redo Document Edit',
    keys: 'Ctrl+Shift+Z',
    ctrlOrMeta: true,
    shift: true,
    key: 'z',
  },
  { id: 'edit.redoY', category: 'Edit', label: 'Redo Document Edit (Alt)', keys: 'Ctrl+Y', ctrlOrMeta: true, key: 'y' },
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

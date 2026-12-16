export interface ShortcutDefinition {
  id: string;
  category: 'File' | 'Edit' | 'Tools' | 'Viewport' | 'Timeline' | 'Workspace' | 'Help';
  label: string;
  keys: string;
  ctrlOrMeta?: boolean;
  shift?: boolean;
  alt?: boolean;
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
  { id: 'edit.selectAll', category: 'Edit', label: 'Select All Canvas', keys: 'Ctrl+A', ctrlOrMeta: true, key: 'a' },
  { id: 'edit.deselect', category: 'Edit', label: 'Deselect', keys: 'Ctrl+D', ctrlOrMeta: true, key: 'd' },
  { id: 'edit.transform', category: 'Edit', label: 'Transform Selection', keys: 'Ctrl+T', ctrlOrMeta: true, key: 't' },
  { id: 'edit.deleteSelection', category: 'Edit', label: 'Delete Selected Pixels', keys: 'Delete', key: 'delete' },
  { id: 'tool.brush', category: 'Tools', label: 'Brush Tool', keys: 'B', key: 'b' },
  { id: 'tool.pencil', category: 'Tools', label: 'Pencil Tool', keys: 'P', key: 'p' },
  { id: 'tool.eraser', category: 'Tools', label: 'Eraser Tool', keys: 'E', key: 'e' },
  { id: 'tool.fill', category: 'Tools', label: 'Smart Flood Fill', keys: 'G', key: 'g' },
  { id: 'tool.shape', category: 'Tools', label: 'Geometric Shape', keys: 'U', key: 'u' },
  { id: 'tool.vectorPen', category: 'Tools', label: 'Vector Pen', keys: 'V', key: 'v' },
  { id: 'tool.vectorNode', category: 'Tools', label: 'Vector Node Edit', keys: 'A', key: 'a' },
  { id: 'tool.vectorIntersectEraser', category: 'Tools', label: 'Vector Intersect Eraser', keys: 'K', key: 'k' },
  { id: 'tool.selectRect', category: 'Tools', label: 'Rectangular Select', keys: 'M', key: 'm' },
  { id: 'tool.selectLasso', category: 'Tools', label: 'Freehand Lasso Select', keys: 'L', key: 'l' },
  { id: 'tool.eyedropper', category: 'Tools', label: 'Eyedropper', keys: 'I', key: 'i' },
  { id: 'tool.hand', category: 'Tools', label: 'Hand (Pan) Tool', keys: 'H', key: 'h' },
  { id: 'tool.swapColors', category: 'Tools', label: 'Swap Foreground / Background', keys: 'X', key: 'x' },
  { id: 'tool.resetColors', category: 'Tools', label: 'Reset Default Colours', keys: 'D', key: 'd' },
  { id: 'tool.sizeDown', category: 'Tools', label: 'Decrease Brush Size', keys: '[', key: '[' },
  { id: 'tool.sizeUp', category: 'Tools', label: 'Increase Brush Size', keys: ']', key: ']' },
  { id: 'view.zoomIn', category: 'Viewport', label: 'Zoom In', keys: 'Ctrl+=', ctrlOrMeta: true, key: '=' },
  { id: 'view.zoomInPlus', category: 'Viewport', label: 'Zoom In (+)', keys: 'Ctrl++', ctrlOrMeta: true, shift: true, key: '+' },
  { id: 'view.zoomOut', category: 'Viewport', label: 'Zoom Out', keys: 'Ctrl+-', ctrlOrMeta: true, key: '-' },
  { id: 'view.fit', category: 'Viewport', label: 'Fit Canvas to View', keys: 'Ctrl+0', ctrlOrMeta: true, key: '0' },
  { id: 'view.actual', category: 'Viewport', label: 'Actual Size (100%)', keys: 'Shift+1', shift: true, key: '!' },
  { id: 'view.flipH', category: 'Viewport', label: 'Mirror Canvas Horizontal', keys: 'Shift+H', shift: true, key: 'h' },
  { id: 'view.rotateCw', category: 'Viewport', label: 'Rotate Canvas +15°', keys: 'R', key: 'r' },
  { id: 'view.rotateCcw', category: 'Viewport', label: 'Rotate Canvas -15°', keys: 'Shift+R', shift: true, key: 'r' },
  { id: 'view.resetOrientation', category: 'Viewport', label: 'Reset Canvas Rotation & Flip', keys: 'Alt+R', alt: true, key: 'r' },
  { id: 'view.safeZones', category: 'Viewport', label: 'Toggle Animation Safe Zones', keys: 'Shift+G', shift: true, key: 'g' },
  { id: 'timeline.playPause', category: 'Timeline', label: 'Play / Pause Playback', keys: 'Space', key: ' ' },
  { id: 'timeline.onionSkin', category: 'Timeline', label: 'Toggle Onion Skinning', keys: 'O', key: 'o' },
  { id: 'timeline.prevFrame', category: 'Timeline', label: 'Previous Frame', keys: ',', key: ',' },
  { id: 'timeline.nextFrame', category: 'Timeline', label: 'Next Frame', keys: '.', key: '.' },
  { id: 'timeline.prevDrawn', category: 'Timeline', label: 'Previous Drawn Cel', keys: 'Alt+,', alt: true, key: ',' },
  { id: 'timeline.nextDrawn', category: 'Timeline', label: 'Next Drawn Cel', keys: 'Alt+.', alt: true, key: '.' },
  { id: 'timeline.firstFrame', category: 'Timeline', label: 'First Frame', keys: 'Home', key: 'home' },
  { id: 'timeline.lastFrame', category: 'Timeline', label: 'Last Frame', keys: 'End', key: 'end' },
  { id: 'timeline.blankCel', category: 'Timeline', label: 'Insert Blank Cel', keys: 'F7', key: 'f7' },
  { id: 'timeline.holdPlus', category: 'Timeline', label: 'Extend Cel Hold (+1)', keys: 'F5', key: 'f5' },
  { id: 'timeline.holdMinus', category: 'Timeline', label: 'Reduce Cel Hold (-1)', keys: 'Shift+F5', shift: true, key: 'f5' },
  { id: 'timeline.markKey', category: 'Timeline', label: 'Tag Cel as Key Pose', keys: '1', key: '1' },
  { id: 'timeline.markBreakdown', category: 'Timeline', label: 'Tag Cel as Breakdown', keys: '2', key: '2' },
  { id: 'timeline.markInbetween', category: 'Timeline', label: 'Tag Cel as In-Between', keys: '3', key: '3' },
  { id: 'workspace.soloLayer', category: 'Workspace', label: 'Solo Active Layer', keys: 'S', key: 's' },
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
    const wantsAlt = Boolean(def.alt);
    if (
      key === def.key &&
      hasModifier === wantsModifier &&
      event.shiftKey === wantsShift &&
      event.altKey === wantsAlt
    ) {
      return def.id;
    }
  }
  return null;
}

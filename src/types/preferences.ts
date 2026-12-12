export type ThemePreference = 'system' | 'dark' | 'light' | 'neutral-gray';
export type ResolvedTheme = 'dark' | 'light' | 'neutral-gray';

export interface WorkspaceLayoutPreferences {
  leftPanelVisible: boolean;
  rightPanelVisible: boolean;
  timelinePanelVisible: boolean;
  leftPanelWidth: number;
  rightPanelWidth: number;
  timelinePanelHeight: number;
  showStageGrid: boolean;
  showStageRulers: boolean;
}

export interface WindowGeometryPreferences {
  width: number;
  height: number;
  maximized: boolean;
}

export interface AppPreferences {
  theme: ThemePreference;
  autosaveEnabled: boolean;
  autosaveIntervalSeconds: number;
  defaultCanvasWidth: number;
  defaultCanvasHeight: number;
  defaultFps: number;
  layout: WorkspaceLayoutPreferences;
  window: WindowGeometryPreferences;
}

export const DEFAULT_LAYOUT_PREFERENCES: WorkspaceLayoutPreferences = {
  leftPanelVisible: true,
  rightPanelVisible: true,
  timelinePanelVisible: true,
  leftPanelWidth: 248,
  rightPanelWidth: 300,
  timelinePanelHeight: 204,
  showStageGrid: true,
  showStageRulers: true,
};

export const DEFAULT_PREFERENCES: AppPreferences = {
  theme: 'system',
  autosaveEnabled: true,
  autosaveIntervalSeconds: 60,
  defaultCanvasWidth: 1920,
  defaultCanvasHeight: 1080,
  defaultFps: 24,
  layout: { ...DEFAULT_LAYOUT_PREFERENCES },
  window: {
    width: 1400,
    height: 880,
    maximized: false,
  },
};

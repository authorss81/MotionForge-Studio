import type { ResolvedTheme, ThemePreference } from '../types/preferences';

export interface ThemeOption {
  id: ThemePreference;
  label: string;
  description: string;
}

export const THEME_OPTIONS: readonly ThemeOption[] = [
  {
    id: 'system',
    label: 'System (Default)',
    description: 'Automatically matches your Windows dark or light appearance setting.',
  },
  {
    id: 'dark',
    label: 'Studio Dark',
    description: 'Zero-color-cast neutral charcoal (#1E1E1E) for low-glare color accuracy.',
  },
  {
    id: 'light',
    label: 'Paper Light',
    description: 'Neutral daylight studio gray (#EFEFEF) for bright rooms and line art.',
  },
  {
    id: 'neutral-gray',
    label: 'Neutral Mid-Gray',
    description: 'Calibrated photographic mid-gray (#3D3D3D) minimizing simultaneous contrast shift.',
  },
];

export function resolveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (preference === 'system') {
    return systemPrefersDark ? 'dark' : 'light';
  }
  return preference;
}

export function applyThemeToDocument(resolved: ResolvedTheme): void {
  if (typeof document === 'undefined') {
    return;
  }
  const root = document.documentElement;
  root.setAttribute('data-theme', resolved);
  if (resolved === 'dark' || resolved === 'neutral-gray') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

export function getThemeDisplayName(preference: ThemePreference): string {
  const found = THEME_OPTIONS.find((item) => item.id === preference);
  return found ? found.label : 'System (Default)';
}

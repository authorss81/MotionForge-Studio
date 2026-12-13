import { generateId, isValidHexColor } from './projectValidation';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface HsvColor {
  h: number; // 0..360
  s: number; // 0..100
  v: number; // 0..100
}

export interface ColorPalette {
  id: string;
  name: string;
  builtIn: boolean;
  colors: string[];
}

export interface ColorStudioState {
  activePaletteId: string;
  palettes: ColorPalette[];
  recentColors: string[];
}

export const COLOR_STUDIO_STORAGE_KEY = 'motionforge_color_studio_v1';
export const MAX_RECENT_COLORS = 16;
export const MAX_CUSTOM_PALETTES = 24;
export const MAX_COLORS_PER_PALETTE = 48;
export const MAX_PALETTE_NAME_LEN = 40;

export const DEFAULT_COLOR_PALETTES: readonly ColorPalette[] = [
  {
    id: 'palette-studio-animation',
    name: 'Studio Animation',
    builtIn: true,
    colors: [
      '#1A1A1A',
      '#FFFFFF',
      '#3B78FF',
      '#D94141',
      '#2E9E5B',
      '#E5A93B',
      '#7A52C7',
      '#D46A2E',
      '#5B6472',
      '#8FA3BF',
      '#F2C59B',
      '#3A4A3F',
    ],
  },
  {
    id: 'palette-warm-cinema',
    name: 'Warm Cinema',
    builtIn: true,
    colors: [
      '#231B18',
      '#5C3A2E',
      '#9E4730',
      '#D46A2E',
      '#E5A93B',
      '#F4D59D',
      '#FAF3E6',
      '#7D8B75',
      '#465A65',
      '#27333D',
    ],
  },
  {
    id: 'palette-cool-nocturne',
    name: 'Cool Nocturne',
    builtIn: true,
    colors: [
      '#111722',
      '#1F2D42',
      '#314B6E',
      '#3B78FF',
      '#5FA8D3',
      '#A9D6E5',
      '#EBF4F8',
      '#7A52C7',
      '#2E9E5B',
      '#C85A72',
    ],
  },
];

export function createDefaultColorStudioState(): ColorStudioState {
  return {
    activePaletteId: DEFAULT_COLOR_PALETTES[0]!.id,
    palettes: DEFAULT_COLOR_PALETTES.map((p) => ({ ...p, colors: [...p.colors] })),
    recentColors: ['#1A1A1A', '#3B78FF', '#D94141', '#2E9E5B', '#E5A93B', '#FFFFFF'],
  };
}

export function normalizeHexColor(input: string): string | null {
  const trimmed = input.trim();
  const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  if (/^#[0-9a-fA-F]{3}$/.test(withHash)) {
    const r = withHash[1]!;
    const g = withHash[2]!;
    const b = withHash[3]!;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  if (/^#[0-9a-fA-F]{6}$/.test(withHash)) {
    return withHash.toUpperCase();
  }
  return null;
}

export function clampByte(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(255, Math.round(value)));
}

export function hexToRgb(hex: string): RgbColor {
  const normalized = normalizeHexColor(hex) ?? '#000000';
  return {
    r: parseInt(normalized.slice(1, 3), 16),
    g: parseInt(normalized.slice(3, 5), 16),
    b: parseInt(normalized.slice(5, 7), 16),
  };
}

export function rgbToHex(rgb: RgbColor): string {
  const r = clampByte(rgb.r).toString(16).padStart(2, '0');
  const g = clampByte(rgb.g).toString(16).padStart(2, '0');
  const b = clampByte(rgb.b).toString(16).padStart(2, '0');
  return `#${r}${g}${b}`.toUpperCase();
}

export function hexToRgbaString(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  const safeAlpha = Number.isFinite(alpha) ? Math.max(0, Math.min(1, alpha)) : 1;
  return `rgba(${r}, ${g}, ${b}, ${Number(safeAlpha.toFixed(4))})`;
}

export function rgbToHsv(rgb: RgbColor): HsvColor {
  const r = clampByte(rgb.r) / 255;
  const g = clampByte(rgb.g) / 255;
  const b = clampByte(rgb.b) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  let h = 0;
  if (delta > 0) {
    if (max === r) {
      h = 60 * (((g - b) / delta) % 6);
    } else if (max === g) {
      h = 60 * ((b - r) / delta + 2);
    } else {
      h = 60 * ((r - g) / delta + 4);
    }
  }
  if (h < 0) h += 360;

  const s = max === 0 ? 0 : (delta / max) * 100;
  const v = max * 100;

  return {
    h: Math.round(h) % 360,
    s: Math.round(s),
    v: Math.round(v),
  };
}

export function hsvToRgb(hsv: HsvColor): RgbColor {
  const rawH = Number.isFinite(hsv.h) ? hsv.h : 0;
  const h = ((rawH % 360) + 360) % 360;
  const s = Math.max(0, Math.min(100, Number.isFinite(hsv.s) ? hsv.s : 0)) / 100;
  const v = Math.max(0, Math.min(100, Number.isFinite(hsv.v) ? hsv.v : 0)) / 100;

  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;

  let rPrime = 0;
  let gPrime = 0;
  let bPrime = 0;

  if (h < 60) {
    rPrime = c;
    gPrime = x;
  } else if (h < 120) {
    rPrime = x;
    gPrime = c;
  } else if (h < 180) {
    gPrime = c;
    bPrime = x;
  } else if (h < 240) {
    gPrime = x;
    bPrime = c;
  } else if (h < 300) {
    rPrime = x;
    bPrime = c;
  } else {
    rPrime = c;
    bPrime = x;
  }

  return {
    r: Math.round((rPrime + m) * 255),
    g: Math.round((gPrime + m) * 255),
    b: Math.round((bPrime + m) * 255),
  };
}

export function hexToHsv(hex: string): HsvColor {
  return rgbToHsv(hexToRgb(hex));
}

export function hsvToHex(hsv: HsvColor): string {
  return rgbToHex(hsvToRgb(hsv));
}

export function pushRecentColor(
  recentColors: readonly string[],
  hex: string,
  maxItems = MAX_RECENT_COLORS,
): string[] {
  const normalized = normalizeHexColor(hex);
  if (!normalized) {
    return [...recentColors];
  }
  const deduped = recentColors.filter((c) => c.toUpperCase() !== normalized);
  return [normalized, ...deduped].slice(0, Math.max(1, maxItems));
}

export function sanitizePaletteName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').slice(0, MAX_PALETTE_NAME_LEN);
}

export function createCustomPalette(
  state: ColorStudioState,
  name: string,
  initialColors: string[] = [],
): ColorStudioState {
  const customCount = state.palettes.filter((p) => !p.builtIn).length;
  if (customCount >= MAX_CUSTOM_PALETTES) {
    return state;
  }
  const cleanName = sanitizePaletteName(name) || `Palette ${customCount + 1}`;
  const validColors: string[] = [];
  for (const color of initialColors) {
    const norm = normalizeHexColor(color);
    if (norm && !validColors.includes(norm) && validColors.length < MAX_COLORS_PER_PALETTE) {
      validColors.push(norm);
    }
  }
  const nextPalette: ColorPalette = {
    id: generateId('palette'),
    name: cleanName,
    builtIn: false,
    colors: validColors,
  };
  return {
    ...state,
    activePaletteId: nextPalette.id,
    palettes: [...state.palettes, nextPalette],
  };
}

export function renameCustomPalette(
  state: ColorStudioState,
  paletteId: string,
  nextName: string,
): ColorStudioState {
  const cleanName = sanitizePaletteName(nextName);
  if (!cleanName) {
    return state;
  }
  return {
    ...state,
    palettes: state.palettes.map((p) =>
      p.id === paletteId && !p.builtIn ? { ...p, name: cleanName } : p,
    ),
  };
}

export function deleteCustomPalette(
  state: ColorStudioState,
  paletteId: string,
): ColorStudioState {
  const target = state.palettes.find((p) => p.id === paletteId);
  if (!target || target.builtIn) {
    return state;
  }
  const nextPalettes = state.palettes.filter((p) => p.id !== paletteId);
  const nextActive =
    state.activePaletteId === paletteId
      ? (nextPalettes[0]?.id ?? DEFAULT_COLOR_PALETTES[0]!.id)
      : state.activePaletteId;
  return {
    ...state,
    activePaletteId: nextActive,
    palettes: nextPalettes,
  };
}

export function addColorToPalette(
  state: ColorStudioState,
  paletteId: string,
  hex: string,
): ColorStudioState {
  const normalized = normalizeHexColor(hex);
  if (!normalized) {
    return state;
  }
  return {
    ...state,
    palettes: state.palettes.map((p) => {
      if (p.id !== paletteId || p.builtIn) {
        return p;
      }
      if (p.colors.length >= MAX_COLORS_PER_PALETTE || p.colors.includes(normalized)) {
        return p;
      }
      return {
        ...p,
        colors: [...p.colors, normalized],
      };
    }),
  };
}

export function removeColorFromPalette(
  state: ColorStudioState,
  paletteId: string,
  colorIndex: number,
): ColorStudioState {
  return {
    ...state,
    palettes: state.palettes.map((p) => {
      if (p.id !== paletteId || p.builtIn) {
        return p;
      }
      if (colorIndex < 0 || colorIndex >= p.colors.length) {
        return p;
      }
      return {
        ...p,
        colors: p.colors.filter((_, idx) => idx !== colorIndex),
      };
    }),
  };
}

function getStorageSafe(custom?: Pick<Storage, 'getItem' | 'setItem'>): Storage | Pick<Storage, 'getItem' | 'setItem'> | null {
  if (custom) return custom;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function loadColorStudioState(
  customStorage?: Pick<Storage, 'getItem' | 'setItem'>,
): ColorStudioState {
  const defaults = createDefaultColorStudioState();
  const storage = getStorageSafe(customStorage);
  if (!storage) {
    return defaults;
  }

  try {
    const raw = storage.getItem(COLOR_STUDIO_STORAGE_KEY);
    if (!raw || raw.length > 200_000) {
      return defaults;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return defaults;
    }
    const obj = parsed as Record<string, unknown>;

    const customPalettes: ColorPalette[] = [];
    if (Array.isArray(obj.customPalettes)) {
      for (const item of obj.customPalettes) {
        if (customPalettes.length >= MAX_CUSTOM_PALETTES) break;
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const rec = item as Record<string, unknown>;
        if (typeof rec.id !== 'string' || !/^[a-zA-Z0-9_-]{3,64}$/.test(rec.id)) continue;
        if (typeof rec.name !== 'string') continue;
        const cleanName = sanitizePaletteName(rec.name);
        if (!cleanName) continue;
        const colors: string[] = [];
        if (Array.isArray(rec.colors)) {
          for (const c of rec.colors) {
            if (colors.length >= MAX_COLORS_PER_PALETTE) break;
            if (typeof c === 'string' && isValidHexColor(c)) {
              const norm = normalizeHexColor(c);
              if (norm && !colors.includes(norm)) {
                colors.push(norm);
              }
            }
          }
        }
        customPalettes.push({
          id: rec.id,
          name: cleanName,
          builtIn: false,
          colors,
        });
      }
    }

    const recentColors: string[] = [];
    if (Array.isArray(obj.recentColors)) {
      for (const c of obj.recentColors) {
        if (recentColors.length >= MAX_RECENT_COLORS) break;
        if (typeof c === 'string' && isValidHexColor(c)) {
          const norm = normalizeHexColor(c);
          if (norm && !recentColors.includes(norm)) {
            recentColors.push(norm);
          }
        }
      }
    }

    const allPalettes = [...defaults.palettes, ...customPalettes];
    const requestedActiveId = typeof obj.activePaletteId === 'string' ? obj.activePaletteId : '';
    const activePaletteId = allPalettes.some((p) => p.id === requestedActiveId)
      ? requestedActiveId
      : defaults.activePaletteId;

    return {
      activePaletteId,
      palettes: allPalettes,
      recentColors: recentColors.length > 0 ? recentColors : defaults.recentColors,
    };
  } catch {
    return defaults;
  }
}

export function saveColorStudioState(
  state: ColorStudioState,
  customStorage?: Pick<Storage, 'getItem' | 'setItem'>,
): void {
  const storage = getStorageSafe(customStorage);
  if (!storage) return;
  try {
    const payload = {
      activePaletteId: state.activePaletteId,
      recentColors: state.recentColors.slice(0, MAX_RECENT_COLORS),
      customPalettes: state.palettes
        .filter((p) => !p.builtIn)
        .slice(0, MAX_CUSTOM_PALETTES)
        .map((p) => ({
          id: p.id,
          name: p.name,
          colors: p.colors.slice(0, MAX_COLORS_PER_PALETTE),
        })),
    };
    storage.setItem(COLOR_STUDIO_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

import { useEffect } from 'react';

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

/** Yalnızca güvenli #RRGGBB değerlerini kabul eder. */
export function normalizeBrandColor(value: string | null | undefined): string | null {
  if (!value) return null;
  const candidate = value.trim();
  return HEX_COLOR.test(candidate) ? candidate : null;
}

export type ThemeMode = 'dark' | 'light';
const THEME_KEY = 'kafeix_theme';

export function getStoredTheme(): ThemeMode {
  return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
}

export function applyTheme(mode: ThemeMode): void {
  document.documentElement.dataset.theme = mode;
  localStorage.setItem(THEME_KEY, mode);
}

/** Uygulama çizilmeden önce kayıtlı temayı uygular (koyu tema varsayılandır). */
export function initTheme(): void {
  document.documentElement.dataset.theme = getStoredTheme();
}

/** Tailwind tokenlarından CSS değişkeni okur (çizim APIs için). */
export function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function relativeLuminance(hex: string): number {
  const channels = hex
    .slice(1)
    .match(/../g)!
    .map((part) => parseInt(part, 16) / 255)
    .map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/**
 * İşletme marka rengini yalnızca `accent` rolüne bağlar.
 * Durum renkleri (success/warning/danger) ve diğer yüzeyler değişmez.
 */
export function applyAccent(color: string | null | undefined): void {
  const root = document.documentElement;
  const valid = normalizeBrandColor(color);

  if (!valid) {
    root.style.removeProperty('--color-accent');
    root.style.removeProperty('--color-on-accent');
    return;
  }

  root.style.setProperty('--color-accent', valid);
  // Açık renkli vurgu üzerine koyu, koyu renkli vurgu üzerine açık metin; temadan bağımsız.
  root.style.setProperty(
    '--color-on-accent',
    relativeLuminance(valid) > 0.35 ? '#17130f' : '#fffaf2',
  );
}

/** Marka rengi değiştiğinde temayı güncel tutar; bileşen kaldırılınca varsayılana döner. */
export function useBrandTheme(color: string | null | undefined): void {
  useEffect(() => {
    applyAccent(color);
    return () => applyAccent(null);
  }, [color]);
}

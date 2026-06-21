/**
 * Theme definitions and application
 */

export const THEMES = {
  dark: {
    id: 'dark',
    name: 'Dark',
    bg: '#0f0f0f',
    text: '#f5f5f5',
    accent: '#c9a227',
    muted: '#9ca3af'
  },
  light: {
    id: 'light',
    name: 'Light',
    bg: '#ffffff',
    text: '#1a1a1a',
    accent: '#2c5282',
    muted: '#6b7280'
  },
  blue: {
    id: 'blue',
    name: 'Blue',
    bg: '#0a1628',
    text: '#e8f0fe',
    accent: '#4a9eff',
    muted: '#94a3b8'
  },
  minimal: {
    id: 'minimal',
    name: 'Minimal',
    bg: '#1a1a1a',
    text: '#e0e0e0',
    accent: '#e0e0e0',
    muted: '#888888'
  },
  'high-contrast': {
    id: 'high-contrast',
    name: 'High Contrast',
    bg: '#000000',
    text: '#ffff00',
    accent: '#ffffff',
    muted: '#ffffff'
  }
};

export const THEME_IDS = Object.keys(THEMES);

/**
 * Apply theme CSS variables to a root element
 */
export function applyTheme(themeId, rootEl = document.documentElement) {
  const theme = THEMES[themeId] || THEMES.dark;
  rootEl.setAttribute('data-theme', theme.id);
  rootEl.style.setProperty('--theme-bg', theme.bg);
  rootEl.style.setProperty('--theme-text', theme.text);
  rootEl.style.setProperty('--theme-accent', theme.accent);
  rootEl.style.setProperty('--theme-muted', theme.muted);
  return theme;
}

export function getThemeName(themeId) {
  return THEMES[themeId]?.name || themeId;
}

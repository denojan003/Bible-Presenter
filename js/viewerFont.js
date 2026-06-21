/**
 * Projector / second-display font settings (shared constants)
 */

export const VIEWER_FONT_PRESETS = {
  normal: { id: 'normal', label: 'Normal', scale: 1 },
  large: { id: 'large', label: 'Large', scale: 1.45 },
  xlarge: { id: 'xlarge', label: 'Extra Large', scale: 1.9 },
  huge: { id: 'huge', label: 'Huge', scale: 2.5 }
};

export const DEFAULT_VIEWER_FONT = {
  offset: 0,
  preset: 'large',
  chapterMode: 'fit'
};

export function getViewerPresetScale(presetId) {
  return VIEWER_FONT_PRESETS[presetId]?.scale ?? 1;
}

export function getViewerFontScale(settings) {
  const preset = getViewerPresetScale(settings?.preset);
  const offset = 1 + (settings?.offset ?? 0) * 0.12;
  return preset * offset;
}

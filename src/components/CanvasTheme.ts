import { createContext } from 'react';
import type { ArtboardTheme, DesignSources, ThemeColors, ThemeTextStyle } from '../types/design';

export const CanvasTheme = createContext<ArtboardTheme>({ colors: { text: [], fill: [], border: [] }, textStyles: [] });

export function mergeArtboardThemes(themes: ArtboardTheme[], sources?: DesignSources): ArtboardTheme {
  const swatches = sources?.files.flatMap(file => file.missing ? [] : (file.tokens || []).map(token => token.split(': ')[1])) || [];
  const colors: ThemeColors = { text: [], fill: [], border: [] };
  for (const category of ['text', 'fill', 'border'] as const) {
    const totals = new Map<string, number>();
    for (const theme of themes) {
      theme.colors[category].forEach((color, index) => totals.set(color, (totals.get(color) || 0) + 16 - index));
    }
    colors[category] = Array.from(new Set([...swatches, ...Array.from(totals).sort((a, b) => b[1] - a[1]).map(entry => entry[0])])).slice(0, 12);
  }
  const presets = new Map<string, ThemeTextStyle>();
  for (const theme of themes) {
    for (const style of theme.textStyles) {
      const key = JSON.stringify(style.styles);
      if (!presets.has(key) || style.name === 'Heading') presets.set(key, style);
    }
  }
  let heading = 0;
  const textStyles = Array.from(presets.values()).sort((a, b) => parseFloat(b.styles.fontSize) - parseFloat(a.styles.fontSize))
    .map(preset => preset.name === 'Heading' ? { ...preset, name: `Heading ${++heading}` } : preset);
  return { colors, textStyles };
}

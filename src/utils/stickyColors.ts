import type { StickyColor } from '../types/design';

interface StickySwatch {
  id: StickyColor;
  label: keyof typeof import('../messages').zhCN;
  fill: string;
  ink: string;
}

export const stickyPalette: readonly StickySwatch[] = [
  { id: 'yellow', label: 'Default yellow', fill: '#FEF4A2', ink: '#433D25' },
  { id: 'gray', label: 'Gray', fill: '#D7D6D0', ink: '#383835' },
  { id: 'red', label: 'Red', fill: '#F5C7C2', ink: '#542D2B' },
  { id: 'orange', label: 'Orange', fill: '#F8D9B8', ink: '#513820' },
  { id: 'green', label: 'Green', fill: '#D0E5C8', ink: '#33452B' },
  { id: 'teal', label: 'Teal', fill: '#C4E4E0', ink: '#234642' },
  { id: 'blue', label: 'Blue', fill: '#C8DAF6', ink: '#293F59' },
  { id: 'purple', label: 'Purple', fill: '#DBCEF1', ink: '#413354' },
  { id: 'pink', label: 'Pink', fill: '#F4CAE0', ink: '#513546' },
];

const sand: StickySwatch = { id: 'sand', label: 'Sand', fill: '#EAE4D9', ink: '#4F473A' };

export function stickySwatch(id: StickyColor): StickySwatch {
  return id === 'sand' ? sand : stickyPalette.find(color => color.id === id) ?? stickyPalette[0];
}

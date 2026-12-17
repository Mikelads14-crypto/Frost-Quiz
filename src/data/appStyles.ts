import { AppStyle } from '../types';

export interface AppStyleOption {
  id: AppStyle;
  label: string;
  description: string;
  primarySwatch: string;
  secondarySwatch: string;
  themeColorLight: string;
  themeColorDark: string;
}

export const APP_STYLES: AppStyleOption[] = [
  {
    id: 'frost',
    label: 'Frost',
    description: 'Crisp arctic blue glass and slate',
    primarySwatch: '#0284c7',
    secondarySwatch: '#38bdf8',
    themeColorLight: '#0284c7',
    themeColorDark: '#060b14',
  },
  {
    id: 'flames',
    label: 'Flames',
    description: 'Warm ember orange, crimson, and charcoal',
    primarySwatch: '#d4460b',
    secondarySwatch: '#f59e0b',
    themeColorLight: '#d4460b',
    themeColorDark: '#120805',
  },
  {
    id: 'christmas',
    label: 'Christmas',
    description: 'Festive holly red and pine evergreen',
    primarySwatch: '#dc2626',
    secondarySwatch: '#15803d',
    themeColorLight: '#dc2626',
    themeColorDark: '#06130c',
  },
];

export const APP_STYLE_STORAGE_KEY = 'fq_style';

export function normalizeAppStyle(raw: string | null | undefined): AppStyle {
  if (raw === 'flames' || raw === 'christmas' || raw === 'frost') {
    return raw;
  }
  return 'frost';
}

export function getAppStyleOption(style: AppStyle): AppStyleOption {
  return APP_STYLES.find((s) => s.id === style) ?? APP_STYLES[0];
}

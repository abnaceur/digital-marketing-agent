export const colors = {
  digital: { void: '#02050A', panel: '#07101D', panelSoft: '#091526', ink: '#F5F7FF', muted: '#8290AA', mutedStrong: '#A9B4C9', cyan: '#02D8FF', blue: '#3758FF', violet: '#913DFF', gold: '#E8B84B', verified: '#42F6A3' },
  sahara: { paper: '#FBF9F5', ink: '#171717', sand: '#B88352', pale: '#F1E8DE', muted: '#675F57' },
  core: { paper: '#FBF9F5', ink: '#171717', bronze: '#B88352', info: '#356A8B', verified: '#42F6A3' }
} as const;

export const typography = {
  familyPrimary: 'Manrope', familySystem: 'DM Mono',
  displayXl: { size: 116, weight: 800, lineHeight: .92 },
  displayLg: { size: 92, weight: 800, lineHeight: .96 },
  headline: { size: 76, weight: 800, lineHeight: .98 },
  cardTitle: { size: 52, weight: 700, lineHeight: 1.02 },
  body: { size: 34, weight: 500, lineHeight: 1.45 },
  support: { size: 32, weight: 500, lineHeight: 1.38 },
  systemLabel: { size: 24, weight: 500, lineHeight: 1.2 },
  evidence: { size: 28, weight: 400, lineHeight: 1.35 },
  cta: { size: 34, weight: 700, lineHeight: 1.1 }
} as const;

export const layout = { columns: 12, rhythm: 8, defaultSafePercent: 8, accentSurfaceMaxPercent: 15 } as const;

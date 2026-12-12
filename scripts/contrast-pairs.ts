export interface ContrastPair {
  name: string;
  fg: string;
  bg: string;
  min: number;
}

export const CONTRAST_PAIRS: ContrastPair[] = [
  // Light mode — Primary
  { name: 'primary-500 large text on white', fg: '#0e8a70', bg: '#ffffff', min: 3 },
  { name: 'primary-600 button text white', fg: '#ffffff', bg: '#0b7a64', min: 4.5 },
  { name: 'primary-700 link on white', fg: '#08614f', bg: '#ffffff', min: 4.5 },
  { name: 'primary-800 on primary-50', fg: '#064c3e', bg: '#e8f5f1', min: 4.5 },

  // Light mode — Accent
  { name: 'accent-600 button text white', fg: '#ffffff', bg: '#b4532a', min: 4.5 },
  { name: 'accent-700 on accent-50', fg: '#93401f', bg: '#fbefe8', min: 4.5 },

  // Light mode — Neutral & controls
  { name: 'neutral-400 border on surface', fg: '#7d8983', bg: '#ffffff', min: 3 },
  { name: 'neutral-400 border on bg', fg: '#7d8983', bg: '#faf8f5', min: 3 },
  { name: 'neutral-500 meta on surface', fg: '#66726d', bg: '#ffffff', min: 4.5 },
  { name: 'neutral-600 secondary on surface', fg: '#4f5b56', bg: '#ffffff', min: 4.5 },
  { name: 'neutral-600 secondary on bg', fg: '#4f5b56', bg: '#faf8f5', min: 4.5 },
  { name: 'neutral-900 text on bg', fg: '#1c2421', bg: '#faf8f5', min: 4.5 },

  // Light mode — Semantic & focus
  { name: 'success-text on success-soft', fg: '#0f5c2d', bg: '#e9f7ee', min: 4.5 },
  { name: 'success-solid text white', fg: '#ffffff', bg: '#157a3d', min: 4.5 },
  { name: 'warning-text on warning-soft', fg: '#7a4505', bg: '#fef5e7', min: 4.5 },
  { name: 'warning-solid text white', fg: '#ffffff', bg: '#a15c07', min: 4.5 },
  { name: 'danger-text on danger-soft', fg: '#8e1b1b', bg: '#fdecec', min: 4.5 },
  { name: 'danger-solid / panic text white', fg: '#ffffff', bg: '#c62828', min: 4.5 },
  { name: 'info-text on info-soft', fg: '#164a84', bg: '#eaf2fb', min: 4.5 },
  { name: 'info-solid text white', fg: '#ffffff', bg: '#1d5fa8', min: 4.5 },
  { name: 'focus ring on bg', fg: '#1d5fa8', bg: '#faf8f5', min: 3 },

  // Dark mode
  { name: 'dark text on bg', fg: '#ecf2ef', bg: '#0f1a17', min: 4.5 },
  { name: 'dark text-muted on surface', fg: '#a9b8b1', bg: '#17241f', min: 4.5 },
  { name: 'dark border-control on surface', fg: '#6b7b74', bg: '#17241f', min: 3 },
  { name: 'dark on-action on action', fg: '#062019', bg: '#4fc9a8', min: 4.5 },
  { name: 'dark action text on bg', fg: '#4fc9a8', bg: '#0f1a17', min: 4.5 },
  { name: 'dark accent on surface', fg: '#f0a07a', bg: '#17241f', min: 4.5 },
  { name: 'dark on-accent on accent-action', fg: '#1c2421', bg: '#f0a07a', min: 4.5 },
  { name: 'dark success on surface', fg: '#6fd39a', bg: '#17241f', min: 4.5 },
  { name: 'dark warning on surface', fg: '#f5c04a', bg: '#17241f', min: 4.5 },
  { name: 'dark danger text on surface', fg: '#ff8a80', bg: '#17241f', min: 4.5 },
  { name: 'dark info / focus on surface', fg: '#8dbdf5', bg: '#17241f', min: 4.5 },
  { name: 'dark success badge', fg: '#6fd39a', bg: '#132e22', min: 4.5 },
  { name: 'dark warning badge', fg: '#f5c04a', bg: '#2d220d', min: 4.5 },
  { name: 'dark danger badge', fg: '#ff8a80', bg: '#361616', min: 4.5 },
  { name: 'dark info badge', fg: '#8dbdf5', bg: '#13253a', min: 4.5 },
  { name: 'dark action soft badge', fg: '#4fc9a8', bg: '#143028', min: 4.5 },

  // Brand hero surfaces (SatuPagar) and HeroUI bridge foregrounds
  { name: 'on-hero on hero-from', fg: '#ffffff', bg: '#0b7a64', min: 4.5 },
  { name: 'on-hero on hero-to', fg: '#ffffff', bg: '#043a30', min: 4.5 },
  { name: 'on-hero-muted on hero-from', fg: '#e8f5f1', bg: '#0b7a64', min: 4.5 },
  { name: 'on-hero-muted on hero-to', fg: '#e8f5f1', bg: '#043a30', min: 4.5 },
  { name: 'hero button text on white', fg: '#064c3e', bg: '#ffffff', min: 4.5 },
  { name: 'default fg on default fill', fg: '#1c2421', bg: '#e6eae8', min: 4.5 },
  { name: 'dark on-hero on hero-from', fg: '#ecf2ef', bg: '#0e5a49', min: 4.5 },
  { name: 'dark on-hero-muted on hero-from', fg: '#cceae0', bg: '#0e5a49', min: 4.5 },
  { name: 'dark on-success on success', fg: '#062019', bg: '#6fd39a', min: 4.5 },
  { name: 'dark on-warning on warning', fg: '#1c2421', bg: '#f5c04a', min: 4.5 },
  { name: 'dark default fg on default fill', fg: '#ecf2ef', bg: '#1f2e29', min: 4.5 },

  // Charts & Heatmap (03 §2.5)
  { name: 'chart-1 on white', fg: '#0b7a64', bg: '#ffffff', min: 4.5 },
  { name: 'chart-2 on white', fg: '#b4532a', bg: '#ffffff', min: 4.5 },
  { name: 'chart-3 on white', fg: '#1d5fa8', bg: '#ffffff', min: 4.5 },
  { name: 'chart-4 on white', fg: '#a15c07', bg: '#ffffff', min: 4.5 },
  { name: 'chart-5 on white', fg: '#7b3f8c', bg: '#ffffff', min: 4.5 },
  { name: 'chart-6 on white', fg: '#4f5b56', bg: '#ffffff', min: 4.5 },
  { name: 'heatmap 0-49%', fg: '#8e1b1b', bg: '#fdecec', min: 4.5 },
  { name: 'heatmap 50-74%', fg: '#7a4505', bg: '#fef5e7', min: 4.5 },
  { name: 'heatmap 75-89%', fg: '#064c3e', bg: '#cceae0', min: 4.5 },
  { name: 'heatmap 90-99%', fg: '#043a30', bg: '#99d4c2', min: 4.5 },
  { name: 'heatmap 100%', fg: '#ffffff', bg: '#0b7a64', min: 4.5 },
];

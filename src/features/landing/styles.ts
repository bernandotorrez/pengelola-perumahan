/**
 * The landing page is a marketing surface with its own fixed light look, so it uses the brand palette
 * (primary-*, accent-*, neutral-*) and fixed status colours instead of the semantic tokens that flip in dark mode.
 */
export const page = 'bg-[#faf8f5] text-neutral-900';
export const container = 'mx-auto w-full max-w-[1200px] px-6';

export const focusLight =
  'outline-offset-2 focus-visible:outline-2 focus-visible:outline-[#1d5fa8]';
export const focusDark = 'outline-offset-2 focus-visible:outline-2 focus-visible:outline-white';

const btn =
  'inline-flex min-h-12 items-center justify-center rounded-[14px] px-7 py-3.5 text-center font-bold no-underline transition-colors';
export const btnAccent = `${btn} bg-accent-600 text-white hover:bg-accent-700 ${focusLight}`;
export const btnAccentOnDark = `${btn} bg-accent-600 text-white hover:bg-accent-700 ${focusDark}`;
export const btnGhostOnDark = `${btn} border-2 border-primary-200 text-white hover:bg-primary-800 ${focusDark}`;
export const btnOnDark = `${btn} bg-white text-primary-900 hover:bg-primary-50 ${focusDark}`;

export const h2 =
  'm-0 text-[clamp(1.875rem,3.6vw,2.75rem)] leading-[1.12] font-extrabold tracking-[-0.025em] text-primary-900';
export const lead = 'm-0 text-lg text-neutral-600';

/** Fixed status colours for the sample screens (same values as the light status tokens). */
export const chip = {
  success: 'bg-[#e9f7ee] text-[#0f5c2d]',
  warning: 'bg-[#fef5e7] text-[#7a4505]',
  danger: 'bg-[#fdecec] text-[#8e1b1b]',
  info: 'bg-[#eaf2fb] text-[#164a84]',
} as const;

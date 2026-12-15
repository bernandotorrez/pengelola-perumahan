/** Monthly subscription per estate, in whole rupiah (D6: money is an integer). */
export const PRICE_PER_MONTH = 500_000;
/** Estate size used only to illustrate the per-home cost on the pricing card. */
export const REFERENCE_HOMES = 500;
export const PRICE_PER_HOME = Math.round(PRICE_PER_MONTH / REFERENCE_HOMES);

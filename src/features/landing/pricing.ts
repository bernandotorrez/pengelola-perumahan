/** Monthly price per estate by number of homes, in whole rupiah (D6). Every tier includes every feature. */
export const PRICE_TIERS = [
  { maxHomes: 100, price: 100_000 },
  { maxHomes: 200, price: 200_000 },
  { maxHomes: 300, price: 300_000 },
  { maxHomes: 400, price: 400_000 },
  { maxHomes: 500, price: 500_000 },
] as const;

/** Largest tier on the price list; bigger estates get a quote. */
export const MAX_TIER_HOMES = Math.max(...PRICE_TIERS.map((tier) => tier.maxHomes));
export const STARTING_PRICE = Math.min(...PRICE_TIERS.map((tier) => tier.price));
export const HIGHEST_PRICE = Math.max(...PRICE_TIERS.map((tier) => tier.price));

/** First home number covered by a tier (1, 101, 201, ...). */
export function tierMinHomes(index: number): number {
  return (PRICE_TIERS[index - 1]?.maxHomes ?? 0) + 1;
}

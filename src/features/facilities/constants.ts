import type { Enums } from '@/lib/database.types';

export const facilityTypes = [
  'park',
  'road',
  'street_light',
  'drainage',
  'security_post',
  'community_hall',
  'field',
  'gate',
  'water_pump',
  'waste_bin',
  'other',
] as const satisfies readonly Enums<'facility_type'>[];

export const facilityConditions = [
  'good',
  'needs_attention',
  'broken',
] as const satisfies readonly Enums<'facility_condition'>[];

-- Migration 20270112010100: bill type for a paid UMKM advertisement (D62, docs/superpowers/plans/2027-01-11-iklan-umkm.md).
-- Alone in its file: a new enum value cannot be used in the transaction that adds it.
alter type public.bill_type add value if not exists 'umkm_ad';

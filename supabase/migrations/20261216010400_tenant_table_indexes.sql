-- Migration 20261216010400: the two tenant-table indexes that multi-estate growth makes worthwhile (T5.04).
-- The other 14 child tables without an estate_id-leading index were reviewed and left alone: every RLS policy and
-- every query on them reaches rows through a parent key that already has an index (docs/runbooks/uji-beban.md).
-- job_runs got its per-estate index in 20261216010300.

-- storage.objects policies on the 'documents' bucket call private.document_file_in_use(estate, path) for each file
-- an uploader reads or deletes. documents already narrows by estate (documents_estate_access_idx), but this lookup
-- had nothing on document_versions, so it scanned the versions of every estate.
create index document_versions_estate_path_idx on public.document_versions (estate_id, file_path);

-- list_shift_swap_requests() returns every request of the estate, newest first, to the security coordinator.
-- Every existing index starts with a user or shift id, so the estate-wide list scanned all estates.
create index shift_swaps_estate_created_idx on public.shift_swap_requests (estate_id, created_at desc);

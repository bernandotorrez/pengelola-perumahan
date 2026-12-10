-- Migration 002700: Public QR receipt verification RPC with IP rate limit and zero PII (docs/05 §4, 07 §3, T1.19)

create or replace function public.verify_receipt_public(
  p_code text,
  p_ip text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean text := upper(regexp_replace(coalesce(p_code, ''), '\s+', '', 'g'));
  v_window timestamptz := date_trunc('minute', now());
  v_rl_key text := 'receipt_verify:' || coalesce(nullif(trim(coalesce(p_ip, '')), ''), 'anon');
  v_hits integer;
  v_row record;
begin
  -- IP rate limit: 60 requests / minute
  insert into private.rate_limits (key, window_start, count)
  values (v_rl_key, v_window, 1)
  on conflict (key, window_start) do update
    set count = private.rate_limits.count + 1
  returning count into v_hits;

  if v_hits > 60 then
    return jsonb_build_object('valid', false, 'status', 'rate_limited', 'error', 'common.rate_limited');
  end if;

  if v_clean = '' or length(v_clean) > 24 then
    return jsonb_build_object('valid', false, 'status', 'not_found');
  end if;

  select
    r.number,
    r.issued_at,
    r.voided_at,
    r.void_reason,
    (r.snapshot ->> 'total')::bigint as total,
    e.name as estate_name,
    u.label as unit_label
  into v_row
  from public.receipts r
  join public.estates e on e.id = r.estate_id
  join public.units u on u.id = r.unit_id
  where r.public_code = v_clean;

  if v_row.number is null then
    return jsonb_build_object('valid', false, 'status', 'not_found');
  end if;

  return jsonb_build_object(
    'valid', v_row.voided_at is null,
    'status', case when v_row.voided_at is null then 'valid' else 'void' end,
    'estate_name', v_row.estate_name,
    'number', v_row.number,
    'issued_at', v_row.issued_at,
    'total', v_row.total,
    'unit_label', v_row.unit_label,
    'voided_at', v_row.voided_at,
    'void_reason', v_row.void_reason
  );
end;
$$;
revoke execute on function public.verify_receipt_public(text, text) from public;
grant execute on function public.verify_receipt_public(text, text) to anon, authenticated, service_role;

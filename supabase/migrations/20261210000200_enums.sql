-- Migration 000200: Domain enum types (docs/04-database-schema.md §2)
create type public.app_role as enum (
  'super_admin','ketua_rw','ketua_rt','bendahara','sekretaris','koordinator_security','security'
);
create type public.occupancy_status as enum ('owner_occupied','rented','vacant','renovation','not_handed_over');
create type public.billing_party as enum ('owner','tenant');
create type public.household_status as enum ('pending_verification','verified','rejected','moved_out');
create type public.household_occupancy as enum ('owner','tenant','owner_family','other');
create type public.relationship as enum (
  'head','husband','wife','child','child_in_law','grandchild','parent','parent_in_law',
  'sibling','other_relative','domestic_worker','other'
);
create type public.residency_status as enum ('permanent','contract','staying_with','temporary');
create type public.gender as enum ('male','female');
create type public.bill_type as enum ('ipl','levy','asset_rental');
create type public.bill_status as enum ('unpaid','pending_verification','waiver_pending','paid','waived','cancelled');
create type public.payment_method as enum ('transfer','cash','gateway','credit');
create type public.payment_status as enum ('pending','approved','rejected','cancelled');
create type public.cash_account_type as enum ('bank','cash');
create type public.cash_direction as enum ('in','out');
create type public.cash_tx_status as enum ('pending_approval','posted','rejected','void');
create type public.report_category as enum (
  'cleanliness','security','broken_facility','street_light','drainage','public_order','noise','animal','other'
);
create type public.report_status as enum ('new','in_progress','resolved','rejected');
create type public.content_visibility as enum ('private','public');
create type public.asset_kind as enum ('item','space');
create type public.asset_condition as enum ('good','fair','damaged','lost');
create type public.loan_status as enum ('requested','approved','rejected','borrowed','returned','cancelled','overdue');
create type public.camera_visibility as enum ('public','internal');
create type public.business_category as enum (
  'food_beverage','snacks_cakes','services','fashion','crafts','health_beauty','electronics_repair','tutoring','other'
);
create type public.business_status as enum ('draft','pending_review','active','rejected','inactive');
create type public.panic_type as enum ('general','fire','crime','medical','other');
create type public.panic_status as enum ('active','acknowledged','resolved','false_alarm','cancelled');
create type public.panic_stage as enum ('initial','neighbors','escalation');
create type public.announcement_category as enum ('general','finance','security','event','cleanliness','emergency','other');
create type public.publish_status as enum ('draft','scheduled','published','archived');
create type public.audience_type as enum ('all','rts','blocks','roles');
create type public.shift_status as enum ('scheduled','on_duty','completed','absent','cancelled');
create type public.swap_status as enum ('pending_peer','pending_coordinator','approved','rejected','cancelled');
create type public.event_kind as enum ('board_meeting','community_activity');
create type public.event_category as enum (
  'sports','gathering','religious','social','community_service','celebration','education','meeting','other'
);
create type public.event_status as enum ('scheduled','cancelled','completed');
create type public.rsvp_status as enum ('yes','no','maybe');
create type public.series_frequency as enum ('weekly','monthly_by_date','monthly_by_weekday');
create type public.visitor_type as enum ('guest','family','courier','ride_hailing','worker','other');
create type public.visitor_pass_status as enum ('active','used','expired','cancelled');
create type public.visitor_log_status as enum ('awaiting_host','checked_in','checked_out','denied');
create type public.host_decision as enum ('approved','rejected','security_decided');
create type public.facility_type as enum (
  'park','road','street_light','drainage','security_post','community_hall','field','gate','water_pump','waste_bin','other'
);
create type public.facility_condition as enum ('good','needs_attention','broken');
create type public.ticket_priority as enum ('low','medium','high','urgent');
create type public.ticket_status as enum ('open','scheduled','in_progress','done','cancelled');
create type public.maintenance_interval as enum ('weekly','monthly','quarterly','semiannual','yearly');
create type public.vendor_category as enum (
  'cleaning','security','electrical','landscaping','building_repair','waste_collection','water','other'
);
create type public.vendor_status as enum ('active','inactive','blocked');
create type public.contract_status as enum ('draft','active','expired','terminated');
create type public.poll_type as enum ('single_choice','multiple_choice','yes_no');
create type public.poll_status as enum ('draft','open','closed','cancelled');
create type public.results_visibility as enum ('after_close','live');
create type public.doc_access_level as enum ('residents','board','restricted');
create type public.device_platform as enum ('android','web','ios_pwa');
create type public.voting_right as enum ('occupant','owner');

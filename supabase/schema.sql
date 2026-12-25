-- URBIXEL — Supabase PostgreSQL Schema & Storage Configuration
-- Apply this script in your Supabase SQL Editor (Project > SQL Editor).
-- Server-side access uses SUPABASE_SECRET_KEY from Express API routes;
-- secret keys are never exposed to the browser client.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Infrastructure Locations (Drainage Network Nodes)
-- ---------------------------------------------------------------------------
create table if not exists public.infrastructure_locations (
  id text primary key,
  code text not null unique,
  name text not null,
  zone text not null,
  type text not null check (type in (
    'intake_grate',
    'box_culvert',
    'junction_chamber',
    'storm_channel',
    'pump_station',
    'outfall'
  )),
  lat double precision not null,
  lng double precision not null,
  elevation_meters double precision not null default 0,
  condition_defect_index integer not null check (condition_defect_index between 0 and 100),
  geographic_vulnerability integer not null check (geographic_vulnerability between 0 and 100),
  historical_incidents integer not null default 0 check (historical_incidents >= 0),
  capacity_m3s double precision not null default 1.0 check (capacity_m3s > 0),
  last_inspected_at timestamptz not null default now(),
  notes text not null default '',
  is_simulated boolean not null default true,
  updated_at timestamptz not null default now()
);

create index if not exists idx_infra_locations_zone
  on public.infrastructure_locations (zone);

-- ---------------------------------------------------------------------------
-- 2. Drainage Network Edges (Upstream -> Downstream Directed Dependencies)
-- ---------------------------------------------------------------------------
create table if not exists public.drainage_edges (
  id text primary key,
  from_node_id text not null references public.infrastructure_locations(id) on delete cascade,
  to_node_id text not null references public.infrastructure_locations(id) on delete cascade,
  length_meters integer not null check (length_meters > 0),
  pipe_diameter_mm integer not null check (pipe_diameter_mm > 0),
  slope_percent double precision not null,
  is_simulated boolean not null default true,
  constraint chk_no_self_loop check (from_node_id <> to_node_id)
);

create index if not exists idx_drainage_edges_from
  on public.drainage_edges (from_node_id);
create index if not exists idx_drainage_edges_to
  on public.drainage_edges (to_node_id);

-- ---------------------------------------------------------------------------
-- 3. AI Inspection Reports (Gemini Vision Findings)
-- ---------------------------------------------------------------------------
create table if not exists public.inspection_reports (
  id text primary key,
  node_id text references public.infrastructure_locations(id) on delete set null,
  node_name text not null,
  image_url text not null,
  storage_path text,
  image_mime_type text not null,
  summary text not null,
  overall_condition text not null check (overall_condition in ('Severe', 'Degraded', 'Fair', 'Good')),
  suggested_defect_index integer not null check (suggested_defect_index between 0 and 100),
  findings jsonb not null default '[]'::jsonb,
  limitations_note text not null default '',
  model_name text not null,
  confidence_supported boolean not null default false,
  applied_to_node boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_inspection_reports_node
  on public.inspection_reports (node_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 4. Risk Assessments (Snapshots of Predictive Heuristic Engine Evaluations)
-- ---------------------------------------------------------------------------
create table if not exists public.risk_assessments (
  id uuid primary key default gen_random_uuid(),
  node_id text not null references public.infrastructure_locations(id) on delete cascade,
  scenario_id text not null,
  rainfall_mm_hr double precision not null check (rainfall_mm_hr >= 0),
  total_score integer not null check (total_score between 0 and 100),
  risk_level text not null check (risk_level in ('Critical', 'High', 'Moderate', 'Low')),
  factor_breakdown jsonb not null,
  upstream_pressure_points integer not null default 0,
  downstream_affected_count integer not null default 0,
  contributing_factors jsonb not null default '[]'::jsonb,
  recommended_action text not null,
  urgency text not null check (urgency in ('Immediate', 'Within 24h', 'Within 72h', 'Routine')),
  explanation text not null,
  assessed_at timestamptz not null default now()
);

create index if not exists idx_risk_assessments_node_time
  on public.risk_assessments (node_id, assessed_at desc);

-- ---------------------------------------------------------------------------
-- 5. User Reports (Field & Citizen Infrastructure Issue Submissions)
-- ---------------------------------------------------------------------------
create table if not exists public.user_reports (
  id text primary key,
  title text not null,
  description text not null,
  category text not null check (category in (
    'Blocked Drain',
    'Waste Accumulation',
    'Structural Crack',
    'Standing Water',
    'Damaged Grate',
    'Silt Buildup'
  )),
  status text not null default 'Open' check (status in (
    'Open',
    'Under Review',
    'Dispatched',
    'Resolved'
  )),
  severity text not null check (severity in ('Critical', 'High', 'Moderate', 'Low')),
  node_id text references public.infrastructure_locations(id) on delete set null,
  lat double precision not null,
  lng double precision not null,
  address_label text not null,
  photo_url text,
  storage_path text,
  reported_by text not null,
  user_id uuid references auth.users(id) on delete set null,
  is_simulated boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_reports_status
  on public.user_reports (status, created_at desc);

-- ---------------------------------------------------------------------------
-- 6. Maintenance Records (Activity Log, Alerts & Dispatches)
-- ---------------------------------------------------------------------------
create table if not exists public.maintenance_records (
  id text primary key,
  node_id text references public.infrastructure_locations(id) on delete set null,
  node_name text not null,
  action_type text not null check (action_type in (
    'alert',
    'inspection',
    'dispatch',
    'repair',
    'cleaning',
    'report',
    'simulation'
  )),
  title text not null,
  detail text not null,
  actor text not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_maintenance_records_time
  on public.maintenance_records (created_at desc);

-- ---------------------------------------------------------------------------
-- 7. App Scenario Settings (Active Simulated Rainfall Preset)
-- ---------------------------------------------------------------------------
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row Level Security (RLS)
-- ---------------------------------------------------------------------------
alter table public.infrastructure_locations enable row level security;
alter table public.drainage_edges enable row level security;
alter table public.inspection_reports enable row level security;
alter table public.risk_assessments enable row level security;
alter table public.user_reports enable row level security;
alter table public.maintenance_records enable row level security;
alter table public.app_settings enable row level security;

-- Authenticated read access for direct client policies (if ever used).
-- Server API uses SUPABASE_SECRET_KEY and validates requests server-side.
drop policy if exists "Authenticated read locations" on public.infrastructure_locations;
create policy "Authenticated read locations"
  on public.infrastructure_locations for select to authenticated using (true);

drop policy if exists "Authenticated read edges" on public.drainage_edges;
create policy "Authenticated read edges"
  on public.drainage_edges for select to authenticated using (true);

drop policy if exists "Authenticated read inspections" on public.inspection_reports;
create policy "Authenticated read inspections"
  on public.inspection_reports for select to authenticated using (true);

drop policy if exists "Authenticated read assessments" on public.risk_assessments;
create policy "Authenticated read assessments"
  on public.risk_assessments for select to authenticated using (true);

drop policy if exists "Authenticated read reports" on public.user_reports;
create policy "Authenticated read reports"
  on public.user_reports for select to authenticated using (true);

drop policy if exists "Authenticated read maintenance" on public.maintenance_records;
create policy "Authenticated read maintenance"
  on public.maintenance_records for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- Supabase Storage Bucket for Infrastructure Inspection & Report Images
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'urbixel-images',
  'urbixel-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

-- Explicit server-only privileges for service_role (keeps RLS strictly enforced for client roles).
grant usage on schema public to service_role;
grant select, insert, update, delete on table
  public.infrastructure_locations,
  public.drainage_edges,
  public.inspection_reports,
  public.risk_assessments,
  public.user_reports,
  public.maintenance_records,
  public.app_settings
to service_role;

-- Ensure PostgREST immediately detects newly created tables
notify pgrst, 'reload schema';

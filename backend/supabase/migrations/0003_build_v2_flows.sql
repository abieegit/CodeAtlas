-- CodeAtlas — flow results (Build v2 step 4).
-- Additive. Safe to re-run.

create table if not exists public.flow_results (
    repository_id uuid primary key references public.repositories(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    schema_version integer not null default 3,
    flows jsonb not null default '[]'::jsonb,
    stats jsonb not null default '{}'::jsonb,
    computed_at timestamptz not null default now()
);

alter table public.repositories
    add column if not exists summary jsonb;

alter table public.analysis_jobs
    add column if not exists stage_detail text;

alter table public.analysis_jobs
    add column if not exists stage_log jsonb not null default '[]'::jsonb;

alter table public.flow_results enable row level security;

drop policy if exists flow_results_select_own on public.flow_results;
create policy flow_results_select_own on public.flow_results
    for select to authenticated
    using (auth.uid() = user_id);

grant select on public.flow_results to authenticated;

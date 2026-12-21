-- CodeAtlas — saved change-impact results (Build v2.1).
-- Additive. Safe to re-run.

create table if not exists public.impact_results (
    repository_id uuid primary key references public.repositories(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    requirement text not null default '',
    payload jsonb not null default '{}'::jsonb,
    markdown text not null default '',
    updated_at timestamptz not null default now()
);

alter table public.impact_results enable row level security;

drop policy if exists impact_results_select_own on public.impact_results;
create policy impact_results_select_own on public.impact_results
    for select to authenticated
    using (auth.uid() = user_id);

grant select on public.impact_results to authenticated;

create extension if not exists pgcrypto;

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  business_name text not null,
  category text,
  country text,
  website_url text,
  website_status text not null check (website_status in ('has_website', 'not_found_in_search', 'needs_review')),
  email text,
  phone text,
  source_url text,
  notes text,
  email_opt_in boolean not null default false,
  whatsapp_opt_in boolean not null default false,
  consent_source text,
  do_not_contact boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists leads_created_at_idx on public.leads (created_at desc);
create index if not exists leads_business_name_idx on public.leads (business_name);

create table if not exists public.outreach_events (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  channel text not null check (channel in ('email', 'whatsapp')),
  status text not null check (status in ('drafted', 'sent', 'delivered', 'replied', 'failed', 'unsubscribed')),
  provider_message_id text,
  created_at timestamptz not null default now()
);

create index if not exists outreach_events_created_at_idx on public.outreach_events (created_at desc);
create index if not exists outreach_events_channel_idx on public.outreach_events (channel, created_at desc);

alter table public.leads enable row level security;
alter table public.outreach_events enable row level security;

-- Server-side agent tools use the service-role key. Never expose it to browser code.
-- No public policies are created by this migration.
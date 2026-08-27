-- SchoolMap Africa lead submissions.
-- Keep the table private: only the submit-school Edge Function uses the
-- service-role key to insert records and upload the submitted files.
create table if not exists public.school_submissions (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid references auth.users(id) on delete cascade,
  admin_name text not null,
  email text not null,
  phone text not null,
  role text,
  school_name text not null,
  school_type text,
  city text,
  country text,
  founded integer,
  students integer,
  gnaps_member text,
  package_name text not null,
  video_addon boolean not null default false,
  about text,
  school_phone text,
  school_email text,
  address text,
  programmes text,
  admissions text,
  social_links text,
  logo_path text,
  photo_paths jsonb not null default '[]'::jsonb,
  submission_source jsonb not null default '{}'::jsonb,
  status text not null default 'new' check (status in ('new', 'reviewing', 'contacted', 'closed')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'pending', 'paid', 'failed')),
  payment_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists school_submissions_created_at_idx
  on public.school_submissions (created_at desc);
create index if not exists school_submissions_status_idx
  on public.school_submissions (status);
create unique index if not exists school_submissions_auth_user_id_idx
  on public.school_submissions (auth_user_id)
  where auth_user_id is not null;
alter table public.school_submissions enable row level security;

create policy "schools can view their own submission"
  on public.school_submissions
  for select to authenticated
  using (auth.uid() = auth_user_id);

create policy "schools can update their own submission"
  on public.school_submissions
  for update to authenticated
  using (auth.uid() = auth_user_id)
  with check (auth.uid() = auth_user_id);

insert into storage.buckets (id, name, public)
values ('school-submissions', 'school-submissions', false)
on conflict (id) do nothing;

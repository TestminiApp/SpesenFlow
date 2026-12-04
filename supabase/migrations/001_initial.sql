-- Initial personal expense edition. Apply in a dedicated EU Supabase project.
create table public.profiles (
 user_id uuid primary key references auth.users(id),
 full_name text not null default '',
 bank_name text not null default '',
 iban text not null default ''
);
create table public.reports (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id),
 month date not null check (extract(day from month)=1),
 status text not null default 'draft' check(status in ('draft','closed')),
 bank_snapshot jsonb,
 unique(user_id,month)
);
create table public.receipts (
 id uuid primary key default gen_random_uuid(),
 report_id uuid not null references public.reports(id),
 receipt_date date not null,
 merchant text not null,
 amount_cents bigint not null check(amount_cents>0),
 description text not null default '',
 project text not null default '',
 object_path text not null,
 created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
alter table public.reports enable row level security;
alter table public.receipts enable row level security;
create policy profile_own on public.profiles for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
create policy report_read on public.reports for select to authenticated using(user_id=auth.uid());
create policy report_insert on public.reports for insert to authenticated with check(user_id=auth.uid() and status='draft' and bank_snapshot is null);
create policy receipt_read on public.receipts for select to authenticated using(exists(select 1 from public.reports r where r.id=report_id and r.user_id=auth.uid()));
create policy receipt_insert on public.receipts for insert to authenticated with check(exists(select 1 from public.reports r where r.id=report_id and r.user_id=auth.uid() and r.status='draft') and split_part(object_path,'/',1)=auth.uid()::text);
create policy receipt_update on public.receipts for update to authenticated using(exists(select 1 from public.reports r where r.id=report_id and r.user_id=auth.uid() and r.status='draft')) with check(exists(select 1 from public.reports r where r.id=report_id and r.user_id=auth.uid() and r.status='draft') and split_part(object_path,'/',1)=auth.uid()::text);
create policy receipt_delete on public.receipts for delete to authenticated using(exists(select 1 from public.reports r where r.id=report_id and r.user_id=auth.uid() and r.status='draft'));
insert into storage.buckets(id,name,public) values('receipts','receipts',false);
create policy receipt_object_read on storage.objects for select to authenticated using(bucket_id='receipts' and (storage.foldername(name))[1]=auth.uid()::text);
create policy receipt_object_insert on storage.objects for insert to authenticated with check(bucket_id='receipts' and (storage.foldername(name))[1]=auth.uid()::text);
-- No client-side object deletion or overwrite; preserve originals.
-- Closing reports and PDF/email delivery require a separately tested server transaction.

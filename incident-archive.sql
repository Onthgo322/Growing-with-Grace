create table if not exists gwg_daily_private.incident_archive_versions (
 id bigint generated always as identity primary key,
 update_id uuid not null,
 archived_at timestamptz not null default now(),
 event_type text not null check(event_type in ('approval','signature')),
 snapshot jsonb not null
);
alter table gwg_daily_private.incident_archive_versions enable row level security;
revoke all on gwg_daily_private.incident_archive_versions from public, anon, authenticated;
create or replace function gwg_daily_private.archive_incident_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
insert into gwg_daily_private.incident_archive_versions(update_id,event_type,snapshot)
select new.update_id,case when TG_TABLE_NAME='gwg_incident_reviews' then 'approval' else 'signature' end,
jsonb_build_object('report',r.approved_details,'approved_at',r.approved_at,'approved_by',r.approved_by,'child_id',d.child_id,'occurred_at',d.occurred_at,'signatures',coalesce((select jsonb_agg(to_jsonb(s) order by s.signed_at,s.user_id) from public.gwg_incident_signatures s where s.update_id=new.update_id),'[]'::jsonb))
from public.gwg_incident_reviews r join public.gwg_daily_updates d on d.id=r.update_id where r.update_id=new.update_id;
return new;
end $$;
revoke all on function gwg_daily_private.archive_incident_event() from public,anon,authenticated;
create trigger gwg_archive_incident_approval after insert on public.gwg_incident_reviews for each row execute function gwg_daily_private.archive_incident_event();
create trigger gwg_archive_incident_signature after insert on public.gwg_incident_signatures for each row execute function gwg_daily_private.archive_incident_event();

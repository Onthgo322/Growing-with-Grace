create or replace function gwg_daily_private.incident_pdf_escape(v text) returns text language sql immutable set search_path='' as $$select replace(replace(replace(regexp_replace(coalesce(v,''),'[^ -~]','?','g'),chr(92),chr(92)||chr(92)),'(',chr(92)||'('),')',chr(92)||')')$$;
create or replace function gwg_daily_private.render_incident_pdf(s jsonb) returns bytea language plpgsql immutable set search_path='' as $$
declare lines text[]:=array['Growing With Grace - Electronic Incident Record','Supplemental record - not the official SFN 438 layout','Approval: '||coalesce(s->>'approved_at',''),'Incident: '||coalesce(s->>'occurred_at','')]; k text; v text; t text; i int; j int; pagecount int; p int; stream text; objs text[]:=array['<< /Type /Catalog /Pages 2 0 R >>','','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']; kids text:=''; doc text:='%PDF-1.4'||chr(10); offsets int[]:=array[]::int[]; pos int;
begin
for k,v in select key,value from jsonb_each_text(coalesce(s->'report','{}'::jsonb)) order by key loop
t:=k||': '||coalesce(v,''); for i in 0..greatest(0,(length(t)-1)/90) loop lines:=array_append(lines,substring(t from i*90+1 for 90));end loop; end loop;
for v in select coalesce(value->>'signature','')||' / '||coalesce(value->>'signed_at','') from jsonb_array_elements(coalesce(s->'signatures','[]'::jsonb)) loop
t:='Parent signature: '||v;for i in 0..greatest(0,(length(t)-1)/90) loop lines:=array_append(lines,substring(t from i*90+1 for 90));end loop;end loop;
if jsonb_array_length(coalesce(s->'signatures','[]'::jsonb))=0 then lines:=array_append(lines,'Parent signature pending');end if;
pagecount:=ceil(cardinality(lines)/45.0);
for p in 0..pagecount-1 loop
kids:=kids||(4+p*2)::text||' 0 R ';
stream:='BT /F1 9 Tf 42 750 Td 15 TL ';
for j in p*45+1..least((p+1)*45,cardinality(lines)) loop stream:=stream||'('||gwg_daily_private.incident_pdf_escape(lines[j])||') Tj T* ';end loop;
stream:=stream||'ET';
objs:=array_append(objs,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents '||(5+p*2)||' 0 R >>');
objs:=array_append(objs,'<< /Length '||octet_length(stream)||' >>'||chr(10)||'stream'||chr(10)||stream||chr(10)||'endstream');
end loop;
objs[2]:='<< /Type /Pages /Count '||pagecount||' /Kids ['||kids||'] >>';
for i in 1..cardinality(objs) loop offsets:=array_append(offsets,octet_length(doc));doc:=doc||i||' 0 obj'||chr(10)||objs[i]||chr(10)||'endobj'||chr(10);end loop;
pos:=octet_length(doc);doc:=doc||'xref'||chr(10)||'0 '||(cardinality(objs)+1)||chr(10)||'0000000000 65535 f '||chr(10);
foreach i in array offsets loop doc:=doc||lpad(i::text,10,'0')||' 00000 n '||chr(10);end loop;
doc:=doc||'trailer'||chr(10)||'<< /Size '||(cardinality(objs)+1)||' /Root 1 0 R >>'||chr(10)||'startxref'||chr(10)||pos||chr(10)||'%%EOF'||chr(10);
return convert_to(doc,'UTF8');end $$;
create table if not exists gwg_daily_private.incident_pdf_files(archive_id bigint primary key references gwg_daily_private.incident_archive_versions(id), pdf bytea not null, created_at timestamptz not null default now());
alter table gwg_daily_private.incident_pdf_files enable row level security;
revoke all on gwg_daily_private.incident_pdf_files from public,anon,authenticated;
create or replace function gwg_daily_private.file_incident_pdf() returns trigger language plpgsql security definer set search_path='' as $$begin insert into gwg_daily_private.incident_pdf_files(archive_id,pdf) values(new.id,gwg_daily_private.render_incident_pdf(new.snapshot)) on conflict do nothing;return new;end$$;
revoke all on function gwg_daily_private.file_incident_pdf() from public,anon,authenticated;
create trigger gwg_file_incident_pdf after insert on gwg_daily_private.incident_archive_versions for each row execute function gwg_daily_private.file_incident_pdf();
insert into gwg_daily_private.incident_pdf_files(archive_id,pdf) select id,gwg_daily_private.render_incident_pdf(snapshot) from gwg_daily_private.incident_archive_versions on conflict do nothing;
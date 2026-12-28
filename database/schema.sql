-- =====================================================================
-- Les Serviteurs de la Mosquée Afia 1 — base de données (version réelle)
-- Toutes les tables sont fermées (RLS sans politique) : on n'y accède
-- que par les fonctions ci-dessous, qui vérifient la session et le rôle.
-- =====================================================================
create extension if not exists pgcrypto with schema extensions;

-- ---------- Tables ----------
create table if not exists settings (
  id int primary key default 1 check (id = 1),
  goal bigint not null default 30000000,
  base_collected bigint not null default 1329500,
  card_min int not null default 1000,
  cot_min int not null default 1000,
  big_expense bigint not null default 100000,
  need_col int not null default 2,
  need_dep int not null default 2,
  keep_especes bigint not null default 15000,
  keep_mobile bigint not null default 10000,
  launched_at timestamptz not null default now()
);
insert into settings (id) values (1) on conflict do nothing;

create table if not exists people (
  id bigint generated always as identity primary key,
  code text unique not null,
  name text not null,
  phone text unique not null,          -- chiffres seulement
  role text check (role in ('president','tresorier','adjoint','social','sign')),
  joined text not null,                -- 'AAAA-MM'
  photo text,
  old_member boolean not null default false,
  old_card text,
  added_by bigint references people(id),
  added_at timestamptz not null default now(),
  pin_hash text,
  act_hash text,
  act_expires timestamptz,
  failed int not null default 0,
  locked_until timestamptz
);

create table if not exists sessions (
  token uuid primary key default gen_random_uuid(),
  person_id bigint not null references people(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '60 days'
);

create table if not exists entries (
  id bigint generated always as identity primary key,
  rc text unique not null,
  kind text not null check (kind in ('cotisation','adhesion','don','collecte')),
  person_id bigint references people(id),
  name text not null,
  amount bigint not null check (amount > 0),
  method text not null check (method in ('especes','wave','om')),
  fund text not null check (fund in ('Construction','Social')),
  months text[],
  day date not null default current_date,
  paid date,
  place text,
  photo text,
  status text not null check (status in ('attente','validee','rejetee','annulee')),
  recorded_by bigint references people(id),
  conf bigint[] not null default '{}',
  decided_by bigint references people(id),
  decided_at timestamptz,
  reason text,
  created_at timestamptz not null default now()
);

create table if not exists expenses (
  id bigint generated always as identity primary key,
  code text unique not null,
  day date not null default current_date,
  motif text not null,
  amount bigint not null check (amount > 0),
  fund text not null check (fund in ('Construction','Social')),
  cash text not null check (cash in ('especes','mobile','banque')),
  social boolean not null default false,
  benef text,
  by_id bigint not null references people(id),
  ok bigint[] not null default '{}',
  need int not null,
  status text not null default 'attente' check (status in ('attente','payee')),
  proof text,
  proof_photo text,
  paid_day date,
  payer bigint references people(id)
);

create table if not exists deposits (
  id bigint generated always as identity primary key,
  day date not null default current_date,
  src text not null check (src in ('especes','mobile')),
  amount bigint not null check (amount > 0),
  ref text,
  photo text,
  by_id bigint not null references people(id),
  ok bigint[] not null default '{}',
  status text not null default 'attente' check (status in ('attente','validee'))
);

create table if not exists controls (
  id bigint generated always as identity primary key,
  month text not null,
  site jsonb not null,
  reel jsonb not null,
  by_id bigint not null references people(id),
  conf bigint references people(id),
  status text not null default 'attente' check (status in ('attente','confirme')),
  note text,
  created_at timestamptz not null default now()
);

create table if not exists materials (
  id bigint generated always as identity primary key,
  day date not null default current_date,
  obj text not null,
  qty int not null check (qty > 0),
  donor text not null,
  descr text,
  photo text,
  by_id bigint not null references people(id)
);

create table if not exists role_log (
  id bigint generated always as identity primary key,
  person_id bigint not null references people(id),
  old_role text,
  new_role text,
  by_id bigint not null references people(id),
  at timestamptz not null default now()
);

create table if not exists journal (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  who text not null,
  what text not null
);

create sequence if not exists rc_seq;
create sequence if not exists exp_seq;
create sequence if not exists mem_seq;

-- Fermer toutes les tables
do $$ declare t text; begin
  foreach t in array array['settings','people','sessions','entries','expenses','deposits','controls','materials','role_log','journal'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
  end loop;
end $$;

-- Journal : personne ne peut modifier ni effacer
create or replace function _no_change() returns trigger language plpgsql as $$
begin raise exception 'Le journal ne peut pas être modifié'; end $$;
drop trigger if exists journal_lock on journal;
create trigger journal_lock before update or delete on journal for each row execute function _no_change();

-- ---------- Outils internes ----------
-- Téléphone : chiffres seulement, sans 00 ni indicatif +221 (77 123 45 67 = +221 77 123 45 67)
create or replace function _digits(p text) returns text language sql immutable as $$
  select regexp_replace(regexp_replace(regexp_replace(coalesce(p,''), '\D', '', 'g'), '^00', ''), '^221(\d{9})$', '\1') $$;

create or replace function _me(tok uuid) returns people
language plpgsql security definer set search_path = public, extensions as $$
declare p people;
begin
  select pe.* into p from sessions s join people pe on pe.id = s.person_id
   where s.token = tok and s.expires_at > now();
  if p.id is null then raise exception 'SESSION'; end if;
  return p;
end $$;

create or replace function _need(p people, variadic roles text[]) returns void language plpgsql as $$
begin
  if p.role is null or not (p.role = any(roles)) then raise exception 'Action non autorisée pour votre rôle.'; end if;
end $$;

create or replace function _log(who text, what text) returns void
language sql security definer set search_path = public as $$ insert into journal(who, what) values (who, what) $$;

create or replace function _rc() returns text language sql security definer set search_path = public as $$
  select 'AF1-' || to_char(current_date,'YYYY') || '-' || lpad(nextval('rc_seq')::text, 4, '0') $$;

create or replace function _fcfa(n bigint) returns text language sql immutable as $$
  select regexp_replace(n::text, '(\d)(?=(\d{3})+$)', '\1 ', 'g') || ' F' $$;

create or replace function _actcode() returns text language sql volatile as $$
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ', (get_byte(b, i) % 23) + 1, 1), '' order by i) || '-' ||
         lpad(((get_byte(b,3) * 256 + get_byte(b,4)) % 1000)::text, 3, '0')
  from (select extensions.gen_random_bytes(5) b) x, generate_series(0,2) i group by x.b $$;

-- Soldes officiels (tout ce qui est validé)
create or replace function _cash() returns jsonb
language sql security definer set search_path = public as $$
  with e as (select case when method='especes' then 'especes' else 'mobile' end k, sum(amount) a from entries where status='validee' group by 1),
       x as (select cash k, sum(amount) a from expenses where status='payee' group by 1),
       d as (select src k, sum(amount) a from deposits where status='validee' group by 1)
  select jsonb_build_object(
    'especes', coalesce((select a from e where k='especes'),0) - coalesce((select a from x where k='especes'),0) - coalesce((select a from d where k='especes'),0),
    'mobile',  coalesce((select a from e where k='mobile'),0)  - coalesce((select a from x where k='mobile'),0)  - coalesce((select a from d where k='mobile'),0),
    'banque',  coalesce((select sum(a) from d),0) - coalesce((select a from x where k='banque'),0))
$$;

create or replace function _funds() returns jsonb
language sql security definer set search_path = public as $$
  select jsonb_build_object(
   'Construction', coalesce((select sum(amount) from entries where status='validee' and fund='Construction'),0) - coalesce((select sum(amount) from expenses where status='payee' and fund='Construction'),0),
   'Social',       coalesce((select sum(amount) from entries where status='validee' and fund='Social'),0)       - coalesce((select sum(amount) from expenses where status='payee' and fund='Social'),0))
$$;

-- Mois déjà payés ou en attente pour un membre
create or replace function _taken(pid bigint) returns text[]
language sql security definer set search_path = public as $$
  select coalesce(array_agg(distinct m), '{}') from entries, unnest(months) m
   where person_id = pid and kind = 'cotisation' and status in ('attente','validee') $$;

-- ---------- Démarrage : compte du président (une seule fois) ----------
create or replace function setup_status() returns jsonb
language sql security definer set search_path = public as $$
  select jsonb_build_object('ready', exists(select 1 from people)) $$;

create or replace function setup_president(p_name text, p_phone text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare code text := _actcode(); pid bigint;
begin
  perform pg_advisory_xact_lock(42);
  if exists(select 1 from people) then raise exception 'L''application est déjà configurée.'; end if;
  if length(trim(p_name)) < 3 or length(_digits(p_phone)) < 7 then raise exception 'Nom ou téléphone invalide.'; end if;
  insert into people(code, name, phone, role, joined, act_hash, act_expires)
  values ('R' || lpad(nextval('mem_seq')::text,3,'0'), trim(p_name), _digits(p_phone), 'president', to_char(current_date,'YYYY-MM'),
          crypt(code, gen_salt('bf')), now() + interval '30 days') returning id into pid;
  perform _log(trim(p_name), 'Compte du président créé au lancement de l''application.');
  return jsonb_build_object('code', code);
end $$;

-- ---------- Connexion ----------
create or replace function _profile(p people) returns jsonb language sql stable as $$
  select jsonb_build_object('id', p.id, 'code', p.code, 'name', p.name, 'role', p.role, 'joined', p.joined,
    'photo', p.photo, 'old_member', p.old_member, 'old_card', p.old_card, 'phone', p.phone) $$;

create or replace function activate(p_phone text, p_code text, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare p people; tok uuid;
begin
  select * into p from people where phone = _digits(p_phone);
  if p.id is null then raise exception 'Numéro ou code d''activation incorrect.'; end if;
  if p.locked_until is not null and p.locked_until > now() then raise exception 'Trop d''essais. Réessayez dans quelques minutes.'; end if;
  if p.act_hash is null or p.act_expires < now() or crypt(upper(trim(p_code)), p.act_hash) <> p.act_hash then
    update people set failed = failed + 1, locked_until = case when failed + 1 >= 5 then now() + interval '10 minutes' end where id = p.id;
    return jsonb_build_object('error', 'Numéro ou code d''activation incorrect.');
  end if;
  if p_pin !~ (case when p.role is null then '^\d{4}$' else '^\d{6}$' end) then
    raise exception '%', case when p.role is null then 'Choisissez un code de 4 chiffres.' else 'Responsable : choisissez un code de 6 chiffres.' end;
  end if;
  update people set pin_hash = crypt(p_pin, gen_salt('bf')), act_hash = null, act_expires = null, failed = 0, locked_until = null where id = p.id;
  insert into sessions(person_id) values (p.id) returning token into tok;
  perform _log(p.name, 'A activé son compte.');
  select * into p from people where id = p.id;
  return jsonb_build_object('token', tok, 'me', _profile(p));
end $$;

create or replace function login(p_phone text, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare p people; tok uuid;
begin
  select * into p from people where phone = _digits(p_phone);
  if p.id is null or p.pin_hash is null then raise exception 'Numéro ou code incorrect. Première connexion ? Utilisez votre code d''activation.'; end if;
  if p.locked_until is not null and p.locked_until > now() then raise exception 'Trop d''essais. Réessayez dans quelques minutes.'; end if;
  if crypt(p_pin, p.pin_hash) <> p.pin_hash then
    update people set failed = failed + 1, locked_until = case when failed + 1 >= 5 then now() + interval '10 minutes' end where id = p.id;
    return jsonb_build_object('error', 'Numéro ou code incorrect.');
  end if;
  update people set failed = 0, locked_until = null where id = p.id;
  delete from sessions where expires_at < now();
  insert into sessions(person_id) values (p.id) returning token into tok;
  return jsonb_build_object('token', tok, 'me', _profile(p));
end $$;

create or replace function logout(tok uuid) returns void
language sql security definer set search_path = public as $$ delete from sessions where token = tok $$;

create or replace function me(tok uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin return _profile(_me(tok)); end $$;

create or replace function set_photo(tok uuid, p_photo text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok);
begin
  if length(p_photo) > 200000 then raise exception 'Photo trop lourde.'; end if;
  update people set photo = p_photo where id = p.id;
end $$;

-- ---------- Données publiques ----------
create or replace function public_data(p_year int) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare s settings; y text := p_year::text; r jsonb;
begin
  select * into s from settings where id = 1;
  select jsonb_build_object(
    'goal', s.goal,
    'collected', s.base_collected + coalesce((select sum(amount) from entries where status='validee'),0),
    'tin', coalesce((select sum(amount) from entries where status='validee' and to_char(day,'YYYY')=y),0),
    'tout', coalesce((select sum(amount) from expenses where status='payee' and to_char(paid_day,'YYYY')=y),0),
    'funds', _funds(), 'cash', _cash(),
    'months', (select jsonb_agg(jsonb_build_object('m', m,
         'cot', coalesce((select sum(amount) from entries where status='validee' and kind in ('cotisation','adhesion') and to_char(day,'YYYY-MM')=m),0),
         'don', coalesce((select sum(amount) from entries where status='validee' and kind='don' and to_char(day,'YYYY-MM')=m),0),
         'col', coalesce((select sum(amount) from entries where status='validee' and kind='collecte' and to_char(day,'YYYY-MM')=m),0),
         'out', coalesce((select sum(amount) from expenses where status='payee' and to_char(paid_day,'YYYY-MM')=m),0)) order by m)
       from (select y || '-' || lpad(g::text,2,'0') m from generate_series(1,12) g) mm),
    'expenses', coalesce((select jsonb_agg(jsonb_build_object('code',x.code,'day',x.day,'motif',x.motif,'amount',x.amount,'fund',x.fund,'cash',x.cash,
         'by',(select name from people where id=x.by_id),'ok',(select coalesce(jsonb_agg(name),'[]') from people where id = any(x.ok)),
         'need',x.need,'status',x.status,'proof',x.proof,'paid_day',x.paid_day) order by x.id desc) from (select * from expenses order by id desc limit 40) x),'[]'),
    'controls', coalesce((select jsonb_agg(jsonb_build_object('month',c.month,'site',c.site,'reel',c.reel,'status',c.status,'note',c.note,
         'by',(select name from people where id=c.by_id),'conf',(select name from people where id=c.conf)) order by c.month desc) from controls c where c.status='confirme'),'[]'),
    'feed', coalesce((select jsonb_agg(f order by f->>'d' desc) from (
         (select jsonb_build_object('d',day,'t',case kind when 'don' then 'Don' else 'Collecte' end || ' · ' || name,'s',fund,'a',amount,'in',true) f
            from entries where status='validee' and kind in ('don','collecte') order by day desc, id desc limit 6)
         union all
         (select jsonb_build_object('d',paid_day,'t','Dépense · ' || motif,'s',fund || coalesce(' · ' || proof,''),'a',amount,'in',false)
            from expenses where status='payee' order by paid_day desc, id desc limit 6)) z),'[]')
  ) into r;
  return r;
end $$;

create or replace function month_detail(p_month text, p_type text) returns jsonb
language sql security definer set search_path = public as $$
  select case when p_type = 'out' then
    coalesce((select jsonb_agg(jsonb_build_object('a',motif,'b',to_char(paid_day,'DD/MM/YYYY') || ' · fonds ' || fund || coalesce(' · preuve : ' || proof,''),'v',amount) order by amount desc)
      from expenses where status='payee' and to_char(paid_day,'YYYY-MM') = p_month),'[]')
  else
    coalesce((select jsonb_agg(jsonb_build_object('a',name,'b',to_char(day,'DD/MM/YYYY') || ' · ' ||
         case kind when 'adhesion' then 'carte de membre' when 'cotisation' then array_to_string(months, ', ') when 'collecte' then coalesce(place,'collecte') else method end
         || ' · fonds ' || fund,'v',amount) order by amount desc)
      from entries where status='validee' and to_char(day,'YYYY-MM') = p_month
       and kind = any(case p_type when 'cot' then array['cotisation','adhesion'] when 'don' then array['don'] else array['collecte'] end)),'[]')
  end $$;

create or replace function check_receipt(p_rc text) returns jsonb
language sql security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('rc',rc,'day',day,'kind',kind,'fund',fund,'amount',amount,'status',status,'reason',reason)
    from entries where rc = upper(trim(p_rc))), 'null'::jsonb) $$;

-- ---------- Membre connecté ----------
create or replace function my_data(tok uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok);
begin
  return jsonb_build_object('me', _profile(p),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'rc',e.rc,'kind',e.kind,'amount',e.amount,'method',e.method,'months',e.months,
        'day',e.day,'paid',e.paid,'status',e.status,'reason',e.reason,'by',(select name from people where id=e.recorded_by),
        'decided_by',(select name from people where id=e.decided_by),'decided_at',e.decided_at) order by e.id desc)
       from entries e where e.person_id = p.id),'[]'));
end $$;

create or replace function members(tok uuid, p_year int) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok); full_view boolean := p.role is not null;
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'code',m.code,'name',m.name,'role',m.role,'joined',m.joined,
      'old_member',m.old_member,'old_card',case when full_view then m.old_card end,'photo',case when full_view or m.id=p.id then m.photo end,
      'phone',case when full_view then m.phone end,'activated',case when full_view then m.pin_hash is not null end,
      'added_by',case when full_view then (select name from people where id=m.added_by) end,'added_at',m.added_at,
      'total',coalesce((select sum(amount) from entries where person_id=m.id and kind='cotisation' and status='validee' and to_char(day,'YYYY')=p_year::text),0),
      'paid',case when full_view or m.id=p.id then (select coalesce(jsonb_agg(distinct x),'[]') from entries, unnest(months) x where person_id=m.id and kind='cotisation' and status='validee') end,
      'pending',case when full_view or m.id=p.id then (select coalesce(jsonb_agg(distinct x),'[]') from entries, unnest(months) x where person_id=m.id and kind='cotisation' and status='attente') end
    ) order by m.name) from people m), '[]');
end $$;

create or replace function declare_cotisation(tok uuid, p_months text[], p_per int, p_method text, p_paid date) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok); s settings; rc text := _rc();
begin
  select * into s from settings where id = 1;
  if coalesce(array_length(p_months,1),0) = 0 then raise exception 'Choisissez au moins un mois.'; end if;
  if exists(select 1 from unnest(p_months) mm where mm !~ '^\d{4}-(0[1-9]|1[0-2])$') then raise exception 'Mois invalide.'; end if;
  if p_per < s.cot_min then raise exception 'La cotisation est de % par mois au minimum.', _fcfa(s.cot_min); end if;
  if p_paid is null or p_paid > current_date then raise exception 'Date de paiement invalide.'; end if;
  if p_months && _taken(p.id) then raise exception 'Un des mois choisis est déjà payé ou en attente.'; end if;
  insert into entries(rc, kind, person_id, name, amount, method, fund, months, paid, status)
  values (rc, 'cotisation', p.id, p.name, p_per * array_length(p_months,1), p_method, 'Construction', p_months, p_paid, 'attente');
  perform _log(p.name, 'A déclaré une cotisation de ' || _fcfa(p_per * array_length(p_months,1)) || ' (' || array_to_string(p_months, ', ') || ').');
  return jsonb_build_object('rc', rc);
end $$;

-- ---------- Trésorier et adjoints : cotisations ----------
create or replace function pending_decl(tok uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok);
begin
  perform _need(p, 'tresorier', 'adjoint');
  return jsonb_build_object(
    'pending', coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'rc',e.rc,'name',e.name,'code',m.code,'amount',e.amount,'method',e.method,'months',e.months,'paid',e.paid,
        'by',(select name from people where id=e.recorded_by),'mine',e.person_id=p.id,'recorded_by_me',e.recorded_by=p.id) order by e.id)
       from entries e join people m on m.id=e.person_id where e.kind='cotisation' and e.status='attente'),'[]'),
    'done', coalesce((select jsonb_agg(z order by z->>'at' desc) from (select jsonb_build_object('name',e.name,'amount',e.amount,'months',e.months,'status',e.status,'reason',e.reason,
        'by',(select name from people where id=e.decided_by),'at',e.decided_at) z from entries e where e.kind='cotisation' and e.decided_by is not null order by e.decided_at desc limit 10) q),'[]'));
end $$;

create or replace function decide_cotisation(tok uuid, p_id bigint, p_ok boolean, p_reason text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok); e entries;
begin
  perform _need(p, 'tresorier', 'adjoint');
  select * into e from entries where id = p_id for update;
  if e.id is null or e.kind <> 'cotisation' or e.status <> 'attente' then raise exception 'Cette déclaration n''est plus en attente.'; end if;
  if e.person_id = p.id or e.recorded_by = p.id then raise exception 'Vous ne pouvez pas valider votre propre cotisation ni celle que vous avez enregistrée.'; end if;
  if not p_ok and length(trim(coalesce(p_reason,''))) < 3 then raise exception 'Écrivez le motif du rejet.'; end if;
  update entries set status = case when p_ok then 'validee' else 'rejetee' end, decided_by = p.id, decided_at = now(),
         reason = case when p_ok then null else trim(p_reason) end where id = p_id;
  perform _log(p.name, case when p_ok then 'A validé' else 'A rejeté' end || ' la cotisation de ' || e.name || ', ' || _fcfa(e.amount) ||
     case when p_ok then '.' else '. Motif : ' || trim(p_reason) || '.' end);
end $$;

create or replace function cotiser_pour(tok uuid, p_person bigint, p_months text[], p_per int, p_method text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok); m people; s settings; rc text := _rc(); own boolean;
begin
  perform _need(p, 'tresorier', 'adjoint');
  select * into s from settings where id = 1;
  select * into m from people where id = p_person;
  if m.id is null then raise exception 'Membre introuvable.'; end if;
  if coalesce(array_length(p_months,1),0) = 0 then raise exception 'Cochez au moins un mois.'; end if;
  if exists(select 1 from unnest(p_months) mm where mm !~ '^\d{4}-(0[1-9]|1[0-2])$') then raise exception 'Mois invalide.'; end if;
  if p_per < s.cot_min then raise exception 'La cotisation est de % par mois au minimum.', _fcfa(s.cot_min); end if;
  if p_months && _taken(m.id) then raise exception 'Un des mois choisis est déjà payé ou en attente.'; end if;
  own := m.id = p.id;
  insert into entries(rc, kind, person_id, name, amount, method, fund, months, paid, status, recorded_by)
  values (rc, 'cotisation', m.id, m.name, p_per * array_length(p_months,1), p_method, 'Construction', p_months, current_date,
          case when own then 'attente' else 'validee' end, p.id);
  perform _log(p.name, case when own then 'A enregistré sa propre cotisation de ' || _fcfa(p_per * array_length(p_months,1)) || ', envoyée à un adjoint pour validation.'
     else 'A cotisé pour ' || m.name || ' : ' || _fcfa(p_per * array_length(p_months,1)) || ' (' || array_to_string(p_months, ', ') || ').' end);
  return jsonb_build_object('rc', rc, 'pending', own);
end $$;

-- ---------- Membres : ajout et codes d'activation ----------
create or replace function add_member(tok uuid, p_name text, p_phone text, p_joined text, p_old boolean, p_old_card text, p_amount int, p_method text, p_photo text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok); s settings; code text := _actcode(); mid bigint; mcode text; rc text;
begin
  perform _need(p, 'president', 'tresorier', 'adjoint');
  select * into s from settings where id = 1;
  if length(trim(p_name)) < 3 then raise exception 'Écrivez le nom complet du membre.'; end if;
  if length(_digits(p_phone)) < 7 then raise exception 'Écrivez un numéro de téléphone valide.'; end if;
  if exists(select 1 from people where phone = _digits(p_phone)) then raise exception 'Ce numéro est déjà celui d''un membre.'; end if;
  if p_joined !~ '^\d{4}-\d{2}$' then raise exception 'Mois d''arrivée invalide.'; end if;
  if not p_old and coalesce(p_amount,0) < s.card_min then raise exception 'La carte de membre coûte % au minimum.', _fcfa(s.card_min); end if;
  mcode := 'M' || lpad(nextval('mem_seq')::text, 3, '0');
  insert into people(code, name, phone, joined, old_member, old_card, added_by, photo, act_hash, act_expires)
  values (mcode, trim(p_name), _digits(p_phone), p_joined, p_old, nullif(trim(coalesce(p_old_card,'')),''), p.id, p_photo,
          crypt(code, gen_salt('bf')), now() + interval '30 days') returning id into mid;
  if not p_old then
    rc := _rc();
    insert into entries(rc, kind, person_id, name, amount, method, fund, status, recorded_by)
    values (rc, 'adhesion', mid, trim(p_name), p_amount, p_method, 'Construction', 'validee', p.id);
  end if;
  perform _log(p.name, case when p_old then 'A ajouté un ancien membre : ' || trim(p_name) || ', ' || mcode || ', carte déjà payée. Aucun montant compté.'
     else 'A inscrit un nouveau membre : ' || trim(p_name) || ', ' || mcode || '. Carte de membre : ' || _fcfa(p_amount) || '.' end);
  return jsonb_build_object('id', mid, 'code', mcode, 'activation', code, 'rc', rc);
end $$;

create or replace function new_activation(tok uuid, p_person bigint) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok); m people; v_act text := _actcode();
begin
  perform _need(p, 'president', 'tresorier', 'adjoint');
  select * into m from people where id = p_person;
  if m.id is null then raise exception 'Membre introuvable.'; end if;
  if m.role is not null and p.role <> 'president' then raise exception 'Seul le président peut réinitialiser le code d''un responsable.'; end if;
  update people set act_hash = crypt(v_act, gen_salt('bf')), act_expires = now() + interval '30 days', pin_hash = null, failed = 0, locked_until = null where id = m.id;
  delete from sessions where person_id = m.id;
  perform _log(p.name, 'A créé un nouveau code d''activation pour ' || m.name || '.');
  return jsonb_build_object('activation', v_act, 'phone', m.phone, 'name', m.name);
end $$;

-- ---------- Dons reçus en main propre ----------
create or replace function record_don(tok uuid, p_name text, p_amount int, p_method text, p_fund text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok); rc text := _rc();
begin
  perform _need(p, 'tresorier', 'adjoint');
  if coalesce(p_amount,0) <= 0 then raise exception 'Indiquez le montant du don.'; end if;
  insert into entries(rc, kind, name, amount, method, fund, status, recorded_by)
  values (rc, 'don', coalesce(nullif(trim(p_name),''),'Donateur anonyme'), p_amount, p_method, p_fund, 'validee', p.id);
  perform _log(p.name, 'A enregistré un don de ' || _fcfa(p_amount) || ' (fonds ' || p_fund || ').');
  return jsonb_build_object('rc', rc);
end $$;

-- ---------- Collectes : 1 saisie + 2 validations ----------
create or replace function add_collecte(tok uuid, p_day date, p_amount int, p_place text, p_photo text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok);
begin
  perform _need(p, 'president','tresorier','adjoint','social','sign');
  if coalesce(p_amount,0) <= 0 then raise exception 'Indiquez le montant compté.'; end if;
  if p_day > current_date then raise exception 'La date ne peut pas être dans le futur.'; end if;
  insert into entries(rc, kind, name, amount, method, fund, day, place, photo, status, recorded_by)
  values (_rc(), 'collecte', coalesce(nullif(trim(p_place),''),'Collecte à la mosquée'), p_amount, 'especes', 'Construction', coalesce(p_day,current_date), nullif(trim(p_place),''), p_photo, 'attente', p.id);
  perform _log(p.name, 'A saisi une collecte de ' || _fcfa(p_amount) || ', en attente de 2 validations.');
end $$;

create or replace function confirm_collecte(tok uuid, p_id bigint) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok); e entries; s settings;
begin
  perform _need(p, 'president','tresorier','adjoint','social','sign');
  select * into s from settings where id = 1;
  select * into e from entries where id = p_id for update;
  if e.id is null or e.kind <> 'collecte' or e.status <> 'attente' then raise exception 'Cette collecte n''est plus en attente.'; end if;
  if e.recorded_by = p.id or p.id = any(e.conf) then raise exception 'Vous avez déjà saisi ou validé cette collecte.'; end if;
  update entries set conf = conf || p.id, status = case when coalesce(array_length(conf,1),0) + 1 >= s.need_col then 'validee' else 'attente' end where id = p_id;
  perform _log(p.name, 'A validé la collecte du ' || to_char(e.day,'DD/MM/YYYY') || ', ' || _fcfa(e.amount) || '.');
end $$;

-- ---------- Dépenses ----------
create or replace function add_expense(tok uuid, p_motif text, p_amount int, p_fund text, p_cash text, p_social boolean, p_benef text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok); s settings; code text := 'D-' || lpad(nextval('exp_seq')::text,3,'0'); nsoc int;
begin
  perform _need(p, 'president','tresorier','adjoint','social','sign');
  select * into s from settings where id = 1;
  if coalesce(p_amount,0) <= 0 then raise exception 'Indiquez le montant.'; end if;
  if p_social and p.role <> 'social' then raise exception 'Seul le service social crée une demande d''aide sociale.'; end if;
  if p_social and length(trim(coalesce(p_benef,''))) < 2 then raise exception 'Indiquez le nom de la personne aidée.'; end if;
  if not p_social and length(trim(coalesce(p_motif,''))) < 3 then raise exception 'Écrivez le motif de la dépense.'; end if;
  if p_amount >= s.big_expense and p.role = 'sign' then raise exception 'À partir de %, les 3 signataires doivent approuver : la demande doit venir d''un autre responsable.', _fcfa(s.big_expense); end if;
  select count(*) + 1 into nsoc from expenses where social;
  insert into expenses(code, motif, amount, fund, cash, social, benef, by_id, need)
  values (code, case when p_social then 'Aide sociale, dossier S-' || lpad(nsoc::text,3,'0') else trim(p_motif) end, p_amount,
          case when p_social then 'Social' else p_fund end, p_cash, p_social, case when p_social then trim(p_benef) end, p.id,
          case when p_amount >= s.big_expense then 3 else 2 end);
  perform _log(p.name, 'A créé la demande de dépense ' || code || ', ' || _fcfa(p_amount) || '.');
end $$;

create or replace function approve_expense(tok uuid, p_id bigint) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok); x expenses;
begin
  perform _need(p, 'sign');
  select * into x from expenses where id = p_id for update;
  if x.id is null or x.status <> 'attente' then raise exception 'Cette dépense n''est plus en attente.'; end if;
  if x.by_id = p.id then raise exception 'Vous ne pouvez pas approuver votre propre demande.'; end if;
  if p.id = any(x.ok) then raise exception 'Vous avez déjà approuvé cette dépense.'; end if;
  if coalesce(array_length(x.ok,1),0) >= x.need then raise exception 'Cette dépense a déjà toutes ses approbations.'; end if;
  update expenses set ok = ok || p.id where id = p_id;
  perform _log(p.name, 'A approuvé la dépense ' || x.code || '.');
end $$;

create or replace function pay_expense(tok uuid, p_id bigint, p_proof text, p_photo text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok); x expenses; c jsonb := _cash(); f jsonb := _funds();
begin
  perform _need(p, 'tresorier', 'adjoint');
  select * into x from expenses where id = p_id for update;
  if x.id is null or x.status <> 'attente' then raise exception 'Cette dépense n''est plus à payer.'; end if;
  if coalesce(array_length(x.ok,1),0) < x.need then raise exception 'Cette dépense n''a pas encore toutes ses approbations.'; end if;
  if length(trim(coalesce(p_proof,''))) < 2 then raise exception 'Indiquez le numéro de la facture ou du reçu.'; end if;
  if p_photo is null then raise exception 'La photo de la facture est obligatoire pour payer.'; end if;
  if x.amount > (c->>x.cash)::bigint then raise exception 'Solde insuffisant dans cette caisse.'; end if;
  if x.amount > (f->>x.fund)::bigint then raise exception 'Le fonds % n''a pas assez d''argent.', x.fund; end if;
  update expenses set status='payee', proof=trim(p_proof), proof_photo=p_photo, paid_day=current_date, payer=p.id where id = p_id;
  perform _log(p.name, 'A payé la dépense ' || x.code || ' avec sa preuve.');
end $$;

-- ---------- Dépôts à la banque : 1 saisie + 2 validations ----------
create or replace function add_deposit(tok uuid, p_src text, p_amount int, p_ref text, p_day date, p_photo text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok); c jsonb := _cash(); pend bigint;
begin
  perform _need(p, 'tresorier', 'adjoint');
  select coalesce(sum(amount),0) into pend from deposits where status='attente' and src = p_src;
  if coalesce(p_amount,0) <= 0 then raise exception 'Indiquez le montant déposé.'; end if;
  if p_day > current_date then raise exception 'La date ne peut pas être dans le futur.'; end if;
  if p_amount > (c->>p_src)::bigint - pend then raise exception 'Il n''y a pas assez d''argent dans cette caisse (dépôts en attente déduits).'; end if;
  insert into deposits(src, amount, ref, day, photo, by_id) values (p_src, p_amount, nullif(trim(p_ref),''), coalesce(p_day,current_date), p_photo, p.id);
  perform _log(p.name, 'A enregistré un dépôt de ' || _fcfa(p_amount) || ' vers la banque, en attente de 2 validations.');
end $$;

create or replace function validate_deposit(tok uuid, p_id bigint) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok); d deposits; s settings;
begin
  perform _need(p, 'president', 'sign');
  select * into s from settings where id = 1;
  select * into d from deposits where id = p_id for update;
  if d.id is null or d.status <> 'attente' then raise exception 'Ce dépôt n''est plus en attente.'; end if;
  if d.by_id = p.id or p.id = any(d.ok) then raise exception 'Vous avez déjà enregistré ou validé ce dépôt.'; end if;
  update deposits set ok = ok || p.id, status = case when coalesce(array_length(ok,1),0) + 1 >= s.need_dep then 'validee' else 'attente' end where id = p_id;
  perform _log(p.name, 'A validé le dépôt de ' || _fcfa(d.amount) || ' vers la banque.');
end $$;

-- ---------- Contrôle du mois ----------
create or replace function add_control(tok uuid, p_esp bigint, p_mob bigint, p_bank bigint) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok); m text := to_char(current_date,'YYYY-MM');
begin
  perform _need(p, 'tresorier', 'adjoint');
  if exists(select 1 from controls where month = m and status = 'confirme') then raise exception 'Le contrôle de ce mois est déjà confirmé.'; end if;
  delete from controls where month = m and status = 'attente';
  insert into controls(month, site, reel, by_id) values (m, _cash(), jsonb_build_object('especes',p_esp,'mobile',p_mob,'banque',p_bank), p.id);
  perform _log(p.name, 'A envoyé le contrôle de ' || m || ' au signataire.');
end $$;

create or replace function confirm_control(tok uuid, p_id bigint, p_note text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok); c controls;
begin
  perform _need(p, 'sign');
  select * into c from controls where id = p_id for update;
  if c.id is null or c.status <> 'attente' then raise exception 'Ce contrôle n''est plus en attente.'; end if;
  if c.by_id = p.id then raise exception 'Vous ne pouvez pas confirmer votre propre contrôle.'; end if;
  update controls set conf = p.id, status = 'confirme', note = nullif(trim(coalesce(p_note,'')),'') where id = p_id;
  perform _log(p.name, 'A confirmé le contrôle de ' || c.month || '.');
end $$;

-- ---------- Dons matériels ----------
create or replace function add_material(tok uuid, p_obj text, p_qty int, p_donor text, p_descr text, p_photo text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok);
begin
  perform _need(p, 'president', 'tresorier', 'adjoint');
  if length(trim(coalesce(p_obj,''))) < 2 or coalesce(p_qty,0) <= 0 or length(trim(coalesce(p_donor,''))) < 2 then raise exception 'Remplissez l''objet, la quantité et le donateur.'; end if;
  insert into materials(obj, qty, donor, descr, photo, by_id) values (trim(p_obj), p_qty, trim(p_donor), nullif(trim(coalesce(p_descr,'')),''), p_photo, p.id);
  perform _log(p.name, 'A enregistré un don matériel : ' || p_qty || ' × ' || trim(p_obj) || '.');
end $$;

-- ---------- Rôles (président uniquement) ----------
create or replace function set_role(tok uuid, p_person bigint, p_role text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok); m people; o people;
begin
  perform _need(p, 'president');
  select * into m from people where id = p_person;
  if m.id is null or m.id = p.id or m.role = 'president' then raise exception 'Changement impossible.'; end if;
  if p_role is not null and p_role not in ('tresorier','adjoint','social','sign') then raise exception 'Rôle inconnu.'; end if;
  if m.role is not distinct from p_role then return; end if;
  if p_role = 'tresorier' then
    for o in select * from people where role = 'tresorier' and id <> m.id loop
      update people set role = null where id = o.id;
      insert into role_log(person_id, old_role, new_role, by_id) values (o.id, 'tresorier', null, p.id);
      perform _log(p.name, 'A retiré le rôle de trésorier à ' || o.name || '.');
    end loop;
  end if;
  insert into role_log(person_id, old_role, new_role, by_id) values (m.id, m.role, p_role, p.id);
  update people set role = p_role where id = m.id;
  delete from sessions where person_id = m.id;  -- reconnexion avec ses nouveaux droits
  perform _log(p.name, 'A changé le rôle de ' || m.name || ' : ' || coalesce(m.role,'simple membre') || ' → ' || coalesce(p_role,'simple membre') || '.');
end $$;

create or replace function void_entry(tok uuid, p_rc text, p_reason text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok); e entries;
begin
  perform _need(p, 'president');
  select * into e from entries where rc = upper(trim(p_rc)) for update;
  if e.id is null then raise exception 'Aucun reçu ne porte ce numéro.'; end if;
  if e.status = 'annulee' then raise exception 'Cette écriture est déjà annulée.'; end if;
  if length(trim(coalesce(p_reason,''))) < 3 then raise exception 'Le motif est obligatoire.'; end if;
  update entries set status = 'annulee', reason = trim(p_reason) where id = e.id;
  perform _log(p.name, 'A annulé le reçu ' || e.rc || ' (' || _fcfa(e.amount) || '). Motif : ' || trim(p_reason) || '.');
end $$;

-- ---------- Écrans des responsables ----------
create or replace function staff_data(tok uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare p people := _me(tok); see_benef boolean := p.role in ('social','sign','president');
begin
  perform _need(p, 'president','tresorier','adjoint','social','sign');
  return jsonb_build_object(
    'cash', _cash(), 'funds', _funds(), 'settings', (select to_jsonb(s) - 'id' from settings s where id = 1),
    'collectes', coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'rc',e.rc,'day',e.day,'amount',e.amount,'place',e.place,'photo',e.photo,'status',e.status,
        'by',(select name from people where id=e.recorded_by),'by_me',e.recorded_by=p.id,'conf',(select coalesce(jsonb_agg(name),'[]') from people where id = any(e.conf)),'conf_me',p.id = any(e.conf)) order by e.day desc, e.id desc)
       from (select * from entries where kind='collecte' and status in ('attente','validee') order by day desc, id desc limit 30) e),'[]'),
    'expenses', coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'day',x.day,'motif',x.motif,'amount',x.amount,'fund',x.fund,'cash',x.cash,'social',x.social,
        'benef',case when see_benef then x.benef end,'by',(select name from people where id=x.by_id),'by_me',x.by_id=p.id,'ok_ids',x.ok,
        'ok',(select coalesce(jsonb_agg(name),'[]') from people where id = any(x.ok)),'ok_me',p.id = any(x.ok),'need',x.need,'status',x.status,'proof',x.proof,'proof_photo',x.proof_photo,
        'paid_day',x.paid_day,'payer',(select name from people where id=x.payer)) order by x.id desc) from (select * from expenses order by id desc limit 30) x),'[]'),
    'deposits', coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'day',d.day,'src',d.src,'amount',d.amount,'ref',d.ref,'photo',d.photo,'status',d.status,
        'by',(select name from people where id=d.by_id),'by_me',d.by_id=p.id,'ok',(select coalesce(jsonb_agg(name),'[]') from people where id = any(d.ok)),'ok_me',p.id = any(d.ok)) order by d.id desc)
       from (select * from deposits order by id desc limit 20) d),'[]'),
    'controls', coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'month',c.month,'site',c.site,'reel',c.reel,'status',c.status,'note',c.note,
        'by',(select name from people where id=c.by_id),'by_me',c.by_id=p.id,'conf',(select name from people where id=c.conf)) order by c.month desc) from controls c),'[]'),
    'materials', coalesce((select jsonb_agg(jsonb_build_object('day',m.day,'obj',m.obj,'qty',m.qty,'donor',m.donor,'descr',m.descr,'photo',m.photo) order by m.id desc) from materials m),'[]'),
    'roles', coalesce((select jsonb_agg(jsonb_build_object('name',(select name from people where id=r.person_id),'old',r.old_role,'new',r.new_role,'by',(select name from people where id=r.by_id),'at',r.at) order by r.id desc) from role_log r),'[]'),
    'journal', coalesce((select jsonb_agg(jsonb_build_object('at',j.at,'who',j.who,'what',j.what) order by j.id desc) from (select * from journal order by id desc limit 60) j),'[]'),
    'pending_decl', (select count(*) from entries where kind='cotisation' and status='attente')
  );
end $$;

-- ---------- Droits d'appel des fonctions ----------
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function setup_status(), setup_president(text,text), activate(text,text,text), login(text,text), logout(uuid), me(uuid),
  set_photo(uuid,text), public_data(int), month_detail(text,text), check_receipt(text), my_data(uuid), members(uuid,int),
  declare_cotisation(uuid,text[],int,text,date), pending_decl(uuid), decide_cotisation(uuid,bigint,boolean,text),
  cotiser_pour(uuid,bigint,text[],int,text), add_member(uuid,text,text,text,boolean,text,int,text,text), new_activation(uuid,bigint),
  record_don(uuid,text,int,text,text), add_collecte(uuid,date,int,text,text), confirm_collecte(uuid,bigint),
  add_expense(uuid,text,int,text,text,boolean,text), approve_expense(uuid,bigint), pay_expense(uuid,bigint,text,text),
  add_deposit(uuid,text,int,text,date,text), validate_deposit(uuid,bigint), add_control(uuid,bigint,bigint,bigint),
  confirm_control(uuid,bigint,text), add_material(uuid,text,int,text,text,text), set_role(uuid,bigint,text),
  void_entry(uuid,text,text), staff_data(uuid)
to anon, authenticated;

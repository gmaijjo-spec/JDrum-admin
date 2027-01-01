-- ═══════════════════════════════════════════════════════════════════════════
-- JDrum 관리자 · 협력사 별도 웹앱 — Supabase 스키마
--   · 8개 테이블: profiles / pricing_config / partners / partner_members /
--                 members / payments / score_requests / audit_logs
--   · 권한: Row Level Security(RLS)로 서버(DB)에서 강제
--   · 감사 로그: 트리거가 모든 변경을 audit_logs에 자동 기록
--   · 제휴 강사 정산 공식:
--       연습실 임대료 = min(max(제자 월 회원비 − 강사료 고정액, 0), 연습실 임대료 상한)
--       강사료        = 제자 월 회원비 − 연습실 임대료
--       (JDrum 악보 이용료는 연습실 임대료에 무료 포함)
--
-- 실행 방법: Supabase 대시보드 → SQL Editor → New query → 아래 전체 붙여넣기 → Run
--   여러 번 실행해도 안전하도록 작성했습니다(idempotent).
-- ⚠️ 이 파일에는 실제 계좌번호·연락처·service_role 키가 없습니다.
-- ═══════════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ─────────────────────────────────────────────────────────────
-- 1) partners — 협력사 (동호회 / 학원 / 제휴 강사)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.partners (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text not null default 'club' check (type in ('club', 'academy', 'instructor')),
  manager_name text not null default '',      -- 회장 / 원장 / 강사 이름
  phone text not null default '',
  memo text not null default '',              -- 연락 메모 (서브 관리자도 수정 가능)
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- 2) pricing_config — 요금 기준 (1행 고정, owner 전용)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.pricing_config (
  id integer primary key default 1 check (id = 1),
  personal_monthly integer not null default 7000 check (personal_monthly >= 0),   -- 개인 악보회원 월 회원비
  club_base integer not null default 30000 check (club_base >= 0),                -- 동호회 월 기본
  club_limit integer not null default 15 check (club_limit >= 0),                 -- 동호회 포함 인원
  club_extra integer not null default 2000 check (club_extra >= 0),               -- 동호회 초과 1인당
  academy_base integer not null default 50000 check (academy_base >= 0),          -- 학원 월 기본
  academy_limit integer not null default 30 check (academy_limit >= 0),           -- 학원 포함 인원
  academy_extra integer not null default 2000 check (academy_extra >= 0),         -- 학원 초과 1인당
  instructor_base integer not null default 100000 check (instructor_base >= 0),   -- 제휴 강사: 강사료 고정액
  instructor_rent_cap integer not null default 100000 check (instructor_rent_cap >= 0), -- 제휴 강사: 연습실 임대료 상한
  bank_notice text not null default '',      -- 입금 계좌 안내 (owner만 읽기 — 공개 소스에 실제 계좌 금지)
  updated_at timestamptz not null default now()
);
insert into public.pricing_config (id) values (1) on conflict (id) do nothing;

-- ─────────────────────────────────────────────────────────────
-- 3) partner_members — 협력사 소속 회원 (제휴 강사는 '제자')
-- ─────────────────────────────────────────────────────────────
create table if not exists public.partner_members (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners(id) on delete cascade,
  name text not null,
  phone_last4 text not null default '',
  fee integer not null default 0 check (fee >= 0),   -- 제휴 강사: 제자 1인당 월 회원비 (동호회·학원은 0)
  status text not null default 'active' check (status in ('active', 'paused')),
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- 4) members — 개인 악보회원 · 레슨회원
-- ─────────────────────────────────────────────────────────────
create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null default '',
  kind text not null default 'lesson' check (kind in ('lesson', 'personal')),
  status text not null default 'active' check (status in ('active', 'paused')),
  expires_at date,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- 5) profiles — 사용자 권한 (auth.users 1:1)
--    role: owner(메인) | sub_admin(서브) | partner_admin(협력사 회장) |
--          instructor_admin(제휴 강사) | member(권한 없음)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  role text not null default 'member'
    check (role in ('owner', 'sub_admin', 'partner_admin', 'instructor_admin', 'member')),
  partner_id uuid references public.partners(id) on delete set null,  -- 협력사·제휴 강사 계정이 보는 '자기 곳'
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- 6) payments — 월별 입금 · 정산 내역 (한 달에 대상 1건)
--    status: unpaid(미입금) → pending_confirm(입금 확인 요청) → paid(입금 확정)
--    detail: 정산 상세 스냅샷(jsonb)
--      · 제휴 강사: { count, sum_fee, rent, instructor_pay, inst_base, inst_rent_cap, fee_groups:[{fee,n}] }
--      · 동호회/학원: { count, over, base, incl, extra }
--      · 개인 회원: { kind: 'personal' }
-- ─────────────────────────────────────────────────────────────
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  target_type text not null check (target_type in ('partner', 'member')),
  target_id uuid not null,
  billed_amount integer not null default 0 check (billed_amount >= 0),
  detail jsonb not null default '{}'::jsonb,
  status text not null default 'unpaid' check (status in ('unpaid', 'pending_confirm', 'paid')),
  requested_by text not null default '',
  requested_at timestamptz,
  confirmed_by text not null default '',
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (month, target_type, target_id)
);

-- ─────────────────────────────────────────────────────────────
-- 7) score_requests — 채보 요청 큐
--    자동 채보 규칙: 제목에 (예시)·(테스트)가 들어간 요청은 제외,
--    status = 'waiting' 중 priority = 'high' → 오래된 순으로 매일 14:00 · 19:00 처리
-- ─────────────────────────────────────────────────────────────
create table if not exists public.score_requests (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  artist text not null default '',
  youtube_url text not null default '',
  requester_id uuid default auth.uid(),
  requester_name text not null default '',
  requester_type text not null default '개인' check (requester_type in ('레슨회원', '개인', '협력사')),
  priority text not null default 'normal' check (priority in ('high', 'normal')),
  status text not null default 'waiting' check (status in ('waiting', 'in_progress', 'done')),
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- 8) audit_logs — 감사 로그 (트리거가 자동 기록, owner만 조회)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  actor_name text not null default '',
  actor_role text not null default '',
  action text not null,                 -- insert | update | delete
  target_table text not null,
  target_id text not null default '',
  before_json jsonb,
  after_json jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_partner_members_partner on public.partner_members (partner_id);
create index if not exists idx_payments_month on public.payments (month);
create index if not exists idx_payments_target on public.payments (target_type, target_id);
create index if not exists idx_score_requests_queue on public.score_requests (status, priority, created_at);
create index if not exists idx_audit_logs_created on public.audit_logs (created_at desc);
create index if not exists idx_profiles_partner on public.profiles (partner_id);

-- ═════════════════════════════════════════════════════════════
-- 권한 도우미 함수 (Security Definer — RLS 정책에서 사용)
-- ═════════════════════════════════════════════════════════════
create or replace function public.jd_current_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and active = true
$$;

create or replace function public.jd_current_partner()
returns uuid language sql stable security definer set search_path = public as $$
  select partner_id from public.profiles where id = auth.uid() and active = true
$$;

create or replace function public.jd_is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.jd_current_role() = 'owner', false)
$$;

create or replace function public.jd_is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.jd_current_role() in ('owner', 'sub_admin'), false)
$$;

revoke all on function public.jd_current_role() from public;
revoke all on function public.jd_current_partner() from public;
revoke all on function public.jd_is_owner() from public;
revoke all on function public.jd_is_staff() from public;
grant execute on function public.jd_current_role() to authenticated;
grant execute on function public.jd_current_partner() to authenticated;
grant execute on function public.jd_is_owner() to authenticated;
grant execute on function public.jd_is_staff() to authenticated;

-- ═════════════════════════════════════════════════════════════
-- RLS 활성화
-- ═════════════════════════════════════════════════════════════
alter table public.profiles enable row level security;
alter table public.pricing_config enable row level security;
alter table public.partners enable row level security;
alter table public.partner_members enable row level security;
alter table public.members enable row level security;
alter table public.payments enable row level security;
alter table public.score_requests enable row level security;
alter table public.audit_logs enable row level security;

-- ── profiles ────────────────────────────────────────────────
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.jd_is_owner());

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert to authenticated
  with check (public.jd_is_owner());

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (public.jd_is_owner()) with check (public.jd_is_owner());

drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles for delete to authenticated
  using (public.jd_is_owner());

-- ── pricing_config (요금 기준 — owner 전용) ─────────────────
drop policy if exists pricing_select on public.pricing_config;
create policy pricing_select on public.pricing_config for select to authenticated
  using (public.jd_is_owner());

drop policy if exists pricing_insert on public.pricing_config;
create policy pricing_insert on public.pricing_config for insert to authenticated
  with check (public.jd_is_owner());

drop policy if exists pricing_update on public.pricing_config;
create policy pricing_update on public.pricing_config for update to authenticated
  using (public.jd_is_owner()) with check (public.jd_is_owner());

-- ── partners ────────────────────────────────────────────────
-- owner: 전체 CRUD / sub_admin: 전체 조회 + 연락 메모만 수정 / 협력사·제휴 강사: 자기 곳 1건만 조회
drop policy if exists partners_select on public.partners;
create policy partners_select on public.partners for select to authenticated
  using (public.jd_is_staff() or id = public.jd_current_partner());

drop policy if exists partners_insert on public.partners;
create policy partners_insert on public.partners for insert to authenticated
  with check (public.jd_is_owner());

drop policy if exists partners_update on public.partners;
create policy partners_update on public.partners for update to authenticated
  using (public.jd_is_owner() or public.jd_current_role() = 'sub_admin')
  with check (public.jd_is_owner() or public.jd_current_role() = 'sub_admin');

drop policy if exists partners_delete on public.partners;
create policy partners_delete on public.partners for delete to authenticated
  using (public.jd_is_owner());

-- ── partner_members ────────────────────────────────────────
-- 삭제는 owner만. 서브 관리자·협력사 관리자는 등록·수정(휴회 전환)만.
drop policy if exists pm_select on public.partner_members;
create policy pm_select on public.partner_members for select to authenticated
  using (public.jd_is_staff() or partner_id = public.jd_current_partner());

drop policy if exists pm_insert on public.partner_members;
create policy pm_insert on public.partner_members for insert to authenticated
  with check (public.jd_is_staff() or partner_id = public.jd_current_partner());

drop policy if exists pm_update on public.partner_members;
create policy pm_update on public.partner_members for update to authenticated
  using (public.jd_is_staff() or partner_id = public.jd_current_partner())
  with check (public.jd_is_staff() or partner_id = public.jd_current_partner());

drop policy if exists pm_delete on public.partner_members;
create policy pm_delete on public.partner_members for delete to authenticated
  using (public.jd_is_owner());

-- ── members (개인 악보회원 · 레슨회원) ─────────────────────
-- owner·sub_admin만 접근. 삭제는 owner만.
drop policy if exists members_select on public.members;
create policy members_select on public.members for select to authenticated
  using (public.jd_is_staff());

drop policy if exists members_insert on public.members;
create policy members_insert on public.members for insert to authenticated
  with check (public.jd_is_staff());

drop policy if exists members_update on public.members;
create policy members_update on public.members for update to authenticated
  using (public.jd_is_staff()) with check (public.jd_is_staff());

drop policy if exists members_delete on public.members;
create policy members_delete on public.members for delete to authenticated
  using (public.jd_is_owner());

-- ── payments ───────────────────────────────────────────────
-- owner: 전체 / sub_admin: 조회 + pending_confirm 요청 / 협력사·제휴 강사: 자기 곳 행만 조회 + pending_confirm 요청
-- (금액·대상 변경, 입금 확정은 owner만 — 아래 트리거가 한 번 더 막습니다)
drop policy if exists payments_select on public.payments;
create policy payments_select on public.payments for select to authenticated
  using (public.jd_is_staff() or (target_type = 'partner' and target_id = public.jd_current_partner()));

drop policy if exists payments_insert on public.payments;
create policy payments_insert on public.payments for insert to authenticated
  with check (public.jd_is_owner());

drop policy if exists payments_update on public.payments;
create policy payments_update on public.payments for update to authenticated
  using (public.jd_is_owner()
      or public.jd_current_role() = 'sub_admin'
      or (target_type = 'partner' and target_id = public.jd_current_partner()))
  with check (public.jd_is_owner() or status = 'pending_confirm');

drop policy if exists payments_delete on public.payments;
create policy payments_delete on public.payments for delete to authenticated
  using (public.jd_is_owner());

-- ── score_requests ─────────────────────────────────────────
-- 모든 승인된 관리자 역할이 등록·조회, 우선순위/상태 변경은 owner·sub_admin만.
drop policy if exists sr_select on public.score_requests;
create policy sr_select on public.score_requests for select to authenticated
  using (public.jd_current_role() is not null);

drop policy if exists sr_insert on public.score_requests;
create policy sr_insert on public.score_requests for insert to authenticated
  with check (public.jd_current_role() is not null);

drop policy if exists sr_update on public.score_requests;
create policy sr_update on public.score_requests for update to authenticated
  using (public.jd_is_staff()) with check (public.jd_is_staff());

drop policy if exists sr_delete on public.score_requests;
create policy sr_delete on public.score_requests for delete to authenticated
  using (public.jd_is_owner());

-- ── audit_logs ─────────────────────────────────────────────
-- 조회는 owner만. INSERT/UPDATE/DELETE 정책 없음 → 아래 트리거(Security Definer)만 기록.
drop policy if exists audit_select on public.audit_logs;
create policy audit_select on public.audit_logs for select to authenticated
  using (public.jd_is_owner());

-- ═════════════════════════════════════════════════════════════
-- 테이블 권한 (GRANT) — 로그인 사용자(authenticated)에게만, 비로그인(anon)에는 주지 않음
--   행 단위 접근은 위 RLS 정책이 강제합니다. 프로젝트 기본 권한 설정과 무관하게
--   동작하도록 명시해 둡니다. (anon은 어떤 테이블에도 권한 없음 → 비로그인 조회 불가)
-- ═════════════════════════════════════════════════════════════
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles, public.pricing_config, public.partners,
  public.partner_members, public.members, public.payments, public.score_requests to authenticated;
grant select on public.audit_logs to authenticated;   -- 기록은 감사 트리거(Security Definer)만
revoke all on public.profiles, public.pricing_config, public.partners, public.partner_members,
  public.members, public.payments, public.score_requests, public.audit_logs from anon;

-- ═════════════════════════════════════════════════════════════
-- 쓰기 보호 트리거 (RLS로 막지 못하는 '열 단위' 규칙 보강)
-- ═════════════════════════════════════════════════════════════

-- 서브 관리자는 협력사 '연락 메모'만 수정할 수 있습니다.
create or replace function public.jd_guard_partner_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.jd_is_owner() then return new; end if;
  if new.name is distinct from old.name
     or new.type is distinct from old.type
     or new.manager_name is distinct from old.manager_name
     or new.phone is distinct from old.phone
     or new.active is distinct from old.active then
    raise exception '서브 관리자는 협력사 연락 메모만 수정할 수 있습니다.';
  end if;
  return new;
end $$;

drop trigger if exists trg_guard_partner_update on public.partners;
create trigger trg_guard_partner_update before update on public.partners
  for each row execute function public.jd_guard_partner_update();

-- 협력사 관리자(partner_admin / instructor_admin)는 자기 곳 회원만 다룰 수 있고 소속을 바꿀 수 없습니다.
create or replace function public.jd_guard_pmember_write()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.jd_is_staff() then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and new.partner_id is distinct from old.partner_id then
    raise exception '소속 협력사는 바꿀 수 없습니다.';
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.partner_id is distinct from public.jd_current_partner() then
    raise exception '자기 협력사 회원만 등록·수정할 수 있습니다.';
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists trg_guard_pmember_write on public.partner_members;
create trigger trg_guard_pmember_write before insert or update on public.partner_members
  for each row execute function public.jd_guard_pmember_write();

-- owner가 아닌 사용자는 이번 달 청구 금액·대상·상태를 바꾸지 못하고 '입금 확인 요청(pending_confirm)'만 보낼 수 있습니다.
create or replace function public.jd_guard_payment_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.jd_is_owner() then return new; end if;
  if old.status = 'paid' then
    raise exception '입금 완료된 청구는 메인 관리자만 변경할 수 있습니다.';
  end if;
  if new.billed_amount is distinct from old.billed_amount
     or new.month is distinct from old.month
     or new.target_type is distinct from old.target_type
     or new.target_id is distinct from old.target_id
     or coalesce(new.detail, '{}'::jsonb) is distinct from coalesce(old.detail, '{}'::jsonb) then
    raise exception '청구 금액과 대상은 메인 관리자만 변경할 수 있습니다.';
  end if;
  if new.status <> 'pending_confirm' then
    raise exception '입금 확인 요청만 보낼 수 있습니다.';
  end if;
  return new;
end $$;

drop trigger if exists trg_guard_payment_update on public.payments;
create trigger trg_guard_payment_update before update on public.payments
  for each row execute function public.jd_guard_payment_update();

-- ═════════════════════════════════════════════════════════════
-- 감사 로그 트리거 — 누가 무엇을 바꿨는지 audit_logs에 자동 기록
-- ═════════════════════════════════════════════════════════════
create or replace function public.jd_audit_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_name text := '';
  v_role text := '';
  v_action text;
  v_before jsonb;
  v_after jsonb;
  v_id text;
begin
  select p.name, p.role into v_name, v_role from public.profiles p where p.id = v_uid;
  if v_name is null then v_name := coalesce(auth.jwt() ->> 'email', ''); end if;
  v_role := coalesce(v_role, '');

  if tg_op = 'INSERT' then
    v_action := 'insert'; v_before := null; v_after := to_jsonb(new); v_id := coalesce(new.id::text, '');
  elsif tg_op = 'UPDATE' then
    v_action := 'update'; v_before := to_jsonb(old); v_after := to_jsonb(new); v_id := coalesce(new.id::text, '');
  else
    v_action := 'delete'; v_before := to_jsonb(old); v_after := null; v_id := coalesce(old.id::text, '');
  end if;

  insert into public.audit_logs (actor_id, actor_name, actor_role, action, target_table, target_id, before_json, after_json)
  values (v_uid, v_name, v_role, v_action, tg_table_name, v_id, v_before, v_after);
  return coalesce(new, old);
end $$;

drop trigger if exists trg_audit_partners on public.partners;
create trigger trg_audit_partners after insert or update or delete on public.partners
  for each row execute function public.jd_audit_trigger();

drop trigger if exists trg_audit_partner_members on public.partner_members;
create trigger trg_audit_partner_members after insert or update or delete on public.partner_members
  for each row execute function public.jd_audit_trigger();

drop trigger if exists trg_audit_members on public.members;
create trigger trg_audit_members after insert or update or delete on public.members
  for each row execute function public.jd_audit_trigger();

drop trigger if exists trg_audit_payments on public.payments;
create trigger trg_audit_payments after insert or update or delete on public.payments
  for each row execute function public.jd_audit_trigger();

drop trigger if exists trg_audit_pricing on public.pricing_config;
create trigger trg_audit_pricing after insert or update or delete on public.pricing_config
  for each row execute function public.jd_audit_trigger();

drop trigger if exists trg_audit_score_requests on public.score_requests;
create trigger trg_audit_score_requests after insert or update or delete on public.score_requests
  for each row execute function public.jd_audit_trigger();

drop trigger if exists trg_audit_profiles on public.profiles;
create trigger trg_audit_profiles after insert or update or delete on public.profiles
  for each row execute function public.jd_audit_trigger();

-- ═════════════════════════════════════════════════════════════
-- 이번 달 청구·정산 생성 함수 (owner 전용)
--   앱의 '요약'을 열면 owner 화면이 이 함수를 호출해 payments를 갱신합니다.
--   · 이미 입금 완료/확인 요청 상태인 행은 상태를 유지하고 금액·상세만 최신화
--   · 청구 대상이 사라진 '미입금' 행은 정리
-- ═════════════════════════════════════════════════════════════
create or replace function public.jd_sync_payments(p_month text)
returns void language plpgsql security definer set search_path = public as $$
declare
  cfg public.pricing_config;
  v_start date;
  v_cnt integer;
  v_over integer;
  v_fee integer;
  v_sum integer;
  v_rent integer;
  v_pay integer;
  v_groups jsonb;
  r record;
begin
  if not public.jd_is_owner() then
    raise exception '메인 관리자만 월별 청구를 생성할 수 있습니다.';
  end if;
  if p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception 'month 형식이 올바르지 않습니다. (예: 2027-01)';
  end if;

  select * into cfg from public.pricing_config where id = 1;
  if cfg.id is null then
    insert into public.pricing_config (id) values (1) returning * into cfg;
  end if;
  v_start := (p_month || '-01')::date;

  -- 협력사: 동호회 / 학원 / 제휴 강사
  for r in select id, type from public.partners loop
    select count(*) into v_cnt
      from public.partner_members pm
     where pm.partner_id = r.id and pm.status = 'active';

    if r.type = 'instructor' then
      -- 제휴 강사 정산 공식
      --   연습실 임대료 = min(max(제자 월 회원비 − 강사료 고정액, 0), 연습실 임대료 상한)
      --   강사료        = 제자 월 회원비 − 연습실 임대료
      if v_cnt = 0 then
        continue;
      end if;
      select coalesce(sum(pm.fee), 0),
             coalesce(sum(least(greatest(pm.fee - cfg.instructor_base, 0), cfg.instructor_rent_cap)), 0)
        into v_sum, v_rent
        from public.partner_members pm
       where pm.partner_id = r.id and pm.status = 'active';
      v_pay := v_sum - v_rent;
      select coalesce(jsonb_agg(jsonb_build_object('fee', g.fee, 'n', g.n) order by g.fee), '[]'::jsonb)
        into v_groups
        from (select pm.fee, count(*)::int as n
                from public.partner_members pm
               where pm.partner_id = r.id and pm.status = 'active'
               group by pm.fee) g;

      insert into public.payments (month, target_type, target_id, billed_amount, detail)
      values (p_month, 'partner', r.id, v_rent,
              jsonb_build_object(
                'count', v_cnt,
                'sum_fee', v_sum,
                'rent', v_rent,
                'instructor_pay', v_pay,
                'inst_base', cfg.instructor_base,
                'inst_rent_cap', cfg.instructor_rent_cap,
                'fee_groups', v_groups))
      on conflict (month, target_type, target_id) do update
        set billed_amount = excluded.billed_amount,
            detail = excluded.detail
        where payments.billed_amount is distinct from excluded.billed_amount
           or payments.detail is distinct from excluded.detail;

    elsif r.type = 'academy' then
      v_over := greatest(v_cnt - cfg.academy_limit, 0);
      v_fee := cfg.academy_base + v_over * cfg.academy_extra;
      insert into public.payments (month, target_type, target_id, billed_amount, detail)
      values (p_month, 'partner', r.id, v_fee,
              jsonb_build_object('count', v_cnt, 'over', v_over, 'base', cfg.academy_base, 'incl', cfg.academy_limit, 'extra', cfg.academy_extra))
      on conflict (month, target_type, target_id) do update
        set billed_amount = excluded.billed_amount,
            detail = excluded.detail
        where payments.billed_amount is distinct from excluded.billed_amount
           or payments.detail is distinct from excluded.detail;

    else
      v_over := greatest(v_cnt - cfg.club_limit, 0);
      v_fee := cfg.club_base + v_over * cfg.club_extra;
      insert into public.payments (month, target_type, target_id, billed_amount, detail)
      values (p_month, 'partner', r.id, v_fee,
              jsonb_build_object('count', v_cnt, 'over', v_over, 'base', cfg.club_base, 'incl', cfg.club_limit, 'extra', cfg.club_extra))
      on conflict (month, target_type, target_id) do update
        set billed_amount = excluded.billed_amount,
            detail = excluded.detail
        where payments.billed_amount is distinct from excluded.billed_amount
           or payments.detail is distinct from excluded.detail;
    end if;
  end loop;

  -- 개인 악보회원 (레슨회원은 무료 · 청구 없음)
  for r in select m.id from public.members m
            where m.kind = 'personal' and m.status = 'active'
              and (m.expires_at is null or m.expires_at >= v_start) loop
    insert into public.payments (month, target_type, target_id, billed_amount, detail)
    values (p_month, 'member', r.id, cfg.personal_monthly, jsonb_build_object('kind', 'personal'))
    on conflict (month, target_type, target_id) do update
      set billed_amount = excluded.billed_amount,
          detail = excluded.detail
      where payments.billed_amount is distinct from excluded.billed_amount
         or payments.detail is distinct from excluded.detail;
  end loop;

  -- 청구 대상에서 사라진 '미입금' 행 정리 (입금 완료·확인 요청 행은 보존)
  delete from public.payments p
   where p.month = p_month
     and p.status = 'unpaid'
     and (
       (p.target_type = 'partner' and (
          not exists (select 1 from public.partners pt where pt.id = p.target_id)
          or exists (
            select 1 from public.partners pt
             where pt.id = p.target_id and pt.type = 'instructor'
               and not exists (select 1 from public.partner_members pm where pm.partner_id = pt.id and pm.status = 'active')
          )
       ))
       or
       (p.target_type = 'member' and not exists (
          select 1 from public.members m
           where m.id = p.target_id and m.kind = 'personal' and m.status = 'active'
             and (m.expires_at is null or m.expires_at >= v_start)
       ))
     );
end $$;

revoke all on function public.jd_sync_payments(text) from public;
grant execute on function public.jd_sync_payments(text) to authenticated;

-- ═════════════════════════════════════════════════════════════
-- [선택] 계정 권한 부여 예시 — Supabase 대시보드 Authentication에서
-- 사용자(이메일·비밀번호)를 먼저 만든 뒤, 아래를 이메일만 바꿔 실행하세요.
--
-- ▶ 메인 관리자(owner) 지정
-- insert into public.profiles (id, name, role, active)
-- select id, '메인 관리자', 'owner', true from auth.users
--  where email = 'OWNER_EMAIL@example.com'
-- on conflict (id) do update set role = 'owner', active = true;
--
-- ▶ 서브 관리자 지정
-- update public.profiles set role = 'sub_admin', partner_id = null, active = true
--  where id = (select id from auth.users where email = 'SUB_EMAIL@example.com');
--
-- ▶ 협력사 회장님 / 제휴 강사 계정 연결 (해당 partners 행의 id를 넣습니다)
-- update public.profiles set role = 'partner_admin', partner_id = 'PARTNER_UUID', active = true
--  where id = (select id from auth.users where email = 'PARTNER_EMAIL@example.com');
-- update public.profiles set role = 'instructor_admin', partner_id = 'INSTRUCTOR_PARTNER_UUID', active = true
--  where id = (select id from auth.users where email = 'INSTRUCTOR_EMAIL@example.com');
-- ═════════════════════════════════════════════════════════════

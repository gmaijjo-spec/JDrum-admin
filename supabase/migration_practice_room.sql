-- ═══════════════════════════════════════════════════════════════════════════
-- JDrum 관리자 · 협력사 — 2단계: 4층 연습실 ↔ Supabase 통합 마이그레이션
--
--   기존 supabase/schema.sql(8개 테이블)을 실행한 뒤 이 파일을 한 번 더 실행합니다.
--   · 여러 번 실행해도 안전(idempotent)하고, 기존 데이터(용석원드럼·석원제자1·
--     K드럼 동호회·정제상·정재오 등)는 건드리지 않습니다.
--   · 만드는 것
--       1) members 컬럼 추가: is_room_member / room_fee / room_start_date / room_end_date
--       2) practice_room_bookings — 4층 연습실 예약 (날짜·시작/종료 시간·방·회원 연결·
--          예약자명·상태·메모·결제 상태)
--       3) practice_room_payments — 월별 연습실 회비 납부 (회원·월·금액·완납/미납)
--       4) 악보 이용 권한 자동 판별
--            함수 jd_is_score_active(member_id, month) — 해당 월 납부 완료 시 true
--            뷰   v_practice_room_score_access · v_practice_room_members
--       5) RLS + GRANT(authenticated)
--            예약·회비 조회와 예약 등록·수정: owner(메인) / sub_admin(서브)
--            회비 입금 확정(쓰기)과 모든 삭제: owner
--       6) 감사 로그 트리거 · 보호 트리거(예약 겹침 방지, 회비 납부 시각 기록)
--       7) 시드 데이터
--            · '강해영' → '강혜영' 표기 정정 (재오 님 확정: 4층 연습실 표기는 '강혜영')
--            · 4층 연습실 월회원 6명 (최영미·이영미·문천옥·김영숙·강혜영·임진숙)
--            · 2027-01 납부 현황 — 완납 4명(최영미·이영미·문천옥·김영숙, 각 100,000원)
--                                미납 2명(강혜영·임진숙)
--            · 2026-12 예약 3건 (미니앱 4층 연습실 예약 기록 이관)
--
--   ⚠️ 개인 연락처(전화번호)는 공개 저장소에 넣지 않습니다(README 보안 원칙).
--      회원 6명의 전화번호는 git에서 제외된 로컬 파일 supabase/_private_contacts.sql로
--      이 파일 바로 다음에 실행합니다. (없으면 전화번호만 비어 있고 나머지는 그대로 동작)
--
--   실행 순서 (Supabase 대시보드 → SQL Editor → New query → 붙여넣기 → Run):
--       1) supabase/schema.sql               (이미 실행됨 — 건너뜀)
--       2) supabase/migration_practice_room.sql  ← 이 파일
--       3) supabase/_private_contacts.sql    (로컬 전용 · 전화번호 6건)
-- ═══════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────
-- 1) members — 4층 연습실 월회원 컬럼 추가
--    · is_room_member : 4층 연습실 월회원 여부 (false면 기존 개인·레슨 회원 그대로)
--    · room_fee       : 월 연습실 회비 (기본 100,000원)
--    · room_start_date / room_end_date : 회원 등록 기간 (미니앱 4층 연습실 기준)
-- ─────────────────────────────────────────────────────────────
alter table public.members add column if not exists is_room_member boolean not null default false;
alter table public.members add column if not exists room_fee integer not null default 100000 check (room_fee >= 0);
alter table public.members add column if not exists room_start_date date;
alter table public.members add column if not exists room_end_date date;

comment on column public.members.is_room_member is '4층 연습실 월회원 여부';
comment on column public.members.room_fee is '4층 연습실 월 회비(원) — 기본 100,000';
comment on column public.members.room_start_date is '4층 연습실 회원 등록 시작일';
comment on column public.members.room_end_date is '4층 연습실 회원 등록 종료일';

-- ─────────────────────────────────────────────────────────────
-- 2) practice_room_bookings — 4층 연습실 예약
--    · booking_date : 이용 날짜
--    · start_min / end_min : 자정부터 지난 분 (예: 840 = 14:00, 960 = 16:00)
--    · room : r1 · r2 · r3 (드럼 1·2·3번 방) / pad (패드 연습실) / vocal (보컬·색소폰)
--    · member_id : 월회원이면 members 연결(회원 삭제 시 null). 비회원 시간제는 null
--    · pay_status : member(월회원 차감) / paid(결제완료) / unpaid(미결제)
--    · status : reserved(예약) / completed(이용완료) / cancelled(취소)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.practice_room_bookings (
  id uuid primary key default gen_random_uuid(),
  booking_date date not null,
  start_min integer not null check (start_min >= 0 and start_min < 1440),
  end_min integer not null check (end_min > start_min and end_min <= 1440),
  room text not null default 'r1' check (room in ('r1', 'r2', 'r3', 'pad', 'vocal')),
  member_id uuid references public.members(id) on delete set null,
  booker_name text not null default '',
  phone text not null default '',
  amount integer not null default 0 check (amount >= 0),
  pay_status text not null default 'member' check (pay_status in ('member', 'paid', 'unpaid')),
  pay_method text not null default '',
  status text not null default 'reserved' check (status in ('reserved', 'completed', 'cancelled')),
  memo text not null default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.practice_room_bookings is '4층 연습실 예약 (날짜·시간·방·회원·예약자·상태·메모)';
comment on column public.practice_room_bookings.start_min is '시작 시각(자정부터 지난 분, 840 = 14:00)';
comment on column public.practice_room_bookings.end_min is '종료 시각(자정부터 지난 분, 960 = 16:00)';

-- ─────────────────────────────────────────────────────────────
-- 3) practice_room_payments — 월별 4층 연습실 회비 납부
--    · 한 회원·한 달에 1행 (unique member_id, month)
--    · status = 'paid' 이면 해당 월 악보 이용 권한(is_score_active)이 true
--    · 행이 없으면 미납으로 간주 (앱이 'unpaid'로 계산)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.practice_room_payments (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  amount integer not null default 100000 check (amount >= 0),
  status text not null default 'unpaid' check (status in ('paid', 'unpaid')),
  paid_at timestamptz,
  confirmed_by text not null default '',
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (member_id, month)
);

comment on table public.practice_room_payments is '4층 연습실 월별 회비 납부 (완납/미납) — 완납 시 해당 월 악보 권한 활성';

create index if not exists idx_pr_bookings_date on public.practice_room_bookings (booking_date, room, start_min);
create index if not exists idx_pr_bookings_member on public.practice_room_bookings (member_id);
create index if not exists idx_pr_payments_month on public.practice_room_payments (month);
create index if not exists idx_pr_payments_member on public.practice_room_payments (member_id);
create index if not exists idx_members_room_member on public.members (is_room_member) where is_room_member;

-- ═════════════════════════════════════════════════════════════
-- 악보 이용 권한 자동 판별 (해당 월 납부 완료 시 true)
-- ═════════════════════════════════════════════════════════════

-- jd_is_score_active(member_id, month)
--   · 4층 연습실 월회원(is_room_member = true) + 활동 중(status = 'active')
--   · 그 달 practice_room_payments.status = 'paid' → true, 아니면 false
--   · month 를 비우면 이번 달(Asia/Seoul) 기준
create or replace function public.jd_is_score_active(p_member_id uuid, p_month text default null)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from public.members m
      join public.practice_room_payments p on p.member_id = m.id
     where m.id = p_member_id
       and m.is_room_member = true
       and m.status = 'active'
       and p.month = coalesce(nullif(p_month, ''), to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM'))
       and p.status = 'paid'
  );
$$;

revoke all on function public.jd_is_score_active(uuid, text) from public;
grant execute on function public.jd_is_score_active(uuid, text) to authenticated;

-- 월별 권한 현황 뷰 — 회원·월·납부 상태·악보 권한(is_score_active)
--   security_invoker = true → 아래 원본 테이블의 RLS(직원만)가 그대로 적용됩니다.
create or replace view public.v_practice_room_score_access
with (security_invoker = true) as
select m.id as member_id,
       m.name,
       m.room_fee,
       m.status as member_status,
       p.month,
       p.status as payment_status,
       p.amount,
       p.paid_at,
       (m.is_room_member and m.status = 'active' and p.status = 'paid') as is_score_active
  from public.members m
  join public.practice_room_payments p on p.member_id = m.id
 where m.is_room_member = true;

-- 이번 달(Asia/Seoul) 기준 4층 연습실 월회원 현황 뷰 — 납부 행이 없으면 미납
create or replace view public.v_practice_room_members
with (security_invoker = true) as
select m.id as member_id,
       m.name,
       m.phone,
       m.status as member_status,
       m.room_fee,
       m.room_start_date,
       m.room_end_date,
       coalesce(p.status, 'unpaid') as current_month_status,
       (m.status = 'active' and coalesce(p.status, 'unpaid') = 'paid') as is_score_active
  from public.members m
  left join public.practice_room_payments p
    on p.member_id = m.id
   and p.month = to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM')
 where m.is_room_member = true;

-- ═════════════════════════════════════════════════════════════
-- RLS 활성화
-- ═════════════════════════════════════════════════════════════
alter table public.practice_room_bookings enable row level security;
alter table public.practice_room_payments enable row level security;

-- ── practice_room_bookings ───────────────────────────────────
-- owner·sub_admin(직원): 조회·등록·수정 / 삭제는 owner만
drop policy if exists prb_select on public.practice_room_bookings;
create policy prb_select on public.practice_room_bookings for select to authenticated
  using (public.jd_is_staff());

drop policy if exists prb_insert on public.practice_room_bookings;
create policy prb_insert on public.practice_room_bookings for insert to authenticated
  with check (public.jd_is_staff());

drop policy if exists prb_update on public.practice_room_bookings;
create policy prb_update on public.practice_room_bookings for update to authenticated
  using (public.jd_is_staff()) with check (public.jd_is_staff());

drop policy if exists prb_delete on public.practice_room_bookings;
create policy prb_delete on public.practice_room_bookings for delete to authenticated
  using (public.jd_is_owner());

-- ── practice_room_payments ───────────────────────────────────
-- 조회: owner·sub_admin / 완납·미납 쓰기(입금 확정): owner / 삭제: owner
drop policy if exists prp_select on public.practice_room_payments;
create policy prp_select on public.practice_room_payments for select to authenticated
  using (public.jd_is_staff());

drop policy if exists prp_insert on public.practice_room_payments;
create policy prp_insert on public.practice_room_payments for insert to authenticated
  with check (public.jd_is_owner());

drop policy if exists prp_update on public.practice_room_payments;
create policy prp_update on public.practice_room_payments for update to authenticated
  using (public.jd_is_owner()) with check (public.jd_is_owner());

drop policy if exists prp_delete on public.practice_room_payments;
create policy prp_delete on public.practice_room_payments for delete to authenticated
  using (public.jd_is_owner());

-- ─────────────────────────────────────────────────────────────
-- 테이블·뷰 권한 (GRANT) — 로그인 사용자(authenticated)에게만, 비로그인(anon)에는 주지 않음
-- ─────────────────────────────────────────────────────────────
grant select, insert, update, delete on public.practice_room_bookings, public.practice_room_payments to authenticated;
revoke all on public.practice_room_bookings, public.practice_room_payments from anon;

grant select on public.v_practice_room_score_access, public.v_practice_room_members to authenticated;
revoke all on public.v_practice_room_score_access, public.v_practice_room_members from anon;

-- ═════════════════════════════════════════════════════════════
-- 보호 트리거
-- ═════════════════════════════════════════════════════════════

-- 회비 납부 시각 기록: 완납이면 paid_at 채움, 미납이면 비움
create or replace function public.jd_room_payment_stamp()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'paid' then
      new.paid_at := coalesce(new.paid_at, now());
    else
      new.paid_at := null;
      new.confirmed_by := '';
    end if;
  else
    if new.status = 'paid' then
      if old.status is distinct from 'paid' or new.paid_at is null then
        new.paid_at := coalesce(new.paid_at, now());
      end if;
    else
      new.paid_at := null;
      new.confirmed_by := '';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_room_payment_stamp on public.practice_room_payments;
create trigger trg_room_payment_stamp before insert or update on public.practice_room_payments
  for each row execute function public.jd_room_payment_stamp();

-- 예약 보호: 같은 날·같은 방·겹치는 시간의 취소되지 않은 예약은 막고,
-- 회원을 연결했는데 예약자명이 비었으면 회원 이름으로 채웁니다.
create or replace function public.jd_guard_room_booking()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_name text;
  v_conflict record;
begin
  if new.member_id is not null and coalesce(new.booker_name, '') = '' then
    select m.name into v_name from public.members m where m.id = new.member_id;
    if v_name is not null then
      new.booker_name := v_name;
    end if;
  end if;

  if new.status <> 'cancelled' then
    select b.booker_name, b.start_min, b.end_min into v_conflict
      from public.practice_room_bookings b
     where b.booking_date = new.booking_date
       and b.room = new.room
       and b.status <> 'cancelled'
       and b.id is distinct from new.id
       and b.start_min < new.end_min
       and b.end_min > new.start_min
     order by b.start_min
     limit 1;
    if found then
      raise exception '같은 방 같은 시간에 이미 예약이 있습니다: % (%–%)',
        coalesce(nullif(v_conflict.booker_name, ''), '예약'),
        lpad((v_conflict.start_min / 60)::text, 2, '0') || ':' || lpad((v_conflict.start_min % 60)::text, 2, '0'),
        lpad((v_conflict.end_min / 60)::text, 2, '0') || ':' || lpad((v_conflict.end_min % 60)::text, 2, '0');
    end if;
  end if;

  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_guard_room_booking on public.practice_room_bookings;
create trigger trg_guard_room_booking before insert or update on public.practice_room_bookings
  for each row execute function public.jd_guard_room_booking();

-- ═════════════════════════════════════════════════════════════
-- 감사 로그 트리거 — 기존 jd_audit_trigger() 재사용 (schema.sql에서 생성)
-- ═════════════════════════════════════════════════════════════
drop trigger if exists trg_audit_practice_room_bookings on public.practice_room_bookings;
create trigger trg_audit_practice_room_bookings after insert or update or delete on public.practice_room_bookings
  for each row execute function public.jd_audit_trigger();

drop trigger if exists trg_audit_practice_room_payments on public.practice_room_payments;
create trigger trg_audit_practice_room_payments after insert or update or delete on public.practice_room_payments
  for each row execute function public.jd_audit_trigger();

-- ═════════════════════════════════════════════════════════════
-- 시드 ①  '강해영' → '강혜영' 표기 정정 (기존 레슨회원 행 그대로, 이름만 정정)
-- ═════════════════════════════════════════════════════════════
update public.members m
   set name = '강혜영', updated_at = now()
 where m.kind = 'lesson'
   and m.name = '강해영'
   and not exists (
     select 1 from public.members x where x.kind = 'lesson' and x.name = '강혜영'
   );

-- ═════════════════════════════════════════════════════════════
-- 시드 ②  4층 연습실 월회원 6명
--   기존 레슨회원 행(이름 일치)이 있으면 그 행에 연습실 정보만 채우고,
--   없으면 레슨회원으로 새로 추가합니다. (기존 개인·레슨 회원 2명과 다른 협력사 데이터는 그대로)
-- ═════════════════════════════════════════════════════════════
do $$
declare
  r record;
  v_member_id uuid;
begin
  for r in
    select * from (values
      ('최영미', date '2027-01-01', date '2027-01-31'),
      ('이영미', date '2027-01-01', date '2027-01-31'),
      ('문천옥', date '2027-01-01', date '2027-01-31'),
      ('김영숙', date '2027-01-01', date '2027-01-31'),
      ('강혜영', date '2026-12-01', date '2026-12-31'),
      ('임진숙', date '2026-12-01', date '2026-12-31')
    ) as v(name, start_date, end_date)
  loop
    v_member_id := null;
    select m.id into v_member_id
      from public.members m
     where m.kind = 'lesson' and m.name = r.name
     order by m.created_at
     limit 1;

    if v_member_id is null then
      insert into public.members
        (name, phone, kind, status, note, is_room_member, room_fee, room_start_date, room_end_date)
      values
        (r.name, '', 'lesson', 'active', '4층 연습실 월회원', true, 100000, r.start_date, r.end_date)
      returning id into v_member_id;
    else
      update public.members
         set is_room_member = true,
             room_fee = 100000,
             room_start_date = r.start_date,
             room_end_date = r.end_date,
             updated_at = now()
       where id = v_member_id
         and (is_room_member is distinct from true
              or room_fee is distinct from 100000
              or room_start_date is distinct from r.start_date
              or room_end_date is distinct from r.end_date);
    end if;
  end loop;
end $$;

-- ═════════════════════════════════════════════════════════════
-- 시드 ③  2027-01 4층 연습실 회비 납부 현황
--   완납 4명: 최영미 · 이영미 · 문천옥 · 김영숙 (각 100,000원)
--   미납 2명: 강혜영 · 임진숙
--   ※ 이미 기록된 행은 덮어쓰지 않습니다 (on conflict do nothing).
-- ═════════════════════════════════════════════════════════════
insert into public.practice_room_payments (member_id, month, amount, status, confirmed_by, note)
select m.id,
       '2027-01',
       coalesce(m.room_fee, 100000),
       case when m.name in ('최영미', '이영미', '문천옥', '김영숙') then 'paid' else 'unpaid' end,
       case when m.name in ('최영미', '이영미', '문천옥', '김영숙') then '초기 시드' else '' end,
       '미니앱 4층 연습실 2027-01 납부 현황 이관'
  from public.members m
 where m.kind = 'lesson'
   and m.is_room_member = true
   and m.name in ('최영미', '이영미', '문천옥', '김영숙', '강혜영', '임진숙')
on conflict (member_id, month) do nothing;

-- ═════════════════════════════════════════════════════════════
-- 시드 ④  2026-12 4층 연습실 예약 3건 (미니앱 예약 기록 이관)
--   같은 날·방·시작 시각 예약이 이미 있으면 다시 넣지 않습니다.
--   (전화번호는 회원 행의 phone 을 그대로 복사 — 공개 파일에 번호를 적지 않음)
-- ═════════════════════════════════════════════════════════════
insert into public.practice_room_bookings
  (booking_date, start_min, end_min, room, member_id, booker_name, phone, amount, pay_status, pay_method, status, memo)
select date '2026-12-23', 840, 960, 'r1', m.id, m.name, coalesce(m.phone, ''), 0, 'member', '월회원', 'completed', '미니앱 4층 연습실 예약 이관'
  from public.members m
 where m.kind = 'lesson' and m.name = '강혜영' and m.is_room_member = true
   and not exists (
     select 1 from public.practice_room_bookings b
      where b.booking_date = date '2026-12-23' and b.room = 'r1' and b.start_min = 840 and b.end_min = 960
   )
 limit 1;

insert into public.practice_room_bookings
  (booking_date, start_min, end_min, room, member_id, booker_name, phone, amount, pay_status, pay_method, status, memo)
select date '2026-12-24', 840, 960, 'r1', m.id, m.name, coalesce(m.phone, ''), 0, 'member', '월회원', 'completed', '미니앱 4층 연습실 예약 이관'
  from public.members m
 where m.kind = 'lesson' and m.name = '강혜영' and m.is_room_member = true
   and not exists (
     select 1 from public.practice_room_bookings b
      where b.booking_date = date '2026-12-24' and b.room = 'r1' and b.start_min = 840 and b.end_min = 960
   )
 limit 1;

insert into public.practice_room_bookings
  (booking_date, start_min, end_min, room, member_id, booker_name, phone, amount, pay_status, pay_method, status, memo)
select date '2026-12-25', 900, 1020, 'r1', m.id, m.name, coalesce(m.phone, ''), 0, 'member', '월회원', 'completed', '미니앱 4층 연습실 예약 이관'
  from public.members m
 where m.kind = 'lesson' and m.name = '문천옥' and m.is_room_member = true
   and not exists (
     select 1 from public.practice_room_bookings b
      where b.booking_date = date '2026-12-25' and b.room = 'r1' and b.start_min = 900 and b.end_min = 1020
   )
 limit 1;

-- ═════════════════════════════════════════════════════════════
-- 적용 후 확인용 (SQL Editor에서 그대로 실행해 확인)
-- ═════════════════════════════════════════════════════════════
-- select name, phone, is_room_member, room_fee, room_start_date, room_end_date
--   from public.members order by is_room_member desc, name;
-- select m.name, p.month, p.status, p.amount, public.jd_is_score_active(m.id, p.month) as is_score_active
--   from public.practice_room_payments p join public.members m on m.id = p.member_id
--  order by p.month, m.name;
-- select booking_date, room, start_min, end_min, booker_name, pay_status, status
--   from public.practice_room_bookings order by booking_date, start_min;

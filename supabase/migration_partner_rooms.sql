-- ═══════════════════════════════════════════════════════════════════════════
-- JDrum 관리자 · 협력사 — 3단계: 협력사별 연습실 방 구축 & 예약 관리 마이그레이션
--
--   기존 supabase/schema.sql → supabase/migration_practice_room.sql 을 실행한 뒤
--   이 파일(supabase/migration_partner_rooms.sql)을 한 번 더 실행합니다.
--   · 여러 번 실행해도 안전(idempotent)하고, 기존 데이터(본점 4층 연습실 월회원 6명·
--     2027-01 납부·2026-12 예약 3건, 협력사·회원·청구 등)는 그대로 보존합니다.
--
--   · 만드는 것
--       1) practice_rooms — 협력사별(또는 본점) 연습실 방
--            partner_id null = 본점 4층 / 값 있음 = 해당 협력사(동호회·학원·제휴 강사)
--            name · room_type(개인/레슨/합주) · capacity · equipment_note ·
--            open_time · close_time · is_active · sort_order
--       2) practice_room_bookings 확장
--            room_id (FK → practice_rooms.id, on delete cascade)
--            partner_id (FK → partners.id, on delete cascade)
--            room 텍스트 제약 완화 — 본점은 기존 r1·r2·r3·pad·vocal 코드 유지,
--            협력사 예약은 room = room_id::text 로 저장
--       3) 본점 4층 기본 방 5개 시드(고정 UUID) + 기존 예약 3건을 본점 1번방/기본 방으로 자동 매핑
--       4) RLS
--            owner(본사 메인)      : 모든 협력사 방·예약 조회/관리
--            sub_admin(서브)       : 전체 조회 · 본점(partner_id null) 방·예약만 관리
--            partner_admin / instructor_admin(협력사·제휴 강사):
--                                    자기 partner_id 소속 방·예약만 조회/등록/수정/삭제
--            (본점 4층 기존 규칙 유지 — 서브 예약 삭제는 owner만)
--       5) 보호 트리거(jd_guard_room_booking) 갱신 — 방(room_id) 기준 겹침 방지,
--          방의 partner_id 자동 채움, 협력사는 자기 협력사 방만 예약 가능
--       6) 감사 로그 트리거(practice_rooms)
--
--   실행 순서 (Supabase 대시보드 → SQL Editor → New query → 붙여넣기 → Run):
--       1) supabase/schema.sql                       (이미 실행됨)
--       2) supabase/migration_practice_room.sql      (이미 실행됨)
--       3) supabase/migration_partner_rooms.sql      ← 이 파일
--       4) supabase/_private_contacts.sql            (로컬 전용 · 전화번호, 이미 실행됨)
-- ═══════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────
-- 1) practice_rooms — 협력사별 연습실 방
--    · partner_id is null → 본점(JDrum 연습실 4층) 방
--    · partner_id 값 있음 → 해당 협력사(동호회·학원·제휴 강사)가 직접 구축한 방
--    · room_type : 개인 / 레슨 / 합주
--    · open_time · close_time : 'HH:MM' (24시간제)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.practice_rooms (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid references public.partners(id) on delete cascade,
  name text not null check (char_length(btrim(name)) > 0),
  room_type text not null default '개인' check (room_type in ('개인', '레슨', '합주')),
  capacity integer not null default 1 check (capacity >= 1 and capacity <= 200),
  equipment_note text not null default '',
  open_time text not null default '09:00' check (open_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  close_time text not null default '22:00' check (close_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.practice_rooms is '연습실 방 — partner_id null=본점 4층 / 값 있음=협력사별 방(개인·레슨·합주)';
comment on column public.practice_rooms.partner_id is '소속 협력사 id (null = 본점 4층)';
comment on column public.practice_rooms.room_type is '방 유형: 개인 / 레슨 / 합주';
comment on column public.practice_rooms.is_active is '운영 여부 (false = 비활성 — 새 예약 선택에서 제외)';

create index if not exists idx_practice_rooms_partner on public.practice_rooms (partner_id, sort_order);
create index if not exists idx_practice_rooms_active on public.practice_rooms (is_active) where is_active;

-- ─────────────────────────────────────────────────────────────
-- 2) practice_room_bookings — room_id · partner_id 확장
-- ─────────────────────────────────────────────────────────────
alter table public.practice_room_bookings add column if not exists room_id uuid;
alter table public.practice_room_bookings add column if not exists partner_id uuid;

comment on column public.practice_room_bookings.room_id is 'practice_rooms.id — 방 FK (null 이면 기존 room 코드만 사용)';
comment on column public.practice_room_bookings.partner_id is '소속 협력사 id (null = 본점 4층 예약)';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'practice_room_bookings_room_id_fkey') then
    alter table public.practice_room_bookings
      add constraint practice_room_bookings_room_id_fkey
      foreign key (room_id) references public.practice_rooms(id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'practice_room_bookings_partner_id_fkey') then
    alter table public.practice_room_bookings
      add constraint practice_room_bookings_partner_id_fkey
      foreign key (partner_id) references public.partners(id) on delete cascade;
  end if;
end $$;

-- 기존 room 텍스트 check(r1·r2·r3·pad·vocal)를 완화 — 협력사 방은 room = room_id::text 로 저장합니다.
alter table public.practice_room_bookings drop constraint if exists practice_room_bookings_room_check;
alter table public.practice_room_bookings add constraint practice_room_bookings_room_check check (char_length(btrim(room)) > 0);

create index if not exists idx_pr_bookings_room_id on public.practice_room_bookings (room_id, booking_date, start_min);
create index if not exists idx_pr_bookings_partner on public.practice_room_bookings (partner_id, booking_date, start_min);

-- ─────────────────────────────────────────────────────────────
-- 3) 본점 4층 기본 방 5개 시드 (고정 UUID — 여러 번 실행해도 중복 없음)
--    기존 앱의 방 코드 r1·r2·r3·pad·vocal 과 1:1 대응
-- ─────────────────────────────────────────────────────────────
insert into public.practice_rooms
  (id, partner_id, name, room_type, capacity, equipment_note, open_time, close_time, is_active, sort_order)
values
  ('a0000000-0000-4000-8000-000000000001', null, '1번 방 (드럼)', '개인', 1, '드럼 세트 · 메트로놈', '09:00', '22:00', true, 1),
  ('a0000000-0000-4000-8000-000000000002', null, '2번 방 (드럼)', '개인', 1, '드럼 세트 · 메트로놈', '09:00', '22:00', true, 2),
  ('a0000000-0000-4000-8000-000000000003', null, '3번 방 (드럼)', '개인', 1, '드럼 세트 · 메트로놈', '09:00', '22:00', true, 3),
  ('a0000000-0000-4000-8000-000000000004', null, '패드 연습실', '개인', 2, '전자드럼 패드 2대', '09:00', '22:00', true, 4),
  ('a0000000-0000-4000-8000-000000000005', null, '보컬·색소폰 연습실', '개인', 2, '마이크 · 앰프', '09:00', '22:00', true, 5)
on conflict (id) do nothing;

-- ─────────────────────────────────────────────────────────────
-- 4) 기존 본점 4층 예약(2026-12 예약 3건 등) → 본점 기본 방으로 자동 매핑
--    room 코드(r1·r2·r3·pad·vocal)는 그대로 두고 room_id·partner_id 만 채웁니다.
-- ─────────────────────────────────────────────────────────────
update public.practice_room_bookings b
   set room_id = case b.room
                   when 'r1' then 'a0000000-0000-4000-8000-000000000001'::uuid
                   when 'r2' then 'a0000000-0000-4000-8000-000000000002'::uuid
                   when 'r3' then 'a0000000-0000-4000-8000-000000000003'::uuid
                   when 'pad' then 'a0000000-0000-4000-8000-000000000004'::uuid
                   when 'vocal' then 'a0000000-0000-4000-8000-000000000005'::uuid
                 end,
       partner_id = null
 where b.room_id is null
   and b.partner_id is null
   and b.room in ('r1', 'r2', 'r3', 'pad', 'vocal');

-- ─────────────────────────────────────────────────────────────
-- 5) RLS — practice_rooms
--    · 조회     : staff(owner·sub_admin) 전체 / 협력사 담당은 자기 partner_id 방만
--    · 등록·수정·삭제 : owner 전체 / staff 는 본점(partner_id null) 방만 /
--                       협력사 담당은 자기 partner_id 방만
-- ─────────────────────────────────────────────────────────────
alter table public.practice_rooms enable row level security;

drop policy if exists prm_select on public.practice_rooms;
create policy prm_select on public.practice_rooms for select to authenticated
  using (
    public.jd_is_staff()
    or (partner_id is not null and partner_id = public.jd_current_partner())
  );

drop policy if exists prm_insert on public.practice_rooms;
create policy prm_insert on public.practice_rooms for insert to authenticated
  with check (
    public.jd_is_owner()
    or (partner_id is not null and partner_id = public.jd_current_partner())
    or (public.jd_is_staff() and partner_id is null)
  );

drop policy if exists prm_update on public.practice_rooms;
create policy prm_update on public.practice_rooms for update to authenticated
  using (
    public.jd_is_owner()
    or (partner_id is not null and partner_id = public.jd_current_partner())
    or (public.jd_is_staff() and partner_id is null)
  )
  with check (
    public.jd_is_owner()
    or (partner_id is not null and partner_id = public.jd_current_partner())
    or (public.jd_is_staff() and partner_id is null)
  );

drop policy if exists prm_delete on public.practice_rooms;
create policy prm_delete on public.practice_rooms for delete to authenticated
  using (
    public.jd_is_owner()
    or (partner_id is not null and partner_id = public.jd_current_partner())
    or (public.jd_is_staff() and partner_id is null)
  );

-- ─────────────────────────────────────────────────────────────
-- 6) RLS — practice_room_bookings (기존 정책을 협력사 범위까지 확장해 교체)
--    · 조회·등록·수정 : staff 전체 + 자기 partner_id 예약만(협력사 담당)
--    · 삭제           : owner 전체 · 협력사 담당은 자기 partner_id 예약만
--                       (본점 4층 예약 삭제는 기존처럼 owner만 — 서브는 상태 '취소')
-- ─────────────────────────────────────────────────────────────
drop policy if exists prb_select on public.practice_room_bookings;
create policy prb_select on public.practice_room_bookings for select to authenticated
  using (
    public.jd_is_staff()
    or (partner_id is not null and partner_id = public.jd_current_partner())
  );

drop policy if exists prb_insert on public.practice_room_bookings;
create policy prb_insert on public.practice_room_bookings for insert to authenticated
  with check (
    public.jd_is_owner()
    or (public.jd_is_staff() and partner_id is null)
    or (partner_id is not null and partner_id = public.jd_current_partner())
  );

drop policy if exists prb_update on public.practice_room_bookings;
create policy prb_update on public.practice_room_bookings for update to authenticated
  using (
    public.jd_is_owner()
    or (partner_id is not null and partner_id = public.jd_current_partner())
    or (public.jd_is_staff() and partner_id is null)
  )
  with check (
    public.jd_is_owner()
    or (public.jd_is_staff() and partner_id is null)
    or (partner_id is not null and partner_id = public.jd_current_partner())
  );

drop policy if exists prb_delete on public.practice_room_bookings;
create policy prb_delete on public.practice_room_bookings for delete to authenticated
  using (
    public.jd_is_owner()
    or (partner_id is not null and partner_id = public.jd_current_partner())
  );

-- ─────────────────────────────────────────────────────────────
-- 7) 테이블 권한 (GRANT) — 로그인 사용자(authenticated)에게만, anon 회수
-- ─────────────────────────────────────────────────────────────
grant select, insert, update, delete on public.practice_rooms to authenticated;
revoke all on public.practice_rooms from anon;

-- ─────────────────────────────────────────────────────────────
-- 8) 보호 트리거 갱신 — 방(room_id) 기준 겹침 방지 + 소속 자동 채움
--    · room_id 가 있으면 그 방의 partner_id 로 new.partner_id 를 채웁니다.
--      (협력사 방이면 room = room_id::text 로도 맞춰 둡니다 — 본점 r1 코드는 유지)
--    · 협력사 담당자는 자기 협력사 방만, 직원은 본점 예약만 등록·이동할 수 있습니다.
--    · 같은 날 · 같은 방(room_id 또는 room 코드) · 겹치는 시간의 취소되지 않은 예약 거부
-- ─────────────────────────────────────────────────────────────
create or replace function public.jd_guard_room_booking()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_name text;
  v_conflict record;
  v_room_partner uuid;
  v_room_found boolean := false;
begin
  if new.member_id is not null and coalesce(new.booker_name, '') = '' then
    select m.name into v_name from public.members m where m.id = new.member_id;
    if v_name is not null then
      new.booker_name := v_name;
    end if;
  end if;

  if new.room_id is not null then
    select r.partner_id into v_room_partner from public.practice_rooms r where r.id = new.room_id;
    v_room_found := found;
    if not v_room_found then
      raise exception '연습실 방을 찾을 수 없습니다.';
    end if;
    new.partner_id := v_room_partner;
    if new.partner_id is not null then
      new.room := new.room_id::text;
    end if;
  end if;

  if new.partner_id is not null then
    if not public.jd_is_staff() and new.partner_id is distinct from public.jd_current_partner() then
      raise exception '자기 협력사 연습실 방만 예약할 수 있습니다.';
    end if;
  else
    if not public.jd_is_staff() then
      raise exception '본점 연습실 예약은 본사 관리자만 등록할 수 있습니다.';
    end if;
  end if;

  if new.status <> 'cancelled' then
    select b.booker_name, b.start_min, b.end_min into v_conflict
      from public.practice_room_bookings b
     where b.booking_date = new.booking_date
       and b.partner_id is not distinct from new.partner_id
       and (case when b.room_id is not null then b.room_id::text else b.room end)
         = (case when new.room_id is not null then new.room_id::text else new.room end)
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

-- updated_at 자동 갱신 (practice_rooms)
create or replace function public.jd_touch_practice_room()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_touch_practice_room on public.practice_rooms;
create trigger trg_touch_practice_room before update on public.practice_rooms
  for each row execute function public.jd_touch_practice_room();

-- ─────────────────────────────────────────────────────────────
-- 9) 감사 로그 트리거 — 기존 jd_audit_trigger() 재사용
-- ─────────────────────────────────────────────────────────────
drop trigger if exists trg_audit_practice_rooms on public.practice_rooms;
create trigger trg_audit_practice_rooms after insert or update or delete on public.practice_rooms
  for each row execute function public.jd_audit_trigger();

-- ═════════════════════════════════════════════════════════════
-- 적용 후 확인용 (SQL Editor에서 그대로 실행해 확인)
-- ═════════════════════════════════════════════════════════════
-- 1) 방 목록 — 본점 5개(partner_id null) + 협력사가 만든 방
-- select coalesce(p.name, '본점 4층') as owner_name, r.name, r.room_type, r.capacity, r.is_active, r.sort_order
--   from public.practice_rooms r left join public.partners p on p.id = r.partner_id
--  order by r.partner_id nulls first, r.sort_order, r.name;
-- 2) 기존 예약 3건이 본점 1번 방으로 매핑됐는지 (room_id not null, partner_id null)
-- select booking_date, room, room_id, partner_id, booker_name, status
--   from public.practice_room_bookings order by booking_date, start_min;
-- 3) 기존 데이터 보존 확인 (변화 없어야 함)
-- select name, type from public.partners order by name;          -- K드럼 동호회 · 용석원드럼
-- select name, fee from public.partner_members;                   -- 석원제자1 200000
-- select count(*) from public.members where is_room_member;       -- 6
-- select count(*) from public.practice_room_payments where month = '2027-01';  -- 6

-- ═════════════════════════════════════════════════════════════
-- migration_partner_rooms.sql 적용 후 확인용 (읽기 전용 — 데이터를 바꾸지 않습니다)
--   Supabase SQL Editor에서 실행해 아래 4개 결과를 확인합니다.
-- ═════════════════════════════════════════════════════════════

-- 1) 방 목록 — 본점 5개(partner_id null) + 협력사가 만든 방
select '1_rooms' as check, coalesce(p.name, '본점 4층') as owner_name, r.name, r.room_type, r.capacity, r.is_active, r.sort_order
  from public.practice_rooms r left join public.partners p on p.id = r.partner_id
 order by r.partner_id nulls first, r.sort_order, r.name;

-- 2) 기존 본점 예약 → 본점 기본 방 자동 매핑 (room_id not null, partner_id null)
select '2_hq_bookings' as check, booking_date, room, room_id, partner_id, booker_name, status
  from public.practice_room_bookings
 order by booking_date, start_min;

-- 3) 협력사별 방 수 (적용 직후에는 협력사 방 0개 — 각 협력사가 [연습실·방 관리]에서 추가)
select '3_partner_rooms' as check, p.name, count(r.id) as room_count
  from public.partners p left join public.practice_rooms r on r.partner_id = p.id
 group by p.name order by p.name;

-- 4) 기존 데이터 보존 확인
select '4_preserved' as check,
       (select count(*) from public.partners) as partners,
       (select count(*) from public.partner_members) as partner_members,
       (select count(*) from public.members where is_room_member) as room_members,
       (select count(*) from public.practice_room_payments where month = '2027-01') as room_payments_2027_01,
       (select count(*) from public.payments where month = '2027-01') as payments_2027_01;

-- 5) RLS 정책 확인 (practice_rooms · practice_room_bookings)
select '5_policies' as check, tablename, policyname, cmd
  from pg_policies
 where schemaname = 'public' and tablename in ('practice_rooms', 'practice_room_bookings')
 order by tablename, policyname;

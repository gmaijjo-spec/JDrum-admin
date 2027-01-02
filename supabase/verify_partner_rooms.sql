-- ═════════════════════════════════════════════════════════════
-- migration_partner_rooms.sql 적용 후 확인용 (읽기 전용 — 데이터를 바꾸지 않습니다)
--   Supabase SQL Editor에서 실행해 결과 4줄(1_rooms · 2_bookings · 3_partner_rooms · 4_preserved)을 확인합니다.
-- ═════════════════════════════════════════════════════════════
with rooms as (
  select coalesce(p.name, '본점 4층') as owner_name, r.name, r.room_type, r.capacity, r.is_active, r.sort_order, r.partner_id
    from public.practice_rooms r left join public.partners p on p.id = r.partner_id
), bk as (
  select booking_date, room, room_id, partner_id, booker_name, status, start_min
    from public.practice_room_bookings
)
select '1_rooms' as check,
       (select json_agg(json_build_object('owner', owner_name, 'name', name, 'type', room_type, 'cap', capacity, 'active', is_active, 'order', sort_order)
                        order by partner_id nulls first, sort_order, name)::text from rooms) as result
union all
select '2_bookings',
       (select json_agg(json_build_object('date', booking_date, 'room', room, 'room_id', room_id, 'partner_id', partner_id, 'booker', booker_name, 'status', status)
                        order by booking_date, start_min)::text from bk)
union all
select '3_partner_rooms',
       (select json_agg(json_build_object('partner', name, 'rooms', room_count) order by name)::text
          from (select p.name, count(r.id) as room_count
                  from public.partners p left join public.practice_rooms r on r.partner_id = p.id
                 group by p.name) t)
union all
select '4_preserved',
       json_build_object(
         'partners', (select count(*) from public.partners),
         'partner_members', (select count(*) from public.partner_members),
         'room_members', (select count(*) from public.members where is_room_member),
         'room_payments_2027_01', (select count(*) from public.practice_room_payments where month = '2027-01'),
         'payments_2027_01', (select count(*) from public.payments where month = '2027-01')
       )::text;

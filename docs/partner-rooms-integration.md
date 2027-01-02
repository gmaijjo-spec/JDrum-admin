# 협력사별 연습실 방 구축 & 예약 (3단계) — 적용 체크리스트

협력사 회장님(`partner_admin`)·제휴 강사(`instructor_admin`)가 **자기 연습실 방을 직접 만들고(방 구축) 연습생 예약을 관리**하는 기능입니다.
기존 `schema.sql`(1단계)·`migration_practice_room.sql`(2단계 · 본점 4층 연습실)은 그대로 두고, 그 위에 **협력사별 방·예약**을 추가합니다.

- **공개 마이그레이션(저장소에 포함)**: [`supabase/migration_partner_rooms.sql`](../supabase/migration_partner_rooms.sql) — 여러 번 실행해도 안전(idempotent)

---

## 1. 실행 순서 (Supabase 대시보드 → SQL Editor → New query → 붙여넣기 → Run)

| 순서 | 파일 | 비고 |
| --- | --- | --- |
| 1 | `supabase/schema.sql` | 이미 실행됨(건너뜀) |
| 2 | `supabase/migration_practice_room.sql` | 이미 실행됨(건너뜀) |
| 3 | **`supabase/migration_partner_rooms.sql`** | 이번에 새로 실행 |
| 4 | `supabase/_private_contacts.sql` | 로컬 전용(전화번호) · 이미 실행됨 |

> 웹앱은 이 마이그레이션 전에도 그대로 동작합니다. 연습실 테이블이 아직 없으면 **4층 연습실 탭·협력사 연습실·방 관리 탭에만** `실행 필요` 안내가 뜨고, 실행 후 새로고침하면 사라집니다.

---

## 2. `migration_partner_rooms.sql`이 만드는 것

1. **`practice_rooms` 테이블** — 협력사별(또는 본점) 연습실 방
   - `id` · `partner_id`(null = 본점 4층, 값 있음 = 해당 협력사) · `name` · `room_type`(`개인`/`레슨`/`합주`) · `capacity` · `equipment_note` · `open_time` · `close_time` · `is_active` · `sort_order` · `created_at` · `updated_at`
2. **`practice_room_bookings` 확장**
   - `room_id` (FK → `practice_rooms.id`, `on delete cascade` — 방을 지우면 그 방 예약도 함께 정리)
   - `partner_id` (FK → `partners.id`, `on delete cascade`)
   - `room` 텍스트 check(`r1·r2·r3·pad·vocal`) 완화 — 본점은 기존 코드 유지, 협력사 예약은 `room = room_id::text`
3. **본점 4층 기본 방 5개 시드(고정 UUID `a0000000-…-0001~0005`)**
   - 1번 방 (드럼) · 2번 방 (드럼) · 3번 방 (드럼) · 패드 연습실 · 보컬·색소폰 연습실
   - 기존 본점 4층 예약(2026-12 예약 3건 등)은 `room_id`·`partner_id`만 자동 매핑 — 내용·`room` 코드 그대로, 월회원 6명·납부·기존 협력사/회원 데이터는 건드리지 않습니다.
4. **RLS (서버 강제)**

   | 역할 | 방(`practice_rooms`) | 예약(`practice_room_bookings`) |
   | --- | --- | --- |
   | `owner` 메인 관리자 | 전체 조회·등록·수정·삭제 | 전체 조회·등록·수정·삭제 |
   | `sub_admin` 서브 관리자 | 전체 조회 · **본점(partner_id null) 방만** 관리 | 전체 조회 · 본점 예약 등록·수정(삭제는 owner만, 기존 규칙 유지) |
   | `partner_admin` 협력사 회장 | **자기 `partner_id` 방만** 조회·등록·수정·삭제 | **자기 `partner_id` 예약만** 조회·등록·수정·삭제 |
   | `instructor_admin` 제휴 강사 | **자기 `partner_id` 방만** 조회·등록·수정·삭제 | **자기 `partner_id` 예약만** 조회·등록·수정·삭제 |

5. **보호 트리거(`jd_guard_room_booking`) 갱신**
   - `room_id`가 있으면 그 방의 `partner_id` 자동 채움 · 협력사 담당은 자기 협력사 방만 예약 가능(아니면 거부)
   - 같은 날 · 같은 방(room_id/room 코드) · 겹치는 시간 · 취소되지 않은 예약 거부
   - `practice_rooms` `updated_at` 자동 갱신, 감사 로그 트리거(`audit_logs`) 추가
6. **GRANT** — `authenticated`에만, `anon` 회수

---

## 3. 적용 후 확인 (SQL Editor)

```sql
-- 1) 방 목록: 본점 5개(partner_id null) + 협력사가 만든 방
select coalesce(p.name, '본점 4층') as owner_name, r.name, r.room_type, r.capacity, r.is_active, r.sort_order
  from public.practice_rooms r left join public.partners p on p.id = r.partner_id
 order by r.partner_id nulls first, r.sort_order, r.name;
-- 기대(적용 직후): 본점 4층 5개만, 협력사 방은 0개부터 시작

-- 2) 기존 예약이 본점 1번 방 등으로 자동 매핑됐는지 (room_id not null · partner_id null)
select booking_date, room, room_id, partner_id, booker_name, status
  from public.practice_room_bookings order by booking_date, start_min;
-- 기대: 기존 2026-12 예약 3건(r1) → room_id = a0000000-0000-4000-8000-000000000001, partner_id null

-- 3) 기존 데이터 보존 확인 (변화 없어야 함)
select name, type from public.partners order by name;          -- K드럼 동호회 · 용석원드럼
select name, fee from public.partner_members;                   -- 석원제자1 200000
select count(*) from public.members where is_room_member;       -- 6
select count(*) from public.practice_room_payments where month = '2027-01';  -- 6
```

### 라이브 화면 확인

1. **협력사 회장(`partner_admin`)·제휴 강사(`instructor_admin`) 로그인** → 하단 **`연습실·방 관리`** 탭
   - `🥁 연습실·방 관리` · 내 연습실 방(추가·수정·비활성/활성·삭제) · 연습생 예약(날짜·방 필터·추가·수정·취소/삭제)
2. **메인 관리자(`owner`)** → `4층 연습실` 탭 → 맨 위 **협력사 필터**(`본점 4층 / 전체 / 각 협력사`)
   - `전체`: 협력사별 방 수·오늘 예약 한눈에 보기 → 카드의 `방·예약 관리 ›`로 그 협력사 방·예약 대리 관리
   - `본점 4층`: 기존 월회원·회비·악보 권한·예약 화면 그대로 + 아래 `협력사 연습실 현황` 카드
3. **서브 관리자(`sub_admin`)**: 전체 현황 보기 전용(협력사 방·예약 추가·수정·삭제 버튼 없음)

> 협력사 담당 계정은 `profiles.role = 'partner_admin'`(또는 `instructor_admin`) + `partner_id`가 그 협력사 `partners.id`로 지정돼 있어야 자기 방·예약이 보입니다.

---

## 4. 라이브 적용 확인 (2027-01-02 · Supabase `nsmyphrgrxmpgsedvwvm` / Jdrum)

- SQL Editor에서 `migration_partner_rooms.sql` 실행 → **Success. No rows returned**.
- `verify_partner_rooms.sql` 결과:
  - `1_rooms` — 본점 4층(`partner_id null`) 기본 방 5개: 1번 방 (드럼) · 2번 방 (드럼) · 3번 방 (드럼) · 패드 연습실 · 보컬·색소폰 연습실 (모두 `is_active true`)
  - `2_bookings` — 기존 본점 예약 3건(2026-12-23·24 강혜영, 2026-12-25 문천옥, `room r1`) → `room_id a0000000-0000-4000-8000-000000000001` · `partner_id null` 로 자동 매핑, `room` 코드·내용 그대로
  - `3_partner_rooms` — 적용 직후 협력사 방은 0개(`K드럼 동호회 0`, `용석원드럼 0`) — 각 협력사가 `[연습실·방 관리]`에서 직접 추가
  - `4_preserved` — partners 2 · partner_members 1 · room_members 7 · room_payments 2027-01 7건 · payments 2027-01 4건 그대로(마이그레이션이 기존 데이터를 건드리지 않음)
  - 정책 11개(`practice_rooms` prm_select/insert/update/delete · `practice_room_bookings` prb_select/insert/update/delete + 기존 prb_member_*)
- 비로그인(anon) REST 조회 → `42501 permission denied for table practice_rooms` (anon 권한 회수 확인)
- 라이브 QA — `qa_live.py` 17/17 · `qa_live_demo.py` 18/18 · `qa_live_back_nav.py` 12/12 PASS

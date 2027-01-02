# 4층 연습실 ↔ Supabase 통합 (2단계) — 적용 체크리스트

재오 님이 고른 **「2단계: Supabase 한 DB로 통합 (예약·납부·악보 권한 자동 연동)」** 결과물입니다.
기존 `JDrum-admin` 8개 테이블(`schema.sql`)은 그대로 두고, 그 위에 4층 연습실 테이블·컬럼·권한·시드를 **추가**합니다.

- **공개 마이그레이션(저장소에 포함)**: [`supabase/migration_practice_room.sql`](../supabase/migration_practice_room.sql)
- **비공개 연락처(로컬 전용 · git 제외)**: `supabase/_private_contacts.sql` — 월회원 6명 전화번호. `.gitignore`에 들어 있어 공개 저장소에는 올라가지 않습니다.

---

## 1. 실행 순서 (Supabase 대시보드 → SQL Editor → New query → 붙여넣기 → Run)

| 순서 | 파일 | 비고 |
| --- | --- | --- |
| 1 | `supabase/schema.sql` | 이미 실행됨(건너뜀). 여러 번 실행해도 안전 |
| 2 | **`supabase/migration_practice_room.sql`** | 이번에 새로 실행. 여러 번 실행해도 안전 |
| 3 | **`supabase/_private_contacts.sql`** | 로컬 파일(공개 저장소에 없음). 회원 6명 전화번호 + 이관 예약 3건 전화번호 |

> `JDrum-admin` 웹은 마이그레이션 전에도 그대로 동작합니다. 연습실 테이블이 아직 없으면 **4층 연습실 탭에만** `migration_practice_room.sql 실행 필요` 안내가 뜨고, 실행 후 새로고침하면 사라집니다.

---

## 2. `migration_practice_room.sql`이 만드는 것

1. **`members` 컬럼 추가** — `is_room_member boolean default false`, `room_fee integer default 100000`, `room_start_date date`, `room_end_date date`
2. **`practice_room_bookings`** — 4층 연습실 예약
   - `booking_date` · `start_min`/`end_min`(자정부터 지난 분, 840=14:00) · `room`(`r1`·`r2`·`r3`·`pad`·`vocal`)
   - `member_id`(월회원 연결, 회원 삭제 시 null) · `booker_name` · `phone` · `amount` · `pay_status`(`member`/`paid`/`unpaid`) · `pay_method` · `status`(`reserved`/`completed`/`cancelled`) · `memo`
3. **`practice_room_payments`** — 월별 회비 납부 (`member_id`+`month` 유니크, `amount`, `status` `paid`/`unpaid`, `paid_at`, `confirmed_by`)
4. **악보 이용 권한 자동 판별**
   - 함수 `public.jd_is_score_active(member_id uuid, month text default null)` — 4층 연습실 월회원 + 활동 중 + 그 달 `paid`이면 `true`
   - 뷰 `public.v_practice_room_score_access` (회원·월·납부 상태·`is_score_active`)
   - 뷰 `public.v_practice_room_members` (이번 달 기준 월회원 현황·`is_score_active`)
5. **RLS**
   - `practice_room_bookings`: 조회·등록·수정 = `owner`·`sub_admin`, 삭제 = `owner`
   - `practice_room_payments`: 조회 = `owner`·`sub_admin`, 완납/미납 쓰기·삭제 = `owner`
6. **GRANT** — `authenticated`에만. `anon`은 회수(비로그인 조회 불가)
7. **트리거** — 감사 로그(`audit_logs`), 완납 시 `paid_at` 기록, 같은 날·같은 방 겹치는 예약 차단
8. **시드**
   - `강해영` → `강혜영` 표기 정정 (재오 님 확정: 4층 연습실 표기는 `강혜영`, `강해영`은 오기)
   - 월회원 6명: `최영미`·`이영미`·`문천옥`·`김영숙`(2027-01-01~2027-01-31) · `강혜영`·`임진숙`(2026-12-01~2026-12-31)
   - `2027-01` 납부: **완납 4명** `최영미`·`이영미`·`문천옥`·`김영숙` (각 100,000원, `paid`) / **미납 2명** `강혜영`·`임진숙` (`unpaid`)
   - 2026-12 예약 3건 이관: 12-23 14:00~16:00 `r1` 강혜영 · 12-24 14:00~16:00 `r1` 강혜영 · 12-25 15:00~17:00 `r1` 문천옥
   - 기존 `용석원드럼`·`석원제자1`·`K드럼 동호회`·`정제상`·`정재오` 및 다른 레슨회원은 건드리지 않음

---

## 3. 적용 후 체크리스트

### A. SQL Editor 확인

```sql
-- 1) 회원 6명 + 기존 회원 보존 확인 (총 6명 is_room_member=true, 강해영 0건 · 강혜영 1건)
select name, phone, kind, is_room_member, room_fee, room_start_date, room_end_date
  from public.members order by is_room_member desc, name;
select count(*) as kanghae_typo from public.members where name = '강해영';   -- 0 이어야 함
select count(*) as kanghye from public.members where name = '강혜영';        -- 1 이어야 함

-- 2) 2027-01 납부 현황: 완납 4 / 미납 2, jd_is_score_active가 완납만 true
select m.name, p.month, p.status, p.amount, public.jd_is_score_active(m.id, p.month) as is_score_active
  from public.practice_room_payments p join public.members m on m.id = p.member_id
 order by p.month, m.name;
-- 기대: 최영미·이영미·문천옥·김영숙 = paid / true,  강혜영·임진숙 = unpaid / false

-- 3) 예약 3건 이관 확인
select booking_date, room, start_min, end_min, booker_name, phone, pay_status, status
  from public.practice_room_bookings order by booking_date, start_min;

-- 4) 기존 데이터 보존 확인
select name, type from public.partners order by name;             -- K드럼 동호회 · 용석원드럼
select name, fee from public.partner_members;                      -- 석원제자1 200000
select name, kind from public.members where kind = 'personal';    -- 정제상 · 정재오
select count(*) from public.payments where month = '2027-01';      -- 4건 그대로
```

### B. 라이브 화면 확인 (https://gmaijjo-spec.github.io/JDrum-admin/ → 메인 관리자 로그인)

1. **요약** 탭 새로고침 →
   - 예상 매출이 기존 `144,000원` + `600,000원` = **`744,000원`** (개인 14,000 · 동호회 30,000 · 제휴 강사 임대 100,000 · **4층 연습실 월회원 600,000**)
   - 항목별 `4층 연습실 월회원 · 완납 4/6명 · 악보권한 활성 4명 · 600,000원`
   - 입금 완료 **400,000원 (4건)** / 미입금 대기 **344,000원 (6건)** — 미입금 목록에 `강혜영`·`임진숙` 100,000원(완납 처리 버튼)
2. **4층 연습실** 탭 →
   - `2027년 1월 · 월회원 6명 · 예상 600,000원` / 완납 4명 400,000원 · 미납 2명 200,000원 · 악보 권한 활성 4명
   - `강해영`이 아니라 **`강혜영`**으로 표시, `김영숙` 추가됨
   - 회원 행에 전화번호(3번 파일 실행 시) · `이번 주 n/5회` · 등록 기간 · `악보 권한 활성/중지` 배지
   - `강혜영` 행 `미납 · 완납` 클릭 → **완납 ✓ · 악보 권한 활성** → 요약 입금 완료 500,000원 / 미입금 244,000원으로 즉시 변경
   - 예약: 오늘(2027-01-02) 0건 → `예약 추가` → 월회원 선택 시 이름·연락처 자동 채움, `월회원 90분` 프리셋 → 저장 → 목록·이번 주 사용 횟수 반영
   - 지난 예약 3건은 `날짜`를 `2026-12-23~25`로 옮기면 보임
3. **개인·레슨** 탭 → 레슨회원 6명(월회원 6명, `4층 연습실` 태그), 개인 악보회원 2명(정제상·정재오) 유지
4. **서브 관리자** 계정으로 로그인 → `4층 연습실` 탭에서 회원 금액·완납 체크는 숨김, 예약 등록·수정은 가능
5. **협력사·제휴 강사** 계정 → `4층 연습실` 탭 없음 · DB RLS로 연습실 테이블 조회 불가

---

## 4. 이번 단계에서 건드리지 않은 것

- `JDrum` 본체 웹앱(`work/jdrum-pwa/`) — 회원 로그인·악보 권한 게이트는 **3단계** 범위입니다. 지금은 `jd_is_score_active(member_id, month)` 함수와 `v_practice_room_score_access` 뷰를 3단계에서 바로 쓸 수 있게 준비해 두었습니다.
- 기존 `payments` 테이블(협력사·개인 악보회원 청구) — 4층 연습실 회비는 별도 테이블로 분리해 `jd_sync_payments`와 충돌하지 않습니다.

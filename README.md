# JDrum 관리자 · 협력사 (별도 웹앱)

JDrum 연습실의 **관리자(메인·서브)** 와 **협력사 회장님·제휴 강사**가 앱 설치 없이 일반 브라우저(모바일·PC)에서 바로 사용하는 정적 웹앱입니다.

- **라이브 주소**: https://gmaijjo-spec.github.io/JDrum-admin/
- **JDrum 본체 웹앱**: https://gmaijjo-spec.github.io/JDrum/
- **브랜드 표기**: `JDrum` / `JDrum 연습실` 만 사용합니다.
- **구성**: `index.html` + `app.js` + `styles.css` (빌드 도구 0, 외부 의존 0 — Supabase 모드일 때만 `@supabase/supabase-js` CDN 로드)
- **v1.1 (2단계)** — 상단/하단 탭에 **`4층 연습실`** 추가: 월회원 6명 예약(추가·수정·삭제) · 월별 납부 원탭 체크(완납 ↔ 미납) · 완납 시 **악보 권한(활성/중지)** 자동 연동 · `요약` 탭 예상 매출 즉시 반영. 스키마는 [`supabase/migration_practice_room.sql`](supabase/migration_practice_room.sql) · 적용 체크리스트는 [`docs/practice-room-integration.md`](docs/practice-room-integration.md).
- **v1.3 (3단계)** — **협력사별 연습실 방 구축 & 예약**: 협력사 회장·제휴 강사 화면에 **`🥁 연습실·방 관리`** 탭 추가(내 연습실 방 추가·수정·활성/비활성·삭제, 연습생 예약 추가·수정·취소·삭제, 같은 방 겹침 거부, 방 운영 시간 검증). 본사 관리자 `4층 연습실` 탭에는 **협력사 필터(`본점 4층 / 전체 / 각 협력사`)**와 `전체 연습실 현황`(방 수·오늘 예약) · 협력사 방·예약 대리 관리 추가. 스키마는 [`supabase/migration_partner_rooms.sql`](supabase/migration_partner_rooms.sql)(RLS: 협력사는 자기 `partner_id` 소속 방·예약만 CRUD) · 적용 체크리스트는 [`docs/partner-rooms-integration.md`](docs/partner-rooms-integration.md).

---

## 1. 두 가지 실행 모드

| 모드 | 언제 | 저장 | 로그인 |
| --- | --- | --- | --- |
| **① 실제 Supabase 모드** (기본) | `config.js`에 프로젝트 연결이 들어 있음 | Supabase PostgreSQL | 이메일·비밀번호 + **DB RLS 권한 강제** |
| **② 체험(데모) 모드** | 로그인 화면 아래 `체험(데모) 모드로 둘러보기`를 누른 경우 · Supabase 연결 해제 후 | 브라우저 `localStorage` | 없음 · **4개 역할을 원탭 전환** |

- 이 저장소의 `config.js`에는 재오 님의 Supabase 프로젝트(`nsmyphrgrxmpgsedvwvm`)와 **공개(publishable) 키** `sb_publishable_…`가 들어 있어, 라이브 페이지를 열면 열매 **이메일·비밀번호 로그인 화면**이 뜹니다.
- Supabase에 아직 `schema.sql`을 실행하지 않은 상태라면 로그인 화면에 **`DB 초기화(schema.sql) 실행 필요`** 안내가 함께 뜹니다 → [`docs/supabase-setup-step.md`](docs/supabase-setup-step.md) 1~3번을 한 번 실행하세요.
- 로그인 화면 아래 **`체험(데모) 모드로 둘러보기 (로그인 없이)`**를 누르면 로그인 없이 데모로 열립니다(브라우저에만 기억되며, `설정 → Supabase 연결 → 실제 로그인 모드로 돌아가기`로 되돌아옵니다).
- **데모 바로가기 주소** — **https://gmaijjo-spec.github.io/JDrum-admin/?demo=1** 로 열면 로그인 세션·저장된 연결 설정과 무관하게 실전 DB를 전혀 건드리지 않고 곧바로 체험(데모) 모드로 들어갑니다(`jdrum_admin_demo_force=1` 저장, 주소의 `?demo`는 자동 정리). 데모 화면 맨 위 배너의 **`실제 로그인 모드로 돌아가기`** 버튼 또는 **`?demo=0`** 주소로 언제든 실전 로그인 모드로 돌아옵니다.
- 데모 모드에서는 상단에 **`(데모)`** 배지가 항상 표시되고, 우측 역할 배지(메인 ▾)를 누르면 **메인 관리자 / 서브 관리자 / 협력사 회장님 / 제휴 강사** 4개 역할을 오가며 모든 화면과 권한 분리를 직접 눌러 검증할 수 있습니다.
- 같은 체험 데이터를 역할마다 다르게 봅니다. (예: 협력사 회장님은 자기 곳만, 제휴 강사는 자기 제자와 정산만)
- 데모 데이터는 [설정 → 체험 데이터 초기화]로 처음 상태로 되돌릴 수 있습니다.

---

## 2. 무료 배포 (GitHub Pages)

- 라이브: **https://gmaijjo-spec.github.io/JDrum-admin/**
- 저장소: **https://github.com/gmaijjo-spec/JDrum-admin** (public)
- 빌드 과정이 없습니다. 정적 파일을 그대로 서빙합니다.

브랜치 구성:

| 브랜치 | 용도 |
| --- | --- |
| `main` | 원본 소스 (기준) |
| `gh-pages` | GitHub Pages 배포 브랜치 — `main`과 같은 내용을 유지하면 자동 배포됩니다 |

수정 후 배포:

```bash
git add -A && git commit -m "..."
git push origin main
git push origin main:gh-pages   # Pages가 gh-pages 브랜치 루트를 바라보는 경우
```

- 저장소 **Settings → Pages → Build and deployment** 에서 Source를 `Deploy from a branch` → `main` / `/ (root)` 로 바꾸면 `gh-pages` 동기화 없이 `main` 푸시만으로 배포됩니다.
- 처음 Pages를 켜는 방법: `gh-pages` 브랜치를 푸시하거나, Settings → Pages에서 원하는 브랜치를 선택합니다.
- 배포 후 1~2분 내 `https://gmaijjo-spec.github.io/JDrum-admin/` 이 열립니다.

---

## 3. Supabase 연결 가이드 (첫 실행)

> 이 저장소는 이미 프로젝트 연결(`config.js`)이 들어 있습니다. 첫 1회만 아래를 실행하면 됩니다 — 자세한 순서는 [`docs/supabase-setup-step.md`](docs/supabase-setup-step.md).

1. **프로젝트** — `https://nsmyphrgrxmpgsedvwvm.supabase.co` (Supabase 무료 플랜, `config.js`에 연결됨).
2. **스키마 적용** — 좌측 **SQL Editor → New query** 에 이 저장소의 [`supabase/schema.sql`](supabase/schema.sql) 전체를 붙여넣고 **Run**.
   - 8개 테이블(`profiles`, `pricing_config`, `partners`, `partner_members`, `members`, `payments`, `score_requests`, `audit_logs`)과 RLS 정책 28개, 보호·감사 트리거, `jd_sync_payments()` 함수가 한 번에 만들어집니다.
2-2. **4층 연습실 통합 마이그레이션(2단계)** — 같은 SQL Editor에서 [`supabase/migration_practice_room.sql`](supabase/migration_practice_room.sql) 전체를 실행합니다(여러 번 실행해도 안전).
   - `members`에 `is_room_member`·`room_fee`·`room_start_date`·`room_end_date` 추가, `practice_room_bookings`·`practice_room_payments` 테이블, 악보 권한 함수 `jd_is_score_active(member_id, month)`·뷰 `v_practice_room_score_access`·`v_practice_room_members`, RLS·GRANT·감사 트리거, 월회원 6명·2027-01 납부(완납 4·미납 2)·12월 예약 3건 시드, `강해영`→`강혜영` 표기 정정.
   - 월회원 전화번호는 공개 저장소에 넣지 않습니다 — git에서 제외된 로컬 파일 `supabase/_private_contacts.sql`을 바로 이어서 실행하세요(없어도 전화번호만 빈 채로 동작).
   - 자세한 적용 후 체크리스트: [`docs/practice-room-integration.md`](docs/practice-room-integration.md)
2-3. **협력사별 연습실 방·예약 마이그레이션(3단계)** — 같은 SQL Editor에서 [`supabase/migration_partner_rooms.sql`](supabase/migration_partner_rooms.sql) 전체를 실행합니다(여러 번 실행해도 안전).
   - `practice_rooms` 테이블, `practice_room_bookings`에 `room_id`·`partner_id` 추가, 본점 4층 기본 방 5개 시드(고정 UUID) + 기존 예약 자동 매핑, 협력사 자기 `partner_id` 범위 RLS, 방 기준 겹침 방지 트리거.
   - 자세한 적용 후 체크리스트: [`docs/partner-rooms-integration.md`](docs/partner-rooms-integration.md)
3. **계정 만들기** — **Authentication → Users → Add user** 로 이메일·비밀번호 계정을 만들고, `profiles` 행으로 권한을 지정합니다.
   - 메인 관리자(첫 `owner`) 1줄 SQL:
     ```sql
     insert into public.profiles (id, name, role, active) values ('<USER_UUID>', '정재오', 'owner', true) on conflict (id) do update set name = excluded.name, role = 'owner', active = true;
     ```
   - 서브 관리자: `role = 'sub_admin'`
   - 협력사회장: `role = 'partner_admin'`, `partner_id = <해당 partners 행 id>`
   - 제휴 강사: `role = 'instructor_admin'`, `partner_id = <해당 제휴 강사 partners 행 id>`
4. **공개 키 확인** — **Project Settings → API Keys** 의 `Publishable key`(`sb_publishable_…`) 또는 `anon public` 키. (`service_role`·`sb_secret_` 키는 절대 사용하지 않습니다.)
5. **앱에 연결** — `config.js`의 `window.JDRUM_ADMIN_SUPABASE`에 URL과 공개 키가 들어 있습니다. 다른 프로젝트로 바꾸려면 그 값을 고치거나 **`설정 → Supabase 연결`** 에서 저장하세요.
   - 저장하면 새로고침되며 **이메일·비밀번호 로그인 화면**으로 바뀝니다.
   - 로그인하면 DB RLS로 권한이 강제되는 실제 모드로 동작합니다.
   - `@supabase/supabase-js` v2 최신 CDN은 `sb_publishable_…` 키로 `createClient`·REST(`apikey`/`Authorization: Bearer`)·Auth 로그인 모두 정상 동작합니다(2027-01-02 실측).
6. **체험(데모)으로 보기 / 연결 해제** — 로그인 화면 아래 [체험(데모) 모드로 둘러보기] 또는 `설정 → Supabase 연결 → 연결 해제`. 데모에서 `설정 → Supabase 연결 → 실제 로그인 모드로 돌아가기`로 복귀합니다.

> 메인 관리자로 로그인해 **요약** 탭을 열면 이번 달 `payments`가 자동 생성·갱신됩니다(`jd_sync_payments` RPC). 매달 첫 방문 시 한 번 열어 주세요.

---

## 4. 권한표

| 기능 / 데이터 | 메인 관리자 `owner` | 서브 관리자 `sub_admin` | 협력사 회장님 `partner_admin` | 제휴 강사 `instructor_admin` |
| --- | :---: | :---: | :---: | :---: |
| 탭 구성 | 요약 · 협력사 · 개인·레슨 · **4층 연습실** · 요청 큐 · 설정 | 협력사 · 개인·레슨 · **4층 연습실** · 요청 큐 | 우리 회원 · 이번 달 청구 · **연습실·방 관리** · 요청 큐 | 우리 제자 · 이번 달 정산 · **연습실·방 관리** · 요청 큐 |
| **협력사별 연습실 방 구축** (방 추가·수정·활성/비활성·삭제) | **O** (전체 협력사) | X (전체 현황 보기만) | **O** (자기 협력사 방만) | **O** (자기 협력사 방만) |
| **협력사 연습생 예약** (추가·수정·취소·삭제, 겹침 방지) | **O** (전체 협력사) | X (보기만) | **O** (자기 협력사 예약만) | **O** (자기 협력사 예약만) |
| **4층 연습실 예약** (조회·등록·수정) | **O** | **O** | X | X |
| 4층 연습실 예약 삭제 | **O** | X (상태 ‘취소’로 변경) | X | X |
| 4층 연습실 월회원 · 월 회비 **완납/미납 체크** | **O** | X (완납/미납 상태만 표시 · 금액 숨김) | X | X |
| 4층 연습실 월회원 추가·수정 | **O** | X | X | X |
| 4층 연습실 월회원 **악보 권한(활성/중지) 배지** | **O** | **O** | X | X |
| **요약(총 매출 · 미입금 전체)** | **O** | X | X | X |
| **요금 기준 · 계좌 안내 수정(설정)** | **O** | X | X | X |
| **입금 최종 확정 / 취소** | **O** | X (요청만) | X (요청만) | X (요청만) |
| 협력사 전체 조회 · 등록 · 삭제 | O | 조회 + **연락 메모만** | 자기 곳 1곳만 | 자기 곳 1곳만 |
| 협력사 소속 회원(제자) 등록 · 수정 · 휴회 | O (전체) | O (금액 미노출) | 자기 곳만 | 자기 곳만 |
| 협력사 회원 · 협력사 삭제 | O | X (휴회만) | X (휴회만) | X (휴회만) |
| 개인 악보회원 · 레슨회원 등록 · 수정 | O | O | X | X |
| 개인·레슨 회원 삭제 | O | X (휴회만) | X | X |
| 자기 곳 이번 달 청구액 · 정산액 확인 | O (전체) | X | 자기 곳만 | 자기 곳만 |
| 요청 큐 등록 · 조회 | O | O | O | O |
| 요청 큐 우선순위 · 상태 변경 | O | O | X | X |
| 감사 로그 · Supabase 연결 설정 | O | X | X | X |

- 화면에서 버튼을 숨기는 것에 더해, Supabase 모드에서는 **DB RLS 정책**이 같은 규칙을 서버에서 강제합니다. (`supabase/schema.sql`)
- 삭제 대신 **휴회(paused) 전환**을 기본으로 하여 실수·분쟁을 줄입니다.

---

## 5. 제휴 강사 정산 공식 (확정)

- `inst_base` = **강사료 고정액** (기본 100,000원)
- `inst_rent_cap` = **연습실 임대료 상한** (기본 100,000원)
- 제자 1인당 월 회원비 `fee` →

```
연습실 임대료 = Math.min(Math.max(fee - inst_base, 0), inst_rent_cap)
강사료        = fee - 연습실 임대료
```

| 제자 1인 월 회원비 | 연습실 임대료 | 강사료 |
| ---: | ---: | ---: |
| 150,000원 (15만) | 50,000원 | 100,000원 |
| 200,000원 (20만) | 100,000원 | 100,000원 |
| 250,000원 (25만) | 100,000원 | 150,000원 |
| 300,000원 (30만) | 100,000원 | 200,000원 |

- **`JDrum` 악보 이용료는 연습실 임대료에 무료 포함** — 앱의 제휴 강사 정산 카드에 배지로 표시됩니다.
- 제자별 회원비가 섞여 있으면 제자별로 계산해 합산합니다. (예: 15만×2 + 20만×2 + 25만×1 + 30만×1 → 임대료 500,000원 · 강사료 750,000원)
- 동호회·학원: `월 기본 요금 + max(0, 청구 인원 − 포함 인원) × 초과 1인당` (동호회 기본 30,000 / 15명 / 2,000, 학원 기본 50,000 / 30명 / 2,000)
- 개인 악보회원: 월 7,000원 기준(설정에서 변경), 레슨회원: 무료

---

## 6. 기능 요약

- **요약 (owner)**: 이번 달 예상 매출(개인 + 동호회 + 학원 + 제휴 강사 연습실 임대료 + **4층 연습실 월회원**), 입금 완료 / 확인 요청 / 미입금 대기, 미입금 목록에서 바로 **입금 확정** · 4층 연습실은 **완납 처리**
- **협력사**: 동호회(club) · 학원(academy) · 제휴 강사(instructor) 3유형, 유형 필터, 협력사 상세에서 이번 달 청구·정산 내역과 회원(제자) 관리
- **개인·레슨**: 개인 악보회원 / 레슨회원 구분, 만료일·휴회, 입금 확정(owner) 또는 **입금 확인 요청**(sub_admin). 4층 연습실 월회원은 `4층 연습실` 태그로 표시
- **4층 연습실 (owner·sub_admin)**: 월 이동(◀ ▶) · 월회원 6명 · **월별 납부 원탭 체크(완납 ↔ 미납)** → **악보 권한 활성/중지 배지**·요약 예상 매출 즉시 연동 · 날짜별 예약 리스트(방 필터·날짜 이동·추가·수정·삭제, 월회원 선택 시 이름·연락처 자동 채움, `월회원 90분`/`1시간반 20,000`/`2시간 30,000` 프리셋, 같은 방·같은 시간 겹침 거부) · 월회원 추가·수정·휴회 · 맨 위 **협력사 필터(`본점 4층 / 전체 / 각 협력사`)**: `전체`는 본점 + 모든 협력사의 방 수·오늘 예약 한눈에 보는 `전체 연습실 현황`, 협력사를 고르면 그 협력사 방·예약을 본사에서 대리 관리(owner) 또는 보기 전용(sub_admin). 본점 화면 아래 `협력사 연습실 현황` 카드
- **🥁 연습실·방 관리 (partner_admin·instructor_admin)**: 내 연습실 방 구축(방 이름·유형 개인/레슨/합주·수용 인원·장비 메모·운영 시간 · 추가/수정/**활성·비활성**/삭제 · 같은 이름 거부) · 연습생 예약(날짜 이동·방 필터·추가·수정·상태 이용완료/취소·삭제 · **같은 방 겹침 거부** · 방 운영 시간 밖 거부 · 비활성 방은 새 예약 선택에서 제외) · **자기 협력사 방·예약만** 보이고 조작 가능(DB RLS)
- **요청 큐**: 곡 요청 등록·조회, `(예시)`·`(테스트)` 자동 채보 제외 규칙 안내·배지, 상태(대기/채보중/완료)·우선순위(높음/보통) 변경은 owner·sub_admin만
- **설정 (owner)**: 요금 기준 수정 + **실시간 계산 예시표**, Supabase 연결 설정, 감사 로그(최근 30건), JDrum 본체 웹앱 바로가기, 체험 데이터 초기화(데모)
- **뒤로가기 내비게이션 (모든 화면)**:
  - 탭 전환 · 협력사 상세 · 모달(시트) 열기/닫기마다 `history.pushState`로 화면 상태를 쌓고, 브라우저/안드로이드 뒤로가기(`popstate`)로 **모달 → 이전 화면 → 이전 탭** 순서로 돌아옵니다. 처음 화면이 아닐 때는 웹앱 밖으로 빠져나가지 않습니다.
  - 헤더 왼쪽에 44px 이상 터치 영역 **`← 이전`** 버튼(이전 히스토리·상세·모달이 있을 때 표시), 시트 안에는 **`✕ 닫기`** 버튼.
  - 단축키: **`Esc`** = 열린 모달 닫기 / 모달 없으면 이전 화면 · **`Ctrl+B`** = 이전 화면 (입력창 밖에서만) · **`Alt+←`** = 브라우저 기본 뒤로가기. **`Backspace`는 삭제 키이므로 뒤로가기로 쓰지 않습니다**(입력창 안에서는 글자 삭제만).
  - 데모 역할 전환은 시트 항목을 새 역할 화면으로 교체해, 뒤로가기 = 이전 역할 화면 복귀.

---

## 7. 파일 구조

```
.
├── index.html              # 앱 셸
├── app.js                  # 전체 로직 (데모 저장소 · Supabase 어댑터 · 렌더 · 이벤트)
├── styles.css              # 모바일 우선 스타일 (라이트/다크)
├── config.js               # 배포 기본 Supabase 연결 — 실제 프로젝트 URL + 공개(sb_publishable_) 키
├── docs/
│   ├── supabase-setup-step.md       # 첫 실행 단계(schema.sql → 계정 → 첫 owner 1줄 SQL)
│   ├── practice-room-integration.md # 4층 연습실 통합(2단계) 적용 체크리스트
│   └── partner-rooms-integration.md # 협력사별 연습실 방·예약(3단계) 적용 체크리스트
├── manifest.json           # PWA 매니페스트
├── icons/                  # 앱 아이콘
├── supabase/
│   ├── schema.sql                  # 8개 테이블 + RLS + 감사 로그 트리거 + 정산 공식 함수
│   ├── migration_practice_room.sql # 2단계: 4층 연습실 예약·월 회비·악보 권한(함수/뷰) + RLS + 시드
│   ├── migration_partner_rooms.sql # 3단계: 협력사별 연습실 방(practice_rooms)·예약 확장·RLS·겹침 트리거
│   └── _private_contacts.sql       # (git 제외·로컬 전용) 월회원 6명 전화번호
├── live_supabase_login.png # 라이브 로그인 화면 스크린샷(실제 Supabase 연결)
├── screenshots/            # owner_summary.png · practice_room_tab.png · partner_rooms_manage.png · partner_rooms_owner_all.png 등
└── qa/
    ├── qa_admin.py              # Playwright 390px 모바일 자동 검증 (데모 모드, 146항목)
    ├── qa_practice_room.py      # 4층 연습실 탭·예약·납부→악보 권한 연동 검증 (데모, 64항목)
    ├── qa_partner_rooms.py      # 협력사별 연습실 방 구축·예약·데이터 격리·본사 전체 현황 검증 (데모, 84항목)
    ├── qa_supabase_stub.py      # Supabase 모드(로그인·RLS 형태·4층 연습실·협력사 방·DB 미초기화·데모 전환) 스텁 검증 (74항목)
    ├── qa_back_nav.py           # 뒤로가기 내비게이션 전용 검증 (히스토리 스택·[← 이전]·Esc·Ctrl+B·Backspace 미사용, 35항목)
    ├── qa_live.py               # 라이브 GitHub Pages 로그인 화면·데모 전환 실전 검증
    ├── qa_live_demo.py          # 라이브 ?demo=1 바로가기·4역할 전환·배너 복귀 실전 검증
    └── qa_live_back_nav.py      # 라이브 GitHub Pages 뒤로가기 내비게이션 스모크 검증 (12항목)
```

---

## 8. 보안·운영 원칙

- 공개 페이지·소스 코드에 **실제 계좌번호, 개인 연락처, `service_role` 키를 넣지 않습니다.** 데모 데이터의 이름·전화번호는 모두 가상(`010-0000-000x`)입니다. 4층 연습실 월회원 전화번호는 git에서 제외된 로컬 파일 `supabase/_private_contacts.sql`로만 실행합니다.
- 프론트에는 **공개 키**(`sb_publishable_…` 또는 `anon public`)만 사용하며, 실제 권한 분리는 **DB RLS**가 강제합니다.
- 앱은 URL·키 입력 시 `service_role`·`sb_secret_` 키를 감지해 저장을 거부합니다.
- 모든 데이터 변경은 `audit_logs`에 자동 기록되어 메인 관리자가 **설정 → 감사 로그**에서 확인할 수 있습니다.
- Supabase 무료 프로젝트는 7일 이상 완전 비활성이면 일시 정지될 수 있으니, 운영 시 주 1회 이상 접속을 권장합니다.

---

## 9. 체험(데모) 기본 데이터

| 대상 | 구성 | 이번 달 금액 |
| --- | --- | ---: |
| 리듬 드럼동호회 (club) | 회원 17명 중 활동 16명 | 32,000원 (입금 완료) |
| 스틱 음악학원 (academy) | 수강생 31명 활동 | 52,000원 (미입금) |
| 원스틱 드럼레슨 (instructor) | 제자 6명 (15만×2 · 20만×2 · 25만×1 · 30만×1) | 임대료 500,000원 · 강사료 750,000원 (확인 요청) |
| 개인 악보회원 4명 | 월 7,000원 | 28,000원 (2명 입금 완료) |
| 레슨회원 2명 + **4층 연습실 월회원 6명** (목업, `연습실회원 01~06`) | 월 100,000원 | 600,000원 (완납 4명 400,000 · 미납 2명 200,000) |
| **합계** | | **1,212,000원** (입금 446,000 / 확인 요청 500,000 / 미입금 266,000) |
| 4층 연습실 예약 목업 | 오늘 2건 · 내일 1건 · 어제 1건(이용완료) | 악보 권한은 완납 회원(01~04) `활성`, 미납 회원(05~06) `중지` |
| **협력사 연습실 방 목업** | 리듬 드럼동호회 `합주실 A`(합주 6명)·`연습방 1`(개인 1명)·`연습방 2`(개인 1명·비활성) · 스틱 음악학원 `드럼 레슨실 1·2`(레슨 2명) · 원스틱 드럼레슨 `개인 레슨방`(레슨 1명) — 방 6개 | `?demo=1` → 협력사(협력사 회장·제휴 강사) 역할로 전환해 `연습실·방 관리` 탭 확인 · 본사(메인) `4층 연습실` 탭의 협력사 필터로 전체 현황 확인 |
| 협력사 연습생 예약 목업 | 리듬 오늘 18:00~20:00 합주실 A · 스틱 오늘 16:00~17:00 드럼 레슨실 1 · 원스틱 오늘 14:00~15:00·내일 17:00~18:00 개인 레슨방 | 본점 4층 예약과 분리(`partner_id`) — 본점 오늘 예약 2건은 그대로 |

# JDrum 관리자 Supabase 연결 — 첫 실행 단계

- 프로젝트: `https://nsmyphrgrxmpgsedvwvm.supabase.co` (JDrum 관리자 · 협력사)
- 앱(라이브): https://gmaijjo-spec.github.io/JDrum-admin/
- 앱에는 **공개(publishable) 키**가 `config.js`에 들어가 있어, 페이지를 열면 바로 로그인 화면이 뜹니다.
  (`sb_publishable_nQ0_4riY6ubIsRP_dW-IUA_yYajSK0M` — 공개 키만. `service_role`·`sb_secret_` 키는 넣지 않습니다.)

> 지금 라이브를 열면 로그인 화면에 **`DB 초기화(schema.sql) 실행 필요`** 안내가 뜹니다.
> 아래 1~3을 한 번만 하면 사라집니다. (로그인 화면 아래 `체험(데모) 모드로 둘러보기`로 지금도 데모 체험은 됩니다.)

---

## 1. 스키마 실행 (테이블 8개 + RLS + 트리거 + 함수)

1. Supabase 대시보드 → 왼쪽 **SQL Editor** → **New query**
2. 이 저장소의 [`supabase/schema.sql`](../supabase/schema.sql) 전체를 붙여넣고 **Run**
   - 만들어지는 것: `partners`, `pricing_config`, `partner_members`, `members`, `profiles`, `payments`, `score_requests`, `audit_logs`
   - RLS 정책 28개 · 보호 트리거 3개 · 감사 로그 트리거 7개 · `jd_sync_payments(text)` 함수
   - 여러 번 실행해도 안전(idempotent)합니다.

> **2단계(4층 연습실 통합)를 쓰는 경우** — 1번 다음에 [`migration_practice_room.sql`](../supabase/migration_practice_room.sql)을 한 번 더 실행하고, 이어서 로컬 전용 `supabase/_private_contacts.sql`(월회원 전화번호 · git 제외)을 실행합니다. 자세한 내용과 적용 후 체크리스트는 [`practice-room-integration.md`](practice-room-integration.md).

## 2. 메인 관리자 계정 만들기

1. Supabase 대시보드 → **Authentication → Users → Add user → Create new user**
2. 이메일·비밀번호 입력, **Auto Confirm User** 켜기 → **Create user**
3. 목록에서 그 사용자의 **UID**(`xxxxxxxx-xxxx-...`)를 복사하거나, SQL Editor에서 이메일로 확인:

```sql
select id, email from auth.users where email = '메일주소@example.com';
```

## 3. 첫 `owner`(메인 관리자) 등록 — 1줄 SQL

`<USER_UUID>` 자리에 2번에서 확인한 UID를 넣어 SQL Editor에서 실행합니다.
(실제 컬럼명은 `schema.sql`의 `profiles` 정의를 그대로 따른 `name` 입니다.)

```sql
insert into public.profiles (id, name, role, active) values ('<USER_UUID>', '정재오', 'owner', true) on conflict (id) do update set name = excluded.name, role = 'owner', active = true;
```

이메일로 바로 넣고 싶으면 이 한 줄도 같은 결과입니다:

```sql
insert into public.profiles (id, name, role, active) select id, '정재오', 'owner', true from auth.users where email = '메일주소@example.com' on conflict (id) do update set name = excluded.name, role = 'owner', active = true;
```

## 4. 로그인 확인

1. https://gmaijjo-spec.github.io/JDrum-admin/ → 이메일·비밀번호로 로그인
2. **요약** 탭이 열리면 이번 달 `payments`가 자동 생성·갱신됩니다(`jd_sync_payments` RPC).
   - 매달 첫 방문 시 한 번 열어 주세요.
3. `설정 → 감사 로그`에서 모든 변경 기록을 확인할 수 있습니다.

## 5. 다른 역할 계정 (필요할 때)

`Authentication → Users`에서 계정을 만든 뒤, `profiles` 행만 바꿔 주면 됩니다.

```sql
-- 서브 관리자
update public.profiles set role = 'sub_admin', partner_id = null, active = true
 where id = (select id from auth.users where email = 'SUB_EMAIL@example.com');

-- 협력사 회장님 / 제휴 강사 (PARTNER_UUID = partners 테이블의 해당 행 id)
update public.profiles set role = 'partner_admin', partner_id = 'PARTNER_UUID', active = true
 where id = (select id from auth.users where email = 'PARTNER_EMAIL@example.com');
update public.profiles set role = 'instructor_admin', partner_id = 'INSTRUCTOR_PARTNER_UUID', active = true
 where id = (select id from auth.users where email = 'INSTRUCTOR_EMAIL@example.com');
```

계정은 있지만 `profiles` 행이 없으면 로그인 후 **"관리자 권한이 없습니다"** 화면이 뜹니다.

## 트러블슈팅

| 화면에 보이는 것 | 원인 · 해결 |
| --- | --- |
| `DB 초기화(schema.sql) 실행 필요` | 1번 스키마 실행 전(PGRST205: `Could not find the table 'public.profiles'`). 1번 실행 후 새로고침 |
| `이메일 또는 비밀번호가 맞지 않습니다` | 계정 미생성·비밀번호 오류·Auto Confirm 안 됨. `Authentication → Users` 확인 |
| `관리자 권한이 없습니다` | 로그인은 됐지만 `profiles` 행이 없음 → 3번 SQL |
| `Supabase 공개 키가 올바르지 않습니다` | `config.js`의 `anonKey` 확인 (공개 키 `sb_publishable_…`만) |

## 연결 상태 확인 (curl)

```bash
KEY=sb_publishable_nQ0_4riY6ubIsRP_dW-IUA_yYajSK0M
# auth: 200 (공개 키로 인증 서비스 접근 OK)
curl -s -o /dev/null -w '%{http_code}\n' https://nsmyphrgrxmpgsedvwvm.supabase.co/auth/v1/settings -H "apikey: $KEY"
# REST(테이블 조회): 스키마 실행 전 404 + {"code":"PGRST205",...} → 실행 후 200 []
curl -s -i 'https://nsmyphrgrxmpgsedvwvm.supabase.co/rest/v1/profiles?select=id&limit=1' -H "apikey: $KEY" -H "Authorization: Bearer $KEY"
```

- `GET /rest/v1/`(스키마 루트)는 공개 키로는 401 `UNAUTHORIZED_INVALID_API_KEY_TYPE`("Secret API key required")가 정상입니다 — 관리 엔드포인트라 secret 키 전용입니다. 공개 키의 REST 동작 확인은 위처럼 실제 테이블 경로(`/rest/v1/profiles`)로 합니다.

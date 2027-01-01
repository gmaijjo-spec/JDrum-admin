/* JDrum 관리자 · 협력사 — 배포 기본 연결 설정
 *
 * 재오 님의 실제 Supabase 프로젝트가 연결되어 있어, 이 페이지를 열면
 * 바로 이메일·비밀번호 로그인 모드로 시작합니다.
 * (로그인 화면 아래 [체험(데모) 모드로 둘러보기]를 누르면 로그인 없이 데모로 볼 수 있습니다.)
 *
 * ⚠️ 여기에는 공개(publishable) 키만 둡니다 — sb_publishable_... (신형) 또는 anon public key.
 *    service_role 키·sb_secret_... 키는 절대 넣지 마세요.
 *    실제 권한 분리는 Supabase DB의 RLS 정책(supabase/schema.sql)이 강제합니다.
 *    키를 바꾸려면 아래 값을 고치거나, 앱 화면의 [설정 → Supabase 연결]에서 입력하세요.
 */
window.JDRUM_ADMIN_SUPABASE = {
  url: 'https://nsmyphrgrxmpgsedvwvm.supabase.co',
  anonKey: 'sb_publishable_nQ0_4riY6ubIsRP_dW-IUA_yYajSK0M'
};

/* JDrum 관리자 · 협력사 — 선택 설정 파일
 *
 * 비워 두면(기본값) 체험(데모) 모드로 열립니다.
 * Supabase 프로젝트를 연결하려면 아래에 Project URL과 anon(공개) 키를 넣거나,
 * 앱 화면의 [설정 → Supabase 연결]에서 입력하세요.
 *
 * ⚠️ anon(공개) 키만 넣으세요. service_role 키는 절대 넣지 마세요.
 *    실제 권한 분리는 Supabase DB의 RLS 정책(supabase/schema.sql)이 강제합니다.
 */
window.JDRUM_ADMIN_SUPABASE = { url: '', anonKey: '' };

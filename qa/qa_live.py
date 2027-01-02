#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""라이브 GitHub Pages (https://gmaijjo-spec.github.io/JDrum-admin/) 최종 검증 — Playwright 390px.

실제 Supabase 프로젝트(nsmyphrgrxmpgsedvwvm) + 공개(publishable) 키 연결 상태 확인:
  1) 로그인 화면(이메일·비밀번호 폼) · 연결된 Supabase URL 표시
  2) 스키마 미실행(PGRST205) 시 'DB 초기화(schema.sql) 실행 필요' 안내
  3) 잘못된 계정으로 실제 Auth 요청 → '이메일 또는 비밀번호가 맞지 않습니다' (공개 키로 Auth 동작 확인)
  4) [체험(데모) 모드로 둘러보기] → (데모) 배지 · 6탭(4층 연습실 포함) · 요약 1,212,000원
  5) 설정 → [실제 로그인 모드로 돌아가기] → 로그인 화면 복귀
  6) 스크린샷 work/jdrum-admin-web/live_supabase_login.png
  7) 콘솔 JS 치명 오류 0 (pageerror 0 · JS console error 0; 네트워크 404/400 리소스 로그는 따로 기록)
"""
import json, os, pathlib, re, sys
from playwright.sync_api import sync_playwright

URL = os.environ.get('JDRUM_LIVE_URL', 'https://gmaijjo-spec.github.io/JDrum-admin/')
ROOT = pathlib.Path('/workspace/work/jdrum-admin-web')
SHOT = ROOT / 'live_supabase_login.png'

results = []
def rec(step, ok, detail=''):
    results.append({'step': step, 'pass': bool(ok), 'detail': str(detail)[:500]})
    print(('PASS ' if ok else 'FAIL ') + step + (f' — {str(detail)[:240]}' if detail else ''), flush=True)

js_errors = []
net_logs = []
auth_status = []
probe_status = []
with sync_playwright() as p:
    b = p.chromium.launch(env={**os.environ, 'LD_LIBRARY_PATH': '/workspace/.cache/sysroot/usr/lib/x86_64-linux-gnu'})
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='ko-KR')
    pg = ctx.new_page()
    def on_console(m):
        txt = m.text
        if m.type == 'error':
            if re.search(r'Failed to load resource', txt):
                net_logs.append(txt)
            else:
                js_errors.append('console: ' + txt)
    pg.on('console', on_console)
    pg.on('pageerror', lambda e: js_errors.append('pageerror: ' + str(e)))
    def on_resp(r):
        if '/auth/v1/token' in r.url:
            auth_status.append(r.status)
        if '/rest/v1/profiles' in r.url:
            probe_status.append(r.status)
    pg.on('response', on_resp)

    resp = pg.goto(URL, wait_until='load')
    pg.wait_for_selector('#f-email', timeout=20000)
    pg.wait_for_timeout(600)

    rec('라이브 HTTP 200', resp is not None and resp.status == 200, resp.status if resp else None)
    rec('제목', pg.title() == 'JDrum 관리자 · 협력사', pg.title())
    body = pg.inner_text('body')
    rec('실전 로그인 모드: 이메일·비밀번호 폼 표시', pg.locator('#f-email').count() == 1 and pg.locator('#f-pass').count() == 1 and '이메일과 비밀번호로 로그인하세요' in body and pg.locator('.demo-pill').count() == 0)
    rec('연결된 Supabase URL 표시', 'nsmyphrgrxmpgsedvwvm.supabase.co' in body, [l for l in body.split('\n') if 'Supabase' in l])

    db_notice = pg.locator('#dbNotReadyNote').count() == 1 and 'DB 초기화(schema.sql) 실행 필요' in body
    ps = probe_status[0] if probe_status else None
    if ps == 404:
        rec('스키마 미실행(PGRST205) → DB 초기화(schema.sql) 실행 필요 안내', db_notice, [l for l in body.split('\n') if 'DB 초기화' in l or 'schema.sql' in l][:2])
    elif ps in (200, 401):
        rec('스키마 실행됨(테이블 존재) → 초기화 안내 없이 로그인 폼', (not db_notice) and pg.locator('#f-email').count() == 1, {'probe_status': ps})
    else:
        rec('스키마 확인 프로브 응답', False, {'probe_status': probe_status})
    rec('체험(데모) 둘러보기 버튼', pg.locator('[data-act="disconnect-supa"]').count() == 1 and '체험(데모) 모드로' in pg.inner_text('[data-act="disconnect-supa"]'), pg.inner_text('[data-act="disconnect-supa"]'))

    # 스크린샷 (로그인 화면 · DB 초기화 안내 포함)
    pg.screenshot(path=str(SHOT), full_page=True)
    rec('스크린샷 live_supabase_login.png 저장', SHOT.exists() and SHOT.stat().st_size > 10000, SHOT.stat().st_size if SHOT.exists() else 0)

    # 잘못된 계정으로 실제 Auth 요청 (공개 키로 로그인 API가 응답하는지 확인 — 계정을 만들지 않음)
    pg.fill('#f-email', 'jdrum-check@example.com')
    pg.fill('#f-pass', 'not-a-real-password-123')
    pg.click('form[data-form="login"] button[type="submit"]')
    pg.wait_for_function("() => { var e = document.getElementById('loginErr'); return e && e.textContent.indexOf('로그인 중') < 0 && e.textContent.length > 0; }", timeout=15000)
    pg.wait_for_timeout(300)
    le = pg.inner_text('#loginErr')
    rec('실제 Auth 응답: 잘못된 계정 → 맞지 않습니다 안내', '이메일 또는 비밀번호가 맞지 않습니다' in le, le)
    rec('Auth 토큰 요청 응답 400/422 (공개 키 수락)', len(auth_status) > 0 and auth_status[-1] in (400, 422), auth_status)

    # 데모로 둘러보기
    pg.click('[data-act="disconnect-supa"]')
    pg.wait_for_selector('.role-btn', timeout=15000)
    pg.wait_for_timeout(500)
    t = pg.inner_text('body')
    rec('데모 전환: (데모) 배지·체험(데모) 모드', '(데모)' in t and '체험(데모) 모드' in t, t[:120].replace('\n', ' | '))
    tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('데모: 메인 관리자 6탭(4층 연습실 포함)', tabs == ['summary', 'partners', 'members', 'room', 'requests', 'settings'], tabs)
    rec('데모: 요약 예상 매출 1,212,000원', '1,212,000' in pg.inner_text('#summaryTotal'), pg.inner_text('#summaryTotal'))

    pg.click('button.tab[data-tab="settings"]'); pg.wait_for_timeout(300)
    sc = pg.inner_text('#supaCard')
    rec('설정: 연결 정보(URL·sb_publishable_) 표시', pg.input_value('#f-supa-url') == 'https://nsmyphrgrxmpgsedvwvm.supabase.co' and pg.input_value('#f-supa-key').startswith('sb_publishable_'), [pg.input_value('#f-supa-url'), pg.input_value('#f-supa-key')[:24] + '…'])
    rec('설정: [실제 로그인 모드로 돌아가기] 버튼', pg.locator('[data-act="exit-demo"]').count() == 1 and '실제 로그인 모드로 돌아가기' in sc)

    pg.click('[data-act="exit-demo"]')
    pg.wait_for_selector('#f-email', timeout=15000)
    pg.wait_for_timeout(500)
    rec('되돌아가기 → 로그인 화면 복귀', pg.locator('#f-email').count() == 1 and pg.evaluate("() => localStorage.getItem('jdrum_admin_demo_force') === null"))

    rec('콘솔 JS 치명 오류 0 (pageerror 0 · JS error 0)', len(js_errors) == 0, js_errors)
    rec('예상 밖 네트워크 오류 로그 없음(Failed to load resource)', all(any(c in x for c in ('401', '404', '400', '422')) for x in net_logs), net_logs)
    b.close()

fails = [r for r in results if not r['pass']]
out = {'url': URL, 'tested_at': __import__('datetime').datetime.now().astimezone().isoformat(timespec='seconds'),
       'schema_probe_status': probe_status, 'schema_notice_shown': db_notice, 'total': len(results), 'fail': len(fails),
       'auth_token_statuses': auth_status, 'net_resource_logs_expected': net_logs, 'js_errors': js_errors,
       'screenshot': str(SHOT), 'results': results}
(ROOT / 'qa' / 'qa_live_results.json').write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding='utf-8')
print(f"\n=== LIVE TOTAL {len(results)} · PASS {len(results)-len(fails)} · FAIL {len(fails)} ===")
sys.exit(1 if fails else 0)

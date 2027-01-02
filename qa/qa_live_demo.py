#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""라이브 GitHub Pages — ?demo=1 체험(데모) 바로가기 실측 (Playwright 390px).

  1) https://gmaijjo-spec.github.io/JDrum-admin/?demo=1 → HTTP 200 · 즉시 데모((데모) 배지·상단 배너·요약 1,212,000원)
  2) 주소 정리(?demo 제거) + jdrum_admin_demo_force=1 저장 · Supabase CDN/REST 요청 0회(실전 DB 무접촉)
  3) 데모에서 4역할(메인·서브·협력사 회장·제휴 강사) 원탭 전환
  4) 상단 배너 [실제 로그인 모드로 돌아가기] → 실전 로그인 화면 복귀
  5) ?demo=0 → 실전 로그인 화면 유지 · ?demo=1 재방문 → 다시 데모
  6) 스크린샷 work/jdrum-admin-web/live_demo_shortcut.png · 콘솔 JS 치명 오류 0
"""
import json, os, pathlib, re, sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get('JDRUM_LIVE_URL', 'https://gmaijjo-spec.github.io/JDrum-admin/')
DEMO_URL = BASE + '?demo=1'
DEMO0_URL = BASE + '?demo=0'
ROOT = pathlib.Path('/workspace/work/jdrum-admin-web')
SHOT = ROOT / 'live_demo_shortcut.png'

results = []
def rec(step, ok, detail=''):
    results.append({'step': step, 'pass': bool(ok), 'detail': str(detail)[:500]})
    print(('PASS ' if ok else 'FAIL ') + step + (f' — {str(detail)[:240]}' if detail else ''), flush=True)

js_errors = []
reqs = []
status = {'demo1': None, 'demo0': None, 'base': None}
with sync_playwright() as p:
    b = p.chromium.launch(env={**os.environ, 'LD_LIBRARY_PATH': '/workspace/.cache/sysroot/usr/lib/x86_64-linux-gnu'})
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='ko-KR')
    pg = ctx.new_page()
    def on_console(m):
        if m.type == 'error' and not re.search(r'Failed to load resource', m.text):
            js_errors.append('console: ' + m.text)
    pg.on('console', on_console)
    pg.on('pageerror', lambda e: js_errors.append('pageerror: ' + str(e)))
    pg.on('request', lambda r: reqs.append(r.url))

    # 1) ?demo=1
    resp = pg.goto(DEMO_URL, wait_until='load')
    status['demo1'] = resp.status if resp else None
    pg.wait_for_selector('.role-btn', timeout=20000)
    pg.wait_for_timeout(500)
    rec('?demo=1 라이브 HTTP 200', resp is not None and resp.status == 200, status['demo1'])
    rec('제목', pg.title() == 'JDrum 관리자 · 협력사', pg.title())
    t = pg.inner_text('body')
    rec('?demo=1 → 즉시 체험(데모) 모드 ((데모) 배지·요약 1,212,000원)', '(데모)' in pg.inner_text('header') and '체험(데모) 모드' in t and '1,212,000' in pg.inner_text('#summaryTotal'), t[:160].replace('\n', ' | '))
    rec('데모 상단 배너 + 실제 로그인 모드로 돌아가기 버튼', pg.locator('#demoBar').count() == 1 and '실제 로그인 모드로 돌아가기' in pg.inner_text('#demoBar'), pg.inner_text('#demoBar') if pg.locator('#demoBar').count() else '')
    rec('주소 정리(?demo 제거) + jdrum_admin_demo_force=1', pg.url == BASE and pg.evaluate("() => localStorage.getItem('jdrum_admin_demo_force') === '1'"), (pg.url, pg.evaluate("() => localStorage.getItem('jdrum_admin_demo_force')")))
    tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('메인 관리자 6탭(4층 연습실 포함)', tabs == ['summary', 'partners', 'members', 'room', 'requests', 'settings'], tabs)
    net = [u for u in reqs if 'jsdelivr' in u or 'unpkg' in u or 'supabase' in u]
    rec('실전 DB 무접촉: Supabase CDN·REST 요청 0회', len(net) == 0, net[:5])

    pg.screenshot(path=str(SHOT))
    rec('스크린샷 live_demo_shortcut.png 저장', SHOT.exists() and SHOT.stat().st_size > 10000, SHOT.stat().st_size if SHOT.exists() else 0)

    # 3) 4역할 전환
    pg.click('.role-btn'); pg.wait_for_timeout(200)
    opt_count = pg.locator('.roleopt').count()
    rec('역할 선택 시트 4개 옵션', opt_count == 4, opt_count)
    pg.click('.roleopt[data-role="sub_admin"]'); pg.wait_for_timeout(250)
    tabs_sub = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('서브 관리자 전환 (4탭 · 요약/설정 없음)', '서브' in pg.inner_text('.role-btn') and tabs_sub == ['partners', 'members', 'room', 'requests'], tabs_sub)
    pg.click('.role-btn'); pg.wait_for_timeout(200)
    pg.click('.roleopt[data-role="partner_admin"]'); pg.wait_for_timeout(250)
    tabs_p = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    tp = pg.inner_text('body')
    rec('협력사 회장님 전환 (자기 곳만)', '협력사' in pg.inner_text('.role-btn') and tabs_p == ['our', 'bill', 'prooms', 'requests'] and '리듬 드럼동호회' in tp and '스틱 음악학원' not in tp, tp[:140].replace('\n', ' | '))
    pg.click('.role-btn'); pg.wait_for_timeout(200)
    pg.click('.roleopt[data-role="instructor_admin"]'); pg.wait_for_timeout(250)
    pg.click('button.tab[data-tab="bill"]'); pg.wait_for_timeout(250)
    ib = pg.inner_text('#main')
    rec('제휴 강사 전환 (이번 달 정산 500,000 / 강사료 750,000)', '제휴 강사' in pg.inner_text('.role-btn') and '500,000원' in ib and '750,000원' in ib, ib[:160].replace('\n', ' | '))
    pg.click('.role-btn'); pg.wait_for_timeout(200)
    pg.click('.roleopt[data-role="owner"]'); pg.wait_for_timeout(250)
    rec('메인 관리자로 복귀 (요약 1,212,000원)', '메인' in pg.inner_text('.role-btn') and '1,212,000' in pg.inner_text('#summaryTotal') and '(데모)' in pg.inner_text('header'))

    # 4) 상단 배너 버튼 → 실전 로그인 화면
    pg.click('#demoBar [data-act="exit-demo-top"]')
    pg.wait_for_selector('#f-email', timeout=20000)
    pg.wait_for_timeout(600)
    lb = pg.inner_text('body')
    rec('배너 [실제 로그인 모드로 돌아가기] → 실전 로그인 화면 복귀', pg.locator('#f-email').count() == 1 and pg.locator('#demoBar, .demo-pill').count() == 0 and '이메일과 비밀번호로 로그인하세요' in lb and pg.evaluate("() => localStorage.getItem('jdrum_admin_demo_force') === null"), lb[:140].replace('\n', ' | '))
    rec('복귀 주소에 ?demo 없음', pg.url == BASE, pg.url)

    # 5) ?demo=0 → 실전 유지 · ?demo=1 재방문 → 데모
    resp0 = pg.goto(DEMO0_URL, wait_until='load')
    status['demo0'] = resp0.status if resp0 else None
    pg.wait_for_selector('#f-email', timeout=20000)
    pg.wait_for_timeout(600)
    rec('?demo=0 → 실전 로그인 화면 유지', resp0.status == 200 and pg.locator('#f-email').count() == 1 and pg.locator('#demoBar, .demo-pill').count() == 0 and pg.url == BASE, (status['demo0'], pg.url))
    resp1 = pg.goto(DEMO_URL, wait_until='load')
    pg.wait_for_selector('.role-btn', timeout=20000)
    pg.wait_for_timeout(500)
    rec('?demo=1 재방문 → 다시 데모 즉시 진입', resp1.status == 200 and pg.locator('#demoBar').count() == 1 and '(데모)' in pg.inner_text('header'))

    rec('콘솔 JS 치명 오류 0 (pageerror 0 · JS console error 0)', len(js_errors) == 0, js_errors)
    b.close()

fails = [r for r in results if not r['pass']]
out = {'url': DEMO_URL, 'tested_at': __import__('datetime').datetime.now().astimezone().isoformat(timespec='seconds'),
       'http_status': status, 'total': len(results), 'pass': len(results) - len(fails), 'fail': len(fails),
       'js_errors': js_errors, 'screenshot': str(SHOT), 'results': results}
(ROOT / 'qa' / 'qa_live_demo_results.json').write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding='utf-8')
print(f"\n=== LIVE DEMO TOTAL {len(results)} · PASS {len(results)-len(fails)} · FAIL {len(fails)} ===")
if fails:
    for f in fails: print('FAILED:', f['step'], f['detail'])
sys.exit(1 if fails else 0)

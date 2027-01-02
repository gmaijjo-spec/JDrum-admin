#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""JDrum 관리자·협력사 — 뒤로가기 내비게이션 전용 Playwright 검증 (390px 모바일).

검증 항목
  1) 첫 화면: 헤더 [← 이전] 숨김 · 히스토리 기준점(depth 0)
  2) 탭 A(협력사) → 탭 B(개인·레슨): 헤더 [← 이전] 표시 · 터치 영역 44px 이상
  3) 탭 B → 모달(회원 추가) → page.go_back() → 모달만 먼저 닫힘 (탭 B 유지)
  4) [← 이전] 버튼(또는 go_back) → 탭 A 복귀 · 첫 화면 복귀 시 버튼 숨김
  5) 앞으로 가기(go_forward) → 닫았던 모달 다시 열림
  6) 상세 뷰 → 편집 시트 → 삭제 확인 시트(중첩 모달): 뒤로가기 = 확인 시트 닫기(편집 시트 유지) → 다시 뒤로 = 상세 유지(편집 시트 닫힘) → 다시 뒤로 = 협력사 목록
  7) Escape: 모달 닫기 · 모달 없으면 이전 화면 복귀
  8) Ctrl+B: 입력창 밖 = 이전 화면 복귀 / 입력창 안 = 동작 안 함
  9) Backspace: 입력창 밖에서도 뒤로가기로 동작하지 않음 · 입력창 안에서는 글자 삭제
 10) 모달 안 닫기 버튼: 44px 이상 터치 영역 + '닫기' 표시(✕ 닫기)
 11) 역할 전환(데모): 뒤로가기 → 이전 역할 화면 복귀
 12) 390px 가로 넘침 0 (뒤로가기 버튼 표시 상태 포함) · 콘솔 오류 0
"""
import functools
import http.server
import json
import os
import pathlib
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path('/workspace/work/jdrum-admin-web')
OUT = ROOT / 'qa'
PORT = 8771


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


class Srv(socketserver.TCPServer):
    allow_reuse_address = True


threading.Thread(target=lambda: Srv(('127.0.0.1', PORT), functools.partial(Quiet, directory=str(ROOT))).serve_forever(), daemon=True).start()
URL = f'http://127.0.0.1:{PORT}/index.html'

results = []


def rec(scn, step, ok, detail=''):
    results.append({'scenario': scn, 'step': step, 'pass': bool(ok), 'detail': str(detail)[:600]})
    print(('PASS ' if ok else 'FAIL ') + f'[{scn}] {step}' + (f' — {str(detail)[:240]}' if detail != '' else ''), flush=True)


errors = []
with sync_playwright() as p:
    browser = p.chromium.launch(env={**os.environ, 'LD_LIBRARY_PATH': '/workspace/.cache/sysroot/usr/lib/x86_64-linux-gnu'})
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='ko-KR')
    pg = ctx.new_page()
    pg.on('console', lambda m: errors.append('console: ' + m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    pg.on('dialog', lambda d: d.dismiss())

    def boot_fresh(role='owner'):
        pg.goto(URL, wait_until='load')
        pg.evaluate("(role) => { localStorage.clear(); localStorage.setItem('jdrum_admin_role', role); localStorage.setItem('jdrum_admin_demo_force', '1'); }", role)
        pg.reload(wait_until='load')
        pg.wait_for_timeout(300)

    def tab_id():
        el = pg.locator('button.tab[aria-selected="true"]')
        return el.get_attribute('data-tab') if el.count() else ''

    def tab(t):
        pg.click(f'button.tab[data-tab="{t}"]')
        pg.wait_for_timeout(180)

    def back_btn():
        return pg.locator('[data-act="nav-back"]')

    def depth():
        return pg.evaluate("() => (history.state && history.state.depth) || 0")

    def go_back_wait():
        pg.go_back()
        pg.wait_for_timeout(260)

    def go_fwd_wait():
        pg.go_forward()
        pg.wait_for_timeout(260)

    # ── 1. 첫 화면: 뒤로가기 버튼 숨김 · 기준점 depth 0 ──
    boot_fresh('owner')
    rec('1-첫화면', '첫 화면(요약): 헤더 [← 이전] 숨김', back_btn().is_hidden() and tab_id() == 'summary', (back_btn().count(), back_btn().is_hidden(), tab_id()))
    rec('1-첫화면', '히스토리 기준점 depth 0', depth() == 0, depth())

    # ── 2. 탭 A → 탭 B : 뒤로가기 버튼 표시 · 44px 이상 ──
    tab('partners')
    rec('2-탭전환', '탭 협력사로 이동 → 헤더 [← 이전] 표시', (not back_btn().is_hidden()) and tab_id() == 'partners' and '←' in (back_btn().text_content() or '') and '이전' in (back_btn().text_content() or ''), (back_btn().text_content(), tab_id()))
    bb = back_btn().bounding_box()
    rec('2-탭전환', '[← 이전] 터치 영역 44px 이상 (높이·너비)', bb is not None and bb['height'] >= 44 and bb['width'] >= 44, bb)
    tab('members')
    rec('2-탭전환', '탭 개인·레슨으로 이동(depth 2)', tab_id() == 'members' and depth() == 2, (tab_id(), depth()))

    # ── 3. 탭 B → 모달 열기 → 브라우저 뒤로가기 = 모달만 먼저 닫힘 ──
    pg.click('[data-act="add-member"]')
    pg.wait_for_timeout(180)
    rec('3-모달', '회원 추가 모달 열림(depth 3)', pg.locator('.sheet').count() == 1 and depth() == 3, (pg.locator('.sheet').count(), depth()))
    xb = pg.locator('.sheet [data-act="close-sheet"]').bounding_box()
    after_txt = pg.evaluate("() => getComputedStyle(document.querySelector('.sheet .x'), '::after').content")
    rec('3-모달', '모달 안 닫기 버튼 44px 이상 + "닫기" 표시', xb is not None and xb['height'] >= 44 and xb['width'] >= 44 and '닫기' in (after_txt or ''), (xb, after_txt))
    go_back_wait()
    rec('3-모달', 'page.go_back() → 모달만 먼저 닫힘 (개인·레슨 탭 유지)', pg.locator('.sheet').count() == 0 and tab_id() == 'members' and depth() == 2, (pg.locator('.sheet').count(), tab_id(), depth()))

    # ── 4. [← 이전] 버튼 → 이전 탭(협력사) 복귀 ──
    pg.click('[data-act="nav-back"]')
    pg.wait_for_timeout(260)
    rec('4-이전버튼', '[← 이전] 버튼 → 이전 탭(협력사) 복귀', tab_id() == 'partners' and depth() == 1, (tab_id(), depth()))
    pg.click('[data-act="nav-back"]')
    pg.wait_for_timeout(260)
    rec('4-이전버튼', '[← 이전] 버튼 → 첫 화면(요약) 복귀 · 버튼 숨김', tab_id() == 'summary' and back_btn().is_hidden() and depth() == 0, (tab_id(), back_btn().is_hidden(), depth()))

    # ── 5. 앞으로 가기: 닫았던 모달 다시 열림 ──
    boot_fresh('owner')
    tab('members')
    pg.click('[data-act="add-member"]')
    pg.wait_for_timeout(180)
    go_back_wait()
    rec('5-앞으로가기', '(준비) 뒤로가기 → 모달 닫힘', pg.locator('.sheet').count() == 0 and tab_id() == 'members', pg.locator('.sheet').count())
    go_fwd_wait()
    rec('5-앞으로가기', 'page.go_forward() → 닫았던 모달 다시 열림', pg.locator('.sheet').count() == 1 and '회원 추가' in pg.inner_text('.sheet-h') and tab_id() == 'members', (pg.locator('.sheet').count(), pg.inner_text('.sheet-h')[:40] if pg.locator('.sheet').count() else ''))
    go_back_wait()
    rec('5-앞으로가기', '다시 뒤로가기 → 모달 닫힘', pg.locator('.sheet').count() == 0, pg.locator('.sheet').count())

    # ── 6. 상세 → 편집 시트 → 삭제 확인(중첩 모달) : 뒤로가기 순서 ──
    boot_fresh('owner')
    tab('partners')
    pg.click('.pcard[data-act="open-partner"]')
    pg.wait_for_timeout(200)
    rec('6-중첩모달', '(준비) 협력사 상세 열림', pg.locator('.det-title').count() == 1 and depth() == 2, (pg.locator('.det-title').inner_text() if pg.locator('.det-title').count() else '', depth()))
    pg.locator('.mrow[data-act="edit-pmember"]').first.locator('.mm').click()
    pg.wait_for_timeout(180)
    rec('6-중첩모달', '회원 편집 시트 열림', pg.locator('.sheet').count() == 1 and '수정' in pg.inner_text('.sheet-h'), pg.inner_text('.sheet-h')[:60] if pg.locator('.sheet').count() else '')
    pg.click('.sheet [data-act="ask-delete-pmember"]')
    pg.wait_for_timeout(180)
    rec('6-중첩모달', '삭제 확인 시트(중첩) 열림', pg.locator('.sheet').count() == 1 and '회원 삭제' in pg.inner_text('.sheet-h'), pg.inner_text('.sheet-h')[:60] if pg.locator('.sheet').count() else '')
    go_back_wait()
    rec('6-중첩모달', '뒤로가기 1회 → 확인 시트만 닫힘 (회원 편집 시트 유지)', pg.locator('.sheet').count() == 1 and '수정' in pg.inner_text('.sheet-h') and pg.locator('.det-title').count() == 1, pg.inner_text('.sheet-h')[:60] if pg.locator('.sheet').count() else 'no sheet')
    go_back_wait()
    rec('6-중첩모달', '뒤로가기 2회 → 편집 시트 닫힘 (상세 유지)', pg.locator('.sheet').count() == 0 and pg.locator('.det-title').count() == 1 and tab_id() == 'partners', (pg.locator('.sheet').count(), pg.locator('.det-title').count()))
    go_back_wait()
    rec('6-중첩모달', '뒤로가기 3회 → 상세 닫힘 (협력사 목록)', pg.locator('.det-title').count() == 0 and tab_id() == 'partners' and pg.locator('.pcard').count() >= 3, (pg.locator('.det-title').count(), pg.locator('.pcard').count()))
    rec('6-중첩모달', '뒤로가기 후 depth 1 · [← 이전] 표시', depth() == 1 and not back_btn().is_hidden(), (depth(), back_btn().is_hidden()))

    # 상세 뷰의 ‹ 협력사 버튼도 뒤로가기
    pg.click('.pcard[data-act="open-partner"]')
    pg.wait_for_timeout(200)
    pg.click('button.back')
    pg.wait_for_timeout(260)
    rec('6-중첩모달', '상세의 [‹ 협력사] 버튼 → 협력사 목록 복귀', pg.locator('.det-title').count() == 0 and tab_id() == 'partners' and pg.locator('.pcard').count() >= 3)

    # ── 7. Escape: 모달 닫기 · 모달 없으면 이전 화면 ──
    boot_fresh('owner')
    tab('partners')
    pg.click('[data-act="add-partner"]')
    pg.wait_for_timeout(180)
    pg.keyboard.press('Escape')
    pg.wait_for_timeout(260)
    rec('7-Escape', 'Escape → 열린 모달 닫기 (협력사 탭 유지)', pg.locator('.sheet').count() == 0 and tab_id() == 'partners' and depth() == 1, (pg.locator('.sheet').count(), tab_id(), depth()))
    pg.keyboard.press('Escape')
    pg.wait_for_timeout(260)
    rec('7-Escape', '모달 없을 때 Escape → 이전 화면(요약) 복귀', tab_id() == 'summary' and depth() == 0, (tab_id(), depth()))

    # ── 8. Ctrl+B: 입력창 밖 = 뒤로가기 / 입력창 안 = 동작 안 함 ──
    boot_fresh('owner')
    tab('partners')
    pg.click('[data-act="add-partner"]')
    pg.wait_for_timeout(180)
    pg.fill('#f-name', '테스트')
    pg.focus('#f-name')
    pg.keyboard.press('Control+b')
    pg.wait_for_timeout(220)
    rec('8-CtrlB', 'Ctrl+B (입력창 안) → 뒤로가지 않음 (모달 유지)', pg.locator('.sheet').count() == 1 and depth() == 2, (pg.locator('.sheet').count(), depth()))
    pg.keyboard.press('Escape')
    pg.wait_for_timeout(240)
    pg.keyboard.press('Control+b')
    pg.wait_for_timeout(260)
    rec('8-CtrlB', 'Ctrl+B (입력창 밖) → 이전 화면(요약) 복귀', tab_id() == 'summary' and depth() == 0, (tab_id(), depth()))

    # ── 9. Backspace: 뒤로가기로 동작하지 않음 · 입력창 안에서는 글자 삭제 ──
    boot_fresh('owner')
    tab('partners')
    pg.keyboard.press('Backspace')
    pg.wait_for_timeout(260)
    rec('9-Backspace', 'Backspace (입력창 밖) → 뒤로가지 않음 (협력사 유지)', tab_id() == 'partners' and depth() == 1, (tab_id(), depth()))
    pg.click('[data-act="add-partner"]')
    pg.wait_for_timeout(180)
    pg.fill('#f-name', '가나다')
    pg.focus('#f-name')
    pg.keyboard.press('Backspace')
    pg.wait_for_timeout(220)
    rec('9-Backspace', 'Backspace (입력창 안) → 글자 삭제만 (모달 유지 · 값 "가나")', pg.input_value('#f-name') == '가나' and pg.locator('.sheet').count() == 1 and depth() == 2, (pg.input_value('#f-name'), pg.locator('.sheet').count(), depth()))
    pg.fill('#f-memo', '메모내용')
    pg.focus('#f-memo')
    pg.keyboard.press('Backspace')
    pg.wait_for_timeout(150)
    rec('9-Backspace', 'Backspace (textarea 안) → 글자 삭제만 (모달 유지)', pg.input_value('#f-memo') == '메모내' and pg.locator('.sheet').count() == 1, (pg.input_value('#f-memo'), pg.locator('.sheet').count()))
    # select(구분)에 포커스가 있어도 Ctrl+B 무시
    pg.focus('#f-kind')
    pg.keyboard.press('Control+b')
    pg.wait_for_timeout(220)
    rec('8-CtrlB', 'Ctrl+B (숨은 input/select 포커스) → 동작 안 함', pg.locator('.sheet').count() == 1, pg.locator('.sheet').count())

    # ── 11. 역할 전환(데모): 뒤로가기 → 이전 역할 화면 복귀 ──
    boot_fresh('owner')
    pg.click('.role-btn')
    pg.wait_for_timeout(200)
    rec('11-역할전환', '(준비) 역할 전환 시트 열림(depth 1)', pg.locator('.sheet').count() == 1 and depth() == 1, (pg.locator('.sheet').count(), depth()))
    pg.click('.roleopt[data-role="sub_admin"]')
    pg.wait_for_timeout(280)
    rec('11-역할전환', '서브 관리자로 전환 (시트 자리를 새 역할 화면이 대체)', '서브' in pg.inner_text('.role-btn') and pg.locator('.sheet').count() == 0 and depth() == 1, (pg.inner_text('.role-btn'), depth()))
    pg.click('[data-act="nav-back"]')
    pg.wait_for_timeout(320)
    rec('11-역할전환', '뒤로가기 → 이전 역할(메인 관리자) 화면 복귀', '메인' in pg.inner_text('.role-btn') and pg.locator('button.tab[data-tab="settings"]').count() == 1, pg.inner_text('.role-btn'))

    # ── 12. 390px 가로 넘침 · 콘솔 오류 ──
    boot_fresh('owner')
    tab('partners')
    ov1 = pg.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    pg.click('.pcard[data-act="open-partner"]')
    pg.wait_for_timeout(200)
    ov2 = pg.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    pg.click('[data-act="add-pmember"]')
    pg.wait_for_timeout(200)
    ov3 = pg.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
    rec('12-레이아웃', '390px 가로 넘침 0 ([← 이전] 버튼·상세·모달 포함)', ov1[0] <= ov1[1] and ov2[0] <= ov2[1] and ov3[0] <= ov3[1], [ov1, ov2, ov3])
    try:
        pg.screenshot(path=str(ROOT / 'screenshots' / 'back_nav_detail_sheet.png'))
        rec('12-레이아웃', '스크린샷 back_nav_detail_sheet.png 저장', True)
    except Exception as e:  # noqa: BLE001
        rec('12-레이아웃', '스크린샷 저장', False, str(e))

    rec('13-콘솔', '콘솔 에러 0 · pageerror 0', len(errors) == 0, errors)
    browser.close()

fails = [r for r in results if not r['pass']]
summary = {'total': len(results), 'pass': len(results) - len(fails), 'fail': len(fails), 'failed': fails}
(OUT / 'qa_back_nav_results.json').write_text(json.dumps({'summary': summary, 'results': results}, ensure_ascii=False, indent=2), encoding='utf-8')
print(f"\n=== BACK NAV TOTAL {len(results)} · PASS {len(results) - len(fails)} · FAIL {len(fails)} ===")
if fails:
    for f in fails:
        print('FAILED:', f['scenario'], f['step'], f['detail'])
sys.exit(1 if fails else 0)

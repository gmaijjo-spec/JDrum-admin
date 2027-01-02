#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""JDrum 관리자 라이브 GitHub Pages — 뒤로가기 내비게이션 스모크 검증 (Playwright 390px).

  라이브: https://gmaijjo-spec.github.io/JDrum-admin/ (?demo=1 체험 모드)
  1) 라이브 HTTP 200 · 배포본에 뒤로가기 코드 반영(nav-back 버튼 / 히스토리 상태)
  2) 첫 화면 [← 이전] 숨김 → 탭 이동 시 표시(44px 이상)
  3) 탭 → 모달 열기 → page.go_back() = 모달만 먼저 닫힘 → [← 이전] = 이전 탭 → 첫 화면 복귀
  4) Escape = 모달 닫기 · Ctrl+B(입력창 밖) = 이전 화면 · Backspace = 뒤로가지 않음
  5) 콘솔 JS 오류 0
"""
import datetime
import json
import os
import pathlib
import sys

from playwright.sync_api import sync_playwright

URL = os.environ.get('JDRUM_LIVE_URL', 'https://gmaijjo-spec.github.io/JDrum-admin/') + '?demo=1'
ROOT = pathlib.Path('/workspace/work/jdrum-admin-web')
OUT = ROOT / 'qa' / 'qa_live_back_nav_results.json'

results = []


def rec(step, ok, detail=''):
    results.append({'step': step, 'pass': bool(ok), 'detail': str(detail)[:500]})
    print(('PASS ' if ok else 'FAIL ') + step + (f' — {str(detail)[:240]}' if detail != '' else ''), flush=True)


errors = []
with sync_playwright() as p:
    b = p.chromium.launch(env={**os.environ, 'LD_LIBRARY_PATH': '/workspace/.cache/sysroot/usr/lib/x86_64-linux-gnu'})
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='ko-KR')
    pg = ctx.new_page()
    pg.on('console', lambda m: errors.append('console: ' + m.text) if (m.type == 'error' and 'Failed to load resource' not in m.text) else None)
    pg.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))

    resp = pg.goto(URL, wait_until='load')
    pg.wait_for_selector('.role-btn', timeout=20000)
    pg.wait_for_timeout(600)
    rec('라이브 HTTP 200 · ?demo=1 체험 모드 진입', resp is not None and resp.status == 200 and '(데모)' in pg.inner_text('body'), (resp.status if resp else None, pg.inner_text('.role-btn')))

    def tab_id():
        el = pg.locator('button.tab[aria-selected="true"]')
        return el.get_attribute('data-tab') if el.count() else ''

    def back_btn():
        return pg.locator('[data-act="nav-back"]')

    def depth():
        return pg.evaluate("() => (history.state && history.state.depth) || 0")

    rec('첫 화면(요약): [← 이전] 숨김 · depth 0', back_btn().is_hidden() and tab_id() == 'summary' and depth() == 0, (back_btn().is_hidden(), tab_id(), depth()))
    pg.click('button.tab[data-tab="partners"]')
    pg.wait_for_timeout(250)
    bb = back_btn().bounding_box()
    rec('탭 협력사 → [← 이전] 표시 · 터치 영역 44px 이상', (not back_btn().is_hidden()) and tab_id() == 'partners' and bb is not None and bb['height'] >= 44 and bb['width'] >= 44, bb)
    pg.click('button.tab[data-tab="members"]')
    pg.wait_for_timeout(250)
    pg.click('[data-act="add-member"]')
    pg.wait_for_timeout(250)
    rec('개인·레슨 모달(회원 추가) 열림 (depth 3)', pg.locator('.sheet').count() == 1 and depth() == 3, (pg.locator('.sheet').count(), depth()))
    pg.go_back()
    pg.wait_for_timeout(350)
    rec('page.go_back() → 모달만 먼저 닫힘 (개인·레슨 탭 유지)', pg.locator('.sheet').count() == 0 and tab_id() == 'members' and depth() == 2, (pg.locator('.sheet').count(), tab_id(), depth()))
    pg.click('[data-act="nav-back"]')
    pg.wait_for_timeout(350)
    rec('[← 이전] 버튼 → 이전 탭(협력사) 복귀', tab_id() == 'partners' and depth() == 1, (tab_id(), depth()))
    pg.click('[data-act="nav-back"]')
    pg.wait_for_timeout(350)
    rec('[← 이전] 버튼 → 첫 화면(요약) 복귀 · 버튼 숨김', tab_id() == 'summary' and back_btn().is_hidden() and depth() == 0, (tab_id(), back_btn().is_hidden(), depth()))
    # Escape · Ctrl+B · Backspace
    pg.click('button.tab[data-tab="partners"]')
    pg.wait_for_timeout(250)
    pg.click('[data-act="add-partner"]')
    pg.wait_for_timeout(250)
    pg.fill('#f-name', '라이브')
    pg.focus('#f-name')
    pg.keyboard.press('Control+b')
    pg.wait_for_timeout(220)
    rec('Ctrl+B (입력창 안) → 뒤로가지 않음', pg.locator('.sheet').count() == 1 and depth() == 2, (pg.locator('.sheet').count(), depth()))
    pg.keyboard.press('Escape')
    pg.wait_for_timeout(320)
    rec('Escape → 모달 닫기 (협력사 탭 유지)', pg.locator('.sheet').count() == 0 and tab_id() == 'partners' and depth() == 1, (pg.locator('.sheet').count(), tab_id(), depth()))
    pg.keyboard.press('Backspace')
    pg.wait_for_timeout(260)
    rec('Backspace (입력창 밖) → 뒤로가지 않음', tab_id() == 'partners' and depth() == 1, (tab_id(), depth()))
    pg.keyboard.press('Control+b')
    pg.wait_for_timeout(320)
    rec('Ctrl+B (입력창 밖) → 이전 화면(요약) 복귀', tab_id() == 'summary' and depth() == 0, (tab_id(), depth()))
    rec('콘솔 JS 오류 0 · pageerror 0', len(errors) == 0, errors[:4])
    b.close()

fails = [r for r in results if not r['pass']]
out = {'url': URL, 'tested_at': datetime.datetime.now().astimezone().isoformat(timespec='seconds'), 'total': len(results), 'pass': len(results) - len(fails), 'fail': len(fails), 'failed': fails, 'results': results, 'js_errors': errors}
OUT.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding='utf-8')
print(f"\n=== LIVE BACK NAV (JDrum-admin) TOTAL {len(results)} · PASS {len(results) - len(fails)} · FAIL {len(fails)} ===")
sys.exit(1 if fails else 0)

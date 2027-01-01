#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""라이브 GitHub Pages (https://gmaijjo-spec.github.io/JDrum-admin/) 최종 검증 — Playwright 390px."""
import json, os, pathlib, sys
from playwright.sync_api import sync_playwright

URL = 'https://gmaijjo-spec.github.io/JDrum-admin/'
ROOT = pathlib.Path('/workspace/work/jdrum-admin-web')
results = []
def rec(step, ok, detail=''):
    results.append({'step': step, 'pass': bool(ok), 'detail': str(detail)[:400]})
    print(('PASS ' if ok else 'FAIL ') + step + (f' — {str(detail)[:240]}' if detail else ''), flush=True)

errors = []
with sync_playwright() as p:
    b = p.chromium.launch(env={**os.environ, 'LD_LIBRARY_PATH': '/workspace/.cache/sysroot/usr/lib/x86_64-linux-gnu'})
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='ko-KR')
    pg = ctx.new_page()
    pg.on('console', lambda m: errors.append('console: ' + m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    resp = pg.goto(URL, wait_until='load')
    pg.wait_for_timeout(500)
    rec('라이브 HTTP 200', resp is not None and resp.status == 200, resp.status if resp else None)
    rec('제목', pg.title() == 'JDrum 관리자 · 협력사', pg.title())
    body = pg.inner_text('body')
    rec('(데모) 배지 표시', '(데모)' in body and '체험(데모) 모드' in body)
    rec('기본 권한 배지 메인', '메인' in pg.inner_text('.role-btn'))
    tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('메인 관리자 5탭', tabs == ['summary', 'partners', 'members', 'requests', 'settings'], tabs)
    rec('요약 예상 매출 612,000원', '612,000' in pg.inner_text('#summaryTotal'), pg.inner_text('#summaryTotal'))

    def sw(r):
        pg.click('.role-btn'); pg.wait_for_timeout(150)
        pg.click(f'.roleopt[data-role="{r}"]'); pg.wait_for_timeout(300)

    # 서브 관리자
    sw('sub_admin')
    tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('서브: 3탭(요약·설정 숨김)', tabs == ['partners', 'members', 'requests'] and pg.locator('#summaryHero').count() == 0, tabs)
    rec('서브: 금액 미노출', '원' not in pg.inner_text('#main').replace('원장', '').replace('청구 인원', '').replace('제자', '') or '입금 완료' not in pg.inner_text('#main'))

    # 협력사 회장님
    sw('partner_admin')
    t = pg.inner_text('body')
    rec('협력사: 자기 곳만', '리듬 드럼동호회' in t and '스틱 음악학원' not in t and '원스틱 드럼레슨' not in t)
    rec('협력사: 청구 32,000원·입금 완료', '32,000원' in t and '입금 완료' in t)

    # 제휴 강사
    sw('instructor_admin')
    t = pg.inner_text('body')
    rec('제휴 강사: 우리 제자 6명·타사 숨김', pg.locator('.mrow[data-act="edit-pmember"]').count() == 6 and '리듬 드럼동호회' not in t)
    pg.click('button.tab[data-tab="bill"]'); pg.wait_for_timeout(250)
    bt = pg.inner_text('#main')
    rec('제휴 강사: 이번 달 정산 500,000원·강사료 750,000원', '500,000원' in bt and '750,000원' in bt, bt[:120].replace('\n', ' | '))
    rec('제휴 강사: 악보 이용료 임대료에 무료 포함 배지', 'JDrum 악보 이용료는 임대료에 무료 포함' in bt)
    rec('제휴 강사: 회원비 구성 150,000×2 … 300,000×1', '150,000원 × 2명' in bt and '300,000원 × 1명' in bt)
    pg.click('button.tab[data-tab="our"]'); pg.wait_for_timeout(200)
    pg.click('[data-act="add-pmember"]'); pg.wait_for_timeout(200)
    pv = {}
    okq = True
    for fee, rent, pay in [('150000', '50,000원', '100,000원'), ('200000', '100,000원', '100,000원'), ('250000', '100,000원', '150,000원'), ('300000', '100,000원', '200,000원')]:
        pg.click(f'.quickfees button[data-fee="{fee}"]'); pg.wait_for_timeout(80)
        txt = pg.inner_text('#feePreview')
        pv[fee] = txt.split('\n')[0]
        okq = okq and ('임대료 ' + rent) in txt and ('강사료 ' + pay) in txt
    rec('제휴 강사: 정산 공식 15/20/25/30만 미리보기 PASS', okq, pv)

    rec('콘솔 에러 0', len(errors) == 0, errors)
    b.close()

fails = [r for r in results if not r['pass']]
(ROOT / 'qa' / 'qa_live_results.json').write_text(json.dumps({'url': URL, 'total': len(results), 'fail': len(fails), 'results': results}, ensure_ascii=False, indent=2), encoding='utf-8')
print(f"\n=== LIVE TOTAL {len(results)} · PASS {len(results)-len(fails)} · FAIL {len(fails)} ===")
sys.exit(1 if fails else 0)

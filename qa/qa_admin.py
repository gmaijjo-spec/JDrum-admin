#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""JDrum 관리자·협력사 별도 웹앱 — Playwright 390px 모바일 종합 검증.

검증 항목
  1) 데모 모드 진입 · (데모) 배지 · 메인 관리자 5탭
  2) 요약 금액(612,000원) · 입금/미입금 · 미입금 목록
  3) 협력사 3유형 · 필터 · 제휴 강사 정산(임대 500,000 / 강사료 750,000) · 악보 이용료 무료 포함 배지
  4) 제휴 강사 정산 공식 15만/20만/25만/30만 (빠른 버튼 미리보기 + 설정 실시간 예시표)
  5) 제자 추가/삭제 · 요금 기준 수정 저장 · 실시간 재계산 · 감사 로그
  6) 4개 역할 전환 + 권한 숨김(요약·설정·타사·금액·삭제) + 역할별 동작
  7) 요청 큐 등록 · (예시)/(테스트) 제외 배지 · 우선순위/상태 변경 권한
  8) Supabase 연결 폼 검증(service_role 키 거부)
  9) 콘솔 에러 0 · 스크린샷 3장 저장
"""
import json, os, pathlib, re, sys, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path('/workspace/work/jdrum-admin-web')
SHOTS = ROOT / 'screenshots'
OUT = ROOT / 'qa'
SHOTS.mkdir(parents=True, exist_ok=True)
PORT = 8766

Handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
Handler = functools.partial(Quiet, directory=str(ROOT))

class Srv(socketserver.TCPServer):
    allow_reuse_address = True

threading.Thread(target=lambda: Srv(('127.0.0.1', PORT), Handler).serve_forever(), daemon=True).start()

URL = f'http://127.0.0.1:{PORT}/index.html'
results = []
def rec(scn, step, ok, detail=''):
    results.append({'scenario': scn, 'step': step, 'pass': bool(ok), 'detail': str(detail)[:600]})
    print(('PASS ' if ok else 'FAIL ') + f'[{scn}] {step}' + (f' — {str(detail)[:300]}' if detail else ''), flush=True)

def won_nums(s):
    out = []
    for m in re.finditer(r'([\d,]+)\s*원', s or ''):
        out.append(int(m.group(1).replace(',', '')))
    return out

errors = []
with sync_playwright() as p:
    browser = p.chromium.launch(env={**os.environ, 'LD_LIBRARY_PATH': '/workspace/.cache/sysroot/usr/lib/x86_64-linux-gnu'})
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='ko-KR')
    pg = ctx.new_page()
    pg.on('console', lambda m: errors.append('console: ' + m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    pg.on('dialog', lambda d: d.dismiss())

    def boot_fresh(role='owner'):
        # config.js에 실제 Supabase 연결이 들어 있어도 데모 모드로 검증하도록 FORCE_DEMO 표시를 넣는다.
        pg.goto(URL, wait_until='load')
        pg.evaluate("(role) => { localStorage.clear(); localStorage.setItem('jdrum_admin_role', role); localStorage.setItem('jdrum_admin_demo_force', '1'); }", role)
        pg.reload(wait_until='load')
        pg.wait_for_timeout(250)

    def body():
        return pg.inner_text('body')

    def main_text():
        return pg.inner_text('#main')

    def tab(t):
        pg.click(f'button.tab[data-tab="{t}"]')
        pg.wait_for_timeout(150)

    def switch_role(r):
        pg.click('.role-btn')
        pg.wait_for_timeout(120)
        pg.click(f'.roleopt[data-role="{r}"]')
        pg.wait_for_timeout(200)

    # ───────────────────────────────────────────────
    # 1. 데모 모드 · 메인 관리자 5탭
    # ───────────────────────────────────────────────
    boot_fresh('owner')
    t = body()
    rec('1-데모진입', '(데모) 배지 표시', '(데모)' in t, t[:80])
    rec('1-데모진입', '권한 배지 메인', '메인' in pg.inner_text('.role-btn'))
    tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('1-데모진입', '메인 관리자 6탭(4층 연습실 포함)', tabs == ['summary', 'partners', 'members', 'room', 'requests', 'settings'], tabs)
    rec('1-데모진입', '요약 타이틀', pg.inner_text('.pt') == '요약', pg.inner_text('.pt'))

    # ───────────────────────────────────────────────
    # 2. 요약 금액 (4층 연습실 월회원 6명 × 100,000 = 600,000 포함)
    # ───────────────────────────────────────────────
    total = pg.inner_text('#summaryTotal')
    paid = pg.inner_text('#summaryPaid')
    unpaid = pg.inner_text('#summaryUnpaid')
    rec('2-요약', '예상 매출 1,212,000원', '1,212,000' in total, total)
    rec('2-요약', '입금 완료 446,000원', '446,000' in paid, paid)
    rec('2-요약', '미입금 766,000원', '766,000' in unpaid, unpaid)
    bd = pg.inner_text('#summaryBreakdown')
    rec('2-요약', '항목별: 동호회 32,000', '동호회' in bd and '32,000원' in bd, bd[:120])
    rec('2-요약', '항목별: 학원 52,000', '52,000원' in bd)
    rec('2-요약', '항목별: 제휴 강사 임대료 500,000', '500,000원' in bd, bd[-160:])
    rec('2-요약', '항목별: 개인 28,000', '28,000원' in bd)
    rec('2-요약', '항목별: 4층 연습실 월회원 600,000 (완납 4/6명 · 악보권한 활성 4명)', '4층 연습실 월회원' in bd and '600,000원' in bd and '완납 4/6명' in bd and '악보권한 활성 4명' in bd, bd)
    rec('2-요약', '항목별: 레슨회원 무료', '무료' in bd)
    ub = pg.inner_text('body')
    rec('2-요약', '미입금 목록에 학원 52,000', '스틱 음악학원' in ub and '52,000원' in ub)
    rec('2-요약', '미입금 목록에 제휴 강사 임대료 500,000 · 확인 요청됨', '원스틱 드럼레슨' in ub and '입금 확인 요청됨' in ub)
    rec('2-요약', '미입금 목록에 개인회원 03 7,000원', '개인회원 03' in ub)
    rec('2-요약', '미입금 목록에 4층 연습실 미납 2명(05·06) 100,000원 · 완납 처리 버튼', pg.locator('[data-room-bill]').count() == 2 and '연습실회원 05' in ub and '연습실회원 06' in ub and pg.locator('[data-room-bill] [data-act="room-pay"]').count() == 2)
    stat = pg.inner_text('#summaryStatus')
    rec('2-요약', '입금 현황 3구분(완료 7건/확인 1건/미입금 5건)', '7건' in stat and '1건' in stat and '5건' in stat and '확인 요청' in stat and '미입금 대기' in stat, stat.replace('\n', ' | '))

    # ───────────────────────────────────────────────
    # 3. 협력사 목록 · 필터
    # ───────────────────────────────────────────────
    tab('partners')
    pt = main_text()
    rec('3-협력사', '3개 유형 모두 표시', all(x in pt for x in ['동호회', '학원', '제휴 강사', '리듬 드럼동호회', '스틱 음악학원', '원스틱 드럼레슨']))
    rec('3-협력사', '협력사 추가 버튼(owner)', pg.locator('[data-act="add-partner"]').count() == 1)
    rec('3-협력사', '제휴 강사 카드 임대료 500,000원·강사료 750,000원', '500,000원' in pt and '750,000원' in pt)
    rec('3-협력사', '미입금 필터 존재(owner)', pg.locator('.chip[data-f="unpaid"]').count() == 1)
    pg.click('.chip[data-f="club"]')
    pg.wait_for_timeout(120)
    pc = pg.locator('.pcard').count()
    rec('3-협력사', '동호회 필터 → 1곳', pc == 1 and '리듬 드럼동호회' in main_text(), pc)
    pg.click('.chip[data-f="unpaid"]')
    pg.wait_for_timeout(120)
    pc2 = pg.locator('.pcard').count()
    rec('3-협력사', '미입금 필터 → 2곳(학원·제휴 강사)', pc2 == 2, pc2)
    pg.click('.chip[data-f="all"]')
    pg.wait_for_timeout(120)

    # ───────────────────────────────────────────────
    # 4. 제휴 강사 상세 · 정산 공식
    # ───────────────────────────────────────────────
    pg.click('.pcard[data-id="demo-inst"]')
    pg.wait_for_timeout(150)
    dt = main_text()
    rec('4-제휴강사', '상세: 이번 달 정산 · 제자 6명', '이번 달 정산' in dt and '6명' in dt)
    rec('4-제휴강사', '연습실 임대료 (청구액) 500,000원', '연습실 임대료 (청구액)' in dt and '500,000원' in dt)
    rec('4-제휴강사', '강사료 정산 750,000원', '강사료 정산' in dt and '750,000원' in dt)
    rec('4-제휴강사', '회원비 구성 150,000×2 … 300,000×1', '150,000원 × 2명' in dt and '300,000원 × 1명' in dt)
    rec('4-제휴강사', '악보 이용료 임대료에 무료 포함 배지', 'JDrum 악보 이용료는 임대료에 무료 포함' in dt, pg.inner_text('.freebadge') if pg.locator('.freebadge').count() else '')
    member_rows = pg.locator('.mrow[data-act="edit-pmember"]').count()
    rec('4-제휴강사', '제자 6명 행', member_rows == 6, member_rows)
    row0 = pg.locator('.mrow[data-act="edit-pmember"]').nth(0).inner_text()
    rec('4-제휴강사', '제자 01: 15만 → 임대 50,000 / 강사 100,000', '150,000원' in row0 and '임대 50,000원' in row0 and '강사 100,000원' in row0, row0.replace('\n', ' | '))

    # 4-1) 제자 추가 시트에서 공식 4단계
    pg.click('[data-act="add-pmember"]')
    pg.wait_for_timeout(120)
    expect = {
        '150000': ('50,000원', '100,000원'),
        '200000': ('100,000원', '100,000원'),
        '250000': ('100,000원', '150,000원'),
        '300000': ('100,000원', '200,000원'),
    }
    ok_all = True
    detail_all = []
    for fee, (rent, pay) in expect.items():
        pg.click(f'.quickfees button[data-fee="{fee}"]')
        pg.wait_for_timeout(60)
        pv = pg.inner_text('#feePreview')
        val = pg.input_value('#f-fee')
        good = ('임대료 ' + rent) in pv and ('강사료 ' + pay) in pv and val == fee
        ok_all = ok_all and good
        detail_all.append(f'{fee}: {pv[:70]}')
    rec('4-정산공식', '빠른 버튼 15/20/25/30만 미리보기 정확', ok_all, ' || '.join(detail_all))

    # 4-2) 제자 추가 (300,000) → 정산 600,000 / 950,000
    pg.click('.quickfees button[data-fee="300000"]')
    pg.fill('#f-name', '제자 07')
    pg.fill('#f-last4', '0703')
    pg.fill('#f-note', 'QA 추가')
    pg.click('form[data-form="pmember"] button[type="submit"]')
    pg.wait_for_timeout(250)
    dt2 = main_text()
    rec('4-제휴강사', '제자 07 추가 → 제자 7명', '제자 07' in dt2 and pg.locator('.mrow[data-act="edit-pmember"]').count() == 7)
    rec('4-제휴강사', '추가 후 임대료 600,000원 · 강사료 950,000원', '600,000원' in dt2 and '950,000원' in dt2, [x for x in won_nums(dt2) if x in (500000, 600000, 750000, 950000)])

    # 4-3) 제자 07 삭제 (owner) → 원복
    pg.locator('.mrow[data-act="edit-pmember"]', has_text='제자 07').locator('.mm').click()
    pg.wait_for_timeout(120)
    rec('4-제자삭제', 'owner 편집 시트에 삭제 버튼', pg.locator('[data-act="ask-delete-pmember"]').count() == 1)
    pg.click('[data-act="ask-delete-pmember"]')
    pg.wait_for_timeout(120)
    rec('4-제자삭제', '삭제 확인 시트', '되돌릴 수 없습니다' in pg.inner_text('.sheet'))
    pg.click('[data-act="confirm-yes"]')
    pg.wait_for_timeout(250)
    dt3 = main_text()
    rec('4-제자삭제', '삭제 후 6명 · 500,000원 원복', '제자 07' not in dt3 and '500,000원' in dt3 and pg.locator('.mrow[data-act="edit-pmember"]').count() == 6)

    # 4-4) 제자 휴회/복귀
    pg.locator('.mrow[data-act="edit-pmember"]').nth(5).locator('button[data-act="toggle-pmember"]').click()
    pg.wait_for_timeout(250)
    dt4 = main_text()
    # 30만 제자 휴회 → 임대 400,000 / 강사 550,000
    rec('4-제자휴회', '30만 제자 휴회 → 임대 400,000원 · 강사료 550,000원', '400,000원' in dt4 and '550,000원' in dt4, [x for x in won_nums(dt4) if x in (400000, 550000, 500000, 750000)])
    rec('4-제자휴회', '휴회 배지·복귀 버튼 표시', '복귀' in dt4)
    pg.locator('.mrow[data-act="edit-pmember"]', has_text='제자 06').locator('button[data-act="toggle-pmember"]').click()
    pg.wait_for_timeout(250)
    dt5 = main_text()
    rec('4-제자휴회', '복귀 후 500,000원 · 750,000원 원복', '500,000원' in dt5 and '750,000원' in dt5)

    # 4-5) 입금 확인 요청(제휴 강사) 상태 → owner 입금 확정 → 취소
    rec('4-입금', 'owner 상세에 입금 확정 버튼', '입금 확정' in pg.inner_text('#billCard'))
    pg.click('#billCard button[data-op="confirm"]')
    pg.wait_for_timeout(250)
    rec('4-입금', '입금 확정 → 입금 완료 배지·취소 버튼', '입금 완료' in pg.inner_text('#billCard') and pg.locator('#billCard button[data-op="unconfirm"]').count() == 1)
    pg.click('#billCard button[data-op="unconfirm"]')
    pg.wait_for_timeout(250)
    rec('4-입금', '입금 확정 취소 → 미입금 상태로 복귀', '미입금' in pg.inner_text('#billCard') and pg.locator('#billCard button[data-op="confirm"]').count() == 1)

    # 협력사 정보 수정(owner)
    pg.click('[data-act="edit-partner"]')
    pg.wait_for_timeout(120)
    pg.fill('#f-memo', '개인 레슨 제자 6명 · QA 메모')
    pg.click('form[data-form="partner"] button[type="submit"]')
    pg.wait_for_timeout(250)
    rec('4-협력사수정', 'owner 협력사 메모 수정 반영', 'QA 메모' in main_text())

    # 협력사 추가(owner) → 신규 동호회 → 목록 확인 → 삭제
    pg.click('button.back')
    pg.wait_for_timeout(150)
    pg.click('[data-act="add-partner"]')
    pg.wait_for_timeout(120)
    pg.click('.seg button[data-kind="academy"]')
    pg.wait_for_timeout(60)
    rec('4-협력사추가', '유형 전환 시 강사 힌트/라벨 변경', pg.locator('#kindHint').is_hidden() and pg.inner_text('#kindHeadLbl') == '원장 이름')
    pg.click('.seg button[data-kind="instructor"]')
    pg.wait_for_timeout(60)
    rec('4-협력사추가', '제휴 강사 선택 시 힌트 표시', pg.locator('#kindHint').is_visible() and pg.inner_text('#kindHeadLbl') == '강사 이름')
    pg.click('.seg button[data-kind="club"]')
    pg.fill('#f-name', 'QA 테스트 동호회')
    pg.fill('#f-manager', '테스트 회장')
    pg.click('form[data-form="partner"] button[type="submit"]')
    pg.wait_for_timeout(250)
    rec('4-협력사추가', '신규 동호회 카드 표시(기본 30,000원)', 'QA 테스트 동호회' in main_text() and pg.locator('.pcard').count() == 4 and '30,000원' in main_text())
    pg.click('.pcard:has-text("QA 테스트 동호회")')
    pg.wait_for_timeout(150)
    pg.click('[data-act="ask-delete-partner"]')
    pg.wait_for_timeout(120)
    pg.click('[data-act="confirm-yes"]')
    pg.wait_for_timeout(250)
    rec('4-협력사삭제', '협력사 삭제 → 3곳으로 원복', pg.locator('.pcard').count() == 3 and 'QA 테스트 동호회' not in main_text())

    # ───────────────────────────────────────────────
    # 5. 개인·레슨 (owner)
    # ───────────────────────────────────────────────
    tab('members')
    mt = main_text()
    rec('5-개인레슨', '개인 악보회원 4명 · 레슨회원 8명(4층 연습실 월회원 6명 포함)', '개인 악보회원' in mt and '레슨회원' in mt and '4명' in mt and '8명' in mt)
    rec('5-개인레슨', '월 7,000원 기준 표시', '7,000원' in mt)
    rec('5-개인레슨', '개인회원 03 미입금 · 입금 확정 버튼', pg.locator('.mrow[data-mem="demo-m-p3"] [data-op="confirm"]').count() == 1)
    rec('5-개인레슨', '레슨회원 무료 태그 8명', pg.locator('#lessonCard .tag.t-free').count() == 8)
    rec('5-개인레슨', '4층 연습실 월회원 배지(6명)', pg.locator('#lessonCard .tag.t-room').count() == 6)
    # 회원 추가 → 8000원? 일단 7000 기준으로 추가 후 삭제
    pg.click('[data-act="add-member"]')
    pg.wait_for_timeout(120)
    pg.click('#mKindSeg button[data-kind="personal"]')
    pg.fill('#f-name', 'QA 개인회원')
    pg.fill('#f-phone', '010-0000-0999')
    pg.click('form[data-form="member"] button[type="submit"]')
    pg.wait_for_timeout(250)
    rec('5-개인레슨', '개인회원 추가 → 5명 · 요약 반영 준비', 'QA 개인회원' in main_text() and pg.locator('#personalCard .mrow').count() == 5)
    pg.locator('.mrow[data-mem]', has_text='QA 개인회원').locator('.mm').click()
    pg.wait_for_timeout(120)
    rec('5-개인레슨', 'owner 회원 편집 시트에 삭제 버튼', pg.locator('[data-act="ask-delete-member"]').count() == 1)
    pg.click('[data-act="ask-delete-member"]')
    pg.wait_for_timeout(120)
    pg.click('[data-act="confirm-yes"]')
    pg.wait_for_timeout(250)
    rec('5-개인레슨', '회원 삭제 → 4명 원복', 'QA 개인회원' not in main_text() and pg.locator('#personalCard .mrow').count() == 4)
    # 입금 확정 → 요약 반영 → 되돌리기
    pg.locator('.mrow[data-mem="demo-m-p3"] [data-op="confirm"]').click()
    pg.wait_for_timeout(250)
    rec('5-개인레슨', '개인회원 03 입금 확정', '입금 완료' in pg.locator('.mrow[data-mem="demo-m-p3"]').inner_text())
    tab('summary')
    rec('5-개인레슨', '요약 입금 완료 453,000원(446,000+7,000)', '453,000' in pg.inner_text('#summaryPaid'), pg.inner_text('#summaryPaid'))
    tab('members')
    pg.locator('.mrow[data-mem="demo-m-p3"] [data-op="unconfirm"]').click()
    pg.wait_for_timeout(250)
    rec('5-개인레슨', '입금 확정 취소 → 미입금', '미입금' in pg.locator('.mrow[data-mem="demo-m-p3"]').inner_text())

    # ───────────────────────────────────────────────
    # 6. 설정: 요금 기준 실시간 예시 · 저장 · 감사 로그 · Supabase 폼 검증
    # ───────────────────────────────────────────────
    tab('settings')
    ex = pg.inner_text('#exWrap')
    rows = {}
    for fee in ('150000', '200000', '250000', '300000'):
        rows[fee] = pg.inner_text(f'#exWrap [data-ex-fee="{fee}"]')
    rec('6-설정', '실시간 예시표 15만→50,000/100,000', '50,000원' in rows['150000'] and '100,000원' in rows['150000'], rows['150000'].replace('\n', ' '))
    rec('6-설정', '실시간 예시표 20만→100,000/100,000', rows['200000'].count('100,000원') == 2, rows['200000'].replace('\n', ' '))
    rec('6-설정', '실시간 예시표 25만→100,000/150,000', '100,000원' in rows['250000'] and '150,000원' in rows['250000'], rows['250000'].replace('\n', ' '))
    rec('6-설정', '실시간 예시표 30만→100,000/200,000', '100,000원' in rows['300000'] and '200,000원' in rows['300000'], rows['300000'].replace('\n', ' '))
    rec('6-설정', '동호회 예시 20명→40,000원', '40,000원' in pg.inner_text('[data-ex-club="20"]'), pg.inner_text('[data-ex-club="20"]').replace('\n', ' '))
    # 실시간 입력 반영 (저장 전)
    pg.fill('#r-inst-base', '80000')
    pg.wait_for_timeout(120)
    r15 = pg.inner_text('[data-ex-fee="150000"]')
    rec('6-설정', '강사료 고정 80,000 입력 시 15만→임대 70,000/강사 80,000 (실시간)', '70,000원' in r15 and '80,000원' in r15, r15.replace('\n', ' '))
    pg.fill('#r-inst-base', '100000')
    pg.fill('#r-club-limit', '10')
    pg.wait_for_timeout(120)
    rec('6-설정', '동호회 포함 10명 입력 시 15명→초과 5명·40,000원 (실시간)', '5명' in pg.inner_text('[data-ex-club="15"]') and '40,000원' in pg.inner_text('[data-ex-club="15"]'), pg.inner_text('[data-ex-club="15"]').replace('\n', ' '))
    pg.fill('#r-club-limit', '15')
    pg.wait_for_timeout(100)
    # 요금 기준 저장 (개인 8,000으로) → 요약 재계산 → 원복
    pg.fill('#r-personal', '8000')
    pg.click('#rateForm button[type="submit"]')
    pg.wait_for_timeout(300)
    tab('summary')
    rec('6-설정', '개인 회원비 8,000 저장 → 예상 매출 1,216,000원', '1,216,000' in pg.inner_text('#summaryTotal'), pg.inner_text('#summaryTotal'))
    tab('settings')
    pg.fill('#r-personal', '7000')
    pg.click('#rateForm button[type="submit"]')
    pg.wait_for_timeout(300)
    tab('summary')
    rec('6-설정', '7,000 원복 → 예상 매출 1,212,000원', '1,212,000' in pg.inner_text('#summaryTotal'))
    tab('settings')
    al = pg.inner_text('#auditCard')
    rec('6-설정', '감사 로그에 요금 기준 수정 기록', '요금 기준을 수정했습니다' in al and '메인' in al, al[:140].replace('\n', ' | '))
    rec('6-설정', '감사 로그에 제자 추가/삭제·휴회 기록', ('제자 07' in al) or ('제자 06' in al), al[:60])
    rec('6-설정', 'JDrum 본체 바로가기 링크', pg.get_attribute('#jdrumLink', 'href') == 'https://gmaijjo-spec.github.io/JDrum/')
    # Supabase 폼: 잘못된 URL
    pg.fill('#f-supa-url', 'http://not-supabase')
    pg.fill('#f-supa-key', 'abc')
    pg.click('#supaForm button[type="submit"]')
    pg.wait_for_timeout(150)
    e1 = pg.inner_text('#supaErr')
    rec('6-Supabase', 'http URL 거부', 'https://' in e1, e1)
    # service_role JWT 거부
    import base64
    payload = base64.urlsafe_b64encode(json.dumps({'role': 'service_role', 'iss': 'supabase'}).encode()).decode().rstrip('=')
    fake_sr = 'eyJhbGciOiJIUzI1NiJ9.' + payload + '.sig'
    pg.fill('#f-supa-url', 'https://example.supabase.co')
    pg.fill('#f-supa-key', fake_sr)
    pg.click('#supaForm button[type="submit"]')
    pg.wait_for_timeout(150)
    e2 = pg.inner_text('#supaErr')
    rec('6-Supabase', 'service_role 키 거부', 'service_role' in e2, e2)
    ls_supa = pg.evaluate("() => localStorage.getItem('jdrum_admin_supa')")
    rec('6-Supabase', '거부 시 연결 정보 저장 안 됨', ls_supa is None, ls_supa)
    rec('6-설정', '요금 기준 입력 필드 존재(개인/동호회/학원/제휴 강사 고정액·상한)', all(pg.locator('#' + i).count() == 1 for i in ['r-personal', 'r-club-base', 'r-club-limit', 'r-club-extra', 'r-acad-base', 'r-acad-limit', 'r-acad-extra', 'r-inst-base', 'r-inst-rent-cap']))

    # ───────────────────────────────────────────────
    # 7. 요청 큐 (owner)
    # ───────────────────────────────────────────────
    tab('requests')
    rq = main_text()
    rec('7-요청큐', '(예시)·(테스트) 제외 규칙 안내', '(예시)' in rq and '(테스트)' in rq and '14:00' in rq and '19:00' in rq)
    rec('7-요청큐', '기존 (예시) 곡에 자동 채보 제외 배지', pg.locator('.rcard:has-text("(예시) 샘플 채보곡") .t-excl').count() == 1)
    pg.click('[data-act="add-request"]')
    pg.wait_for_timeout(120)
    pg.fill('#f-title', 'QA Song')
    pg.fill('#f-artist', 'QA Band')
    pg.fill('#f-url', 'youtu.be/abc123')
    pg.fill('#f-note', '테스트 요청')
    pg.click('form[data-form="request"] button[type="submit"]')
    pg.wait_for_timeout(250)
    rec('7-요청큐', '곡 요청 등록 → 카드 표시(URL 보정)', pg.locator('.rcard:has-text("QA Song")').count() == 1 and 'https://youtu.be/abc123' in pg.locator('.rcard:has-text("QA Song")').inner_html())
    rec('7-요청큐', '신규 요청 우선순위 보통·상태 대기', '보통' in pg.locator('.rcard:has-text("QA Song")').inner_text() and '대기' in pg.locator('.rcard:has-text("QA Song")').inner_text())
    pg.click('.rcard:has-text("QA Song") [data-act="req-priority"]')
    pg.wait_for_timeout(250)
    rec('7-요청큐', 'owner 우선순위 높음으로 변경', '높음' in pg.locator('.rcard:has-text("QA Song")').inner_text())
    pg.click('.rcard:has-text("QA Song") [data-act="req-status"][data-status="in_progress"]')
    pg.wait_for_timeout(250)
    rec('7-요청큐', 'owner 상태 채보중으로 변경', '채보중' in pg.locator('.rcard:has-text("QA Song")').inner_text())
    # (테스트) 곡 등록 → 제외 배지
    pg.click('[data-act="add-request"]')
    pg.wait_for_timeout(120)
    pg.fill('#f-title', '(테스트) 확인용 곡')
    pg.click('form[data-form="request"] button[type="submit"]')
    pg.wait_for_timeout(250)
    rec('7-요청큐', '(테스트) 곡 → 자동 채보 제외 배지', pg.locator('.rcard:has-text("(테스트) 확인용 곡") .t-excl').count() == 1)
    # 정렬: 대기(높음)가 채보중·완료보다 위
    order = pg.eval_on_selector_all('.rcard .r-title', 'els => els.map(e => e.textContent)')
    rec('7-요청큐', '대기(높음 오래된 순) 우선 정렬', order[0] == 'Hotel California' and order.index('QA Song') > order.index('Superstition'), order)

    # ───────────────────────────────────────────────
    # 8. 서브 관리자
    # ───────────────────────────────────────────────
    switch_role('sub_admin')
    t = body()
    tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('8-서브', '탭: 협력사·개인·레슨·4층 연습실·요청큐 4개 (요약·설정 없음)', tabs == ['partners', 'members', 'room', 'requests'], tabs)
    rec('8-서브', '권한 배지 서브', '서브' in pg.inner_text('.role-btn'))
    rec('8-서브', '요약/매출 문구 없음', pg.locator('#summaryHero').count() == 0 and '예상 매출' not in t)
    pt = main_text()
    rec('8-서브', '협력사 목록에 금액·입금 상태 숨김', re.search(r'[\d,]+\s*원', pt) is None and '입금' not in pt and '확인 요청' not in pt, pt[:160].replace('\n', ' | '))
    rec('8-서브', '협력사 추가 버튼 없음', pg.locator('[data-act="add-partner"]').count() == 0)
    rec('8-서브', '미입금 필터 없음', pg.locator('.chip[data-f="unpaid"]').count() == 0)
    # 제휴 강사 상세: 금액 카드 없음 + 연락 메모 수정 + 회원 휴회 가능
    pg.click('.pcard[data-id="demo-inst"]')
    pg.wait_for_timeout(150)
    sd = main_text()
    rec('8-서브', '상세에 청구 카드 없음 · 안내 문구', pg.locator('#billCard').count() == 0 and '메인 관리자만 볼 수 있습니다' in sd)
    rec('8-서브', '상세에 금액(원) 미노출', '500,000원' not in sd and '750,000원' not in sd and '월 150,000원' not in sd)
    rec('8-서브', '연락 메모 수정 버튼 존재 · 정보 수정 없음', pg.locator('[data-act="edit-memo"]').count() == 1 and pg.locator('[data-act="edit-partner"]').count() == 0)
    rec('8-서브', '협력사 삭제 버튼 없음', pg.locator('[data-act="ask-delete-partner"]').count() == 0)
    pg.locator('.mrow[data-act="edit-pmember"]').nth(0).locator('.mm').click()
    pg.wait_for_timeout(120)
    rec('8-서브', '회원 편집 시트에 삭제 버튼 없음 · 휴회 전환만', pg.locator('.sheet [data-act="ask-delete-pmember"]').count() == 0 and '메인 관리자만 할 수 있습니다' in pg.inner_text('.sheet'))
    rec('8-서브', '서브 회원 시트에 정산 미리보기 없음', pg.locator('#feePreview').count() == 0)
    pg.click('.sheet [data-act="close-sheet"]')
    pg.wait_for_timeout(100)
    pg.click('[data-act="edit-memo"]')
    pg.wait_for_timeout(120)
    pg.fill('#f-memo', '서브가 수정한 연락 메모')
    pg.click('form[data-form="partner"] button[type="submit"]')
    pg.wait_for_timeout(250)
    rec('8-서브', '연락 메모 수정 저장', '서브가 수정한 연락 메모' in main_text())
    # 서브 회원 휴회 → 복귀
    pg.locator('.mrow[data-act="edit-pmember"]').nth(0).locator('button[data-act="toggle-pmember"]').click()
    pg.wait_for_timeout(250)
    rec('8-서브', '서브 회원 휴회 전환', '휴회' in pg.locator('.mrow[data-act="edit-pmember"]').nth(0).inner_text() or pg.locator('.mrow[data-act="edit-pmember"] .badge.b-pause').count() >= 1)
    pg.locator('.mrow[data-act="edit-pmember"] .badge.b-pause').first.locator('xpath=ancestor::div[@data-act="edit-pmember"]').locator('button[data-act="toggle-pmember"]').click()
    pg.wait_for_timeout(250)
    rec('8-서브', '서브 회원 복귀', pg.locator('.mrow[data-act="edit-pmember"] .badge.b-pause').count() == 0)
    pg.click('button.back')
    pg.wait_for_timeout(150)

    # 개인·레슨: 입금 확인 요청만
    tab('members')
    sm = main_text()
    rec('8-서브', '개인·레슨 금액(7,000원 등) 미노출', '7,000원' not in sm and '개인 악보회원' in sm)
    rec('8-서브', '입금 확정 버튼 없음', pg.locator('[data-op="confirm"]').count() == 0)
    rec('8-서브', '미입금 회원에 입금 확인 요청 버튼', pg.locator('.mrow[data-mem="demo-m-p3"] [data-op="request"]').count() == 1)
    pg.locator('.mrow[data-mem="demo-m-p3"] [data-op="request"]').click()
    pg.wait_for_timeout(250)
    rec('8-서브', '입금 확인 요청 → 확인 요청 배지', '확인 요청' in pg.locator('.mrow[data-mem="demo-m-p3"]').inner_text() and pg.locator('.mrow[data-mem="demo-m-p3"] [data-op="request"]').count() == 0)
    # 서브 회원 추가 (개인) + 휴회
    pg.click('[data-act="add-member"]')
    pg.wait_for_timeout(120)
    rec('8-서브', '회원 추가 시트에 개인 요금 금액 미노출', '7,000' not in pg.inner_text('.sheet'))
    pg.fill('#f-name', 'QA 서브회원')
    pg.click('form[data-form="member"] button[type="submit"]')
    pg.wait_for_timeout(250)
    rec('8-서브', '서브 개인회원 등록 성공', 'QA 서브회원' in main_text())
    # 서브 요청 큐 상태 변경 가능
    tab('requests')
    rec('8-서브', '요청 큐 상태/우선순위 버튼 존재', pg.locator('.r-actions').count() >= 1)
    pg.click('.rcard:has-text("Superstition") [data-act="req-status"][data-status="done"]')
    pg.wait_for_timeout(250)
    rec('8-서브', '서브 요청 상태 변경(완료)', '완료' in pg.locator('.rcard:has-text("Superstition")').inner_text())

    # 서브 — 4층 연습실 탭: 회원 금액 숨김 · 완납/미납 배지 · 완납 체크 버튼 없음 · 예약 수정 가능
    tab('room')
    sr = main_text()
    rec('8-서브', '4층 연습실 탭: 월회원 6명 · 악보 권한 배지 6개', pg.locator('.room-row').count() == 6 and pg.locator('.room-row [data-score-badge]').count() == 6)
    rec('8-서브', '4층 연습실 회원 금액(원) 미노출 · 완납 체크 버튼 없음', re.search(r'[\d,]+\s*원', pg.inner_text('#roomMemberCard')) is None and pg.locator('#roomMemberCard [data-act="room-pay"]').count() == 0, pg.inner_text('#roomMemberCard').replace('\n', ' | ')[:200])
    rec('8-서브', '4층 연습실 월회원 편집·추가 버튼 없음(메인 전용)', pg.locator('[data-act="edit-roommember"], [data-act="add-roommember"]').count() == 0)
    rec('8-서브', '서브 예약 추가 버튼·예약 수정 가능', pg.locator('[data-act="add-booking"]').count() == 1 and pg.locator('[data-act="edit-booking"]').count() >= 1)
    pg.locator('[data-act="edit-booking"]').first.click()
    pg.wait_for_timeout(150)
    rec('8-서브', '예약 수정 시트에 삭제 버튼 없음(메인 전용)', pg.locator('.sheet [data-act="ask-delete-booking"]').count() == 0 and '메인 관리자만' in pg.inner_text('.sheet'))
    pg.click('.sheet [data-act="close-sheet"]')
    pg.wait_for_timeout(100)

    # ───────────────────────────────────────────────
    # 9. 협력사 회장님 (partner_admin)
    # ───────────────────────────────────────────────
    switch_role('partner_admin')
    t = body()
    tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('9-협력사', '탭: 우리 회원·이번 달 청구·연습실·방 관리·요청 큐', tabs == ['our', 'bill', 'prooms', 'requests'], tabs)
    rec('9-협력사', '권한 배지 협력사', '협력사' in pg.inner_text('.role-btn'))
    rec('9-협력사', '자기 곳만 표시(타사 이름 없음)', '리듬 드럼동호회' in t and '스틱 음악학원' not in t and '원스틱 드럼레슨' not in t)
    rec('9-협력사', '설정·요약·개인 탭 없음', '요금 기준' not in t and pg.locator('#summaryHero').count() == 0)
    ot = main_text()
    rec('9-협력사', '우리 회원: 동호회 회원 17명', pg.locator('.mrow[data-act="edit-pmember"]').count() == 17 and '리듬 드럼동호회' in ot)
    rec('9-협력사', '우리 회원: 청구액 32,000원·입금 완료 표시', '32,000원' in ot and '입금 완료' in ot)
    rec('9-협력사', '확인 요청 버튼 없음(이미 입금 완료)', pg.locator('[data-op="request"]').count() == 0)
    rec('9-협력사', '협력사 삭제 버튼 없음', pg.locator('[data-act="ask-delete-partner"]').count() == 0)
    # 회원 추가 → 34,000원 재계산
    pg.click('[data-act="add-pmember"]')
    pg.wait_for_timeout(120)
    pg.fill('#f-name', '신규 회원')
    pg.fill('#f-last4', '1234')
    pg.click('form[data-form="pmember"] button[type="submit"]')
    pg.wait_for_timeout(250)
    rec('9-협력사', '회원 추가 → 18명 · 청구 34,000원', '신규 회원' in main_text() and '34,000원' in main_text(), pg.inner_text('#billCard').replace('\n', ' | ')[:160])
    pg.locator('.mrow[data-act="edit-pmember"]', has_text='신규 회원').locator('.mm').click()
    pg.wait_for_timeout(120)
    rec('9-협력사', '회원 편집 시트에 삭제 없음', pg.locator('.sheet [data-act="ask-delete-pmember"]').count() == 0)
    pg.click('.sheet [data-act="close-sheet"]')
    pg.wait_for_timeout(100)
    pg.locator('.mrow[data-act="edit-pmember"]', has_text='신규 회원').locator('button[data-act="toggle-pmember"]').click()
    pg.wait_for_timeout(250)
    rec('9-협력사', '신규 회원 휴회 → 청구 32,000원 원복', '32,000원' in main_text(), pg.inner_text('#billCard').replace('\n', ' | ')[:120])
    tab('bill')
    bt = main_text()
    rec('9-협력사', '이번 달 청구 탭: 청구 인원·기본·초과·청구액', all(x in bt for x in ['이번 달 청구액', '청구 인원', '기본 요금', '초과 요금', '32,000원']), bt[:200].replace('\n', ' | '))
    rec('9-협력사', '타사 금액 미노출', '500,000' not in bt and '52,000' not in bt)
    tab('requests')
    rec('9-협력사', '요청 큐 읽기 전용(상태/우선순위 버튼 없음)', pg.locator('.r-actions').count() == 0 and pg.locator('.rcard').count() >= 1)
    pg.click('[data-act="add-request"]')
    pg.wait_for_timeout(120)
    rec('9-협력사', '요청 등록 기본 구분 협력사·요청자 리듬 드럼동호회', pg.input_value('#f-rtype') == '협력사' and pg.input_value('#f-rname') == '리듬 드럼동호회')
    pg.fill('#f-title', '파트너 요청곡')
    pg.click('form[data-form="request"] button[type="submit"]')
    pg.wait_for_timeout(250)
    rec('9-협력사', '협력사 요청 등록 성공', pg.locator('.rcard:has-text("파트너 요청곡")').count() == 1)

    # ───────────────────────────────────────────────
    # 10. 제휴 강사 (instructor_admin)
    # ───────────────────────────────────────────────
    switch_role('instructor_admin')
    t = body()
    tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('10-제휴강사', '탭: 우리 제자·이번 달 정산·연습실·방 관리·요청 큐', tabs == ['our', 'bill', 'prooms', 'requests'], tabs)
    rec('10-제휴강사', '권한 배지 제휴 강사', '제휴 강사' in pg.inner_text('.role-btn'))
    rec('10-제휴강사', '타사·요금 설정 없음', '원스틱 드럼레슨' in t and '리듬 드럼동호회' not in t and '스틱 음악학원' not in t and '요금 기준' not in t)
    it = main_text()
    rec('10-제휴강사', '우리 제자 6명(제자 01~06)', pg.locator('.mrow[data-act="edit-pmember"]').count() == 6 and '제자 06' in it)
    rec('10-제휴강사', '제자별 회원비·분배 표시', '월 150,000원 · 임대 50,000원 / 강사 100,000원' in it, it[:200].replace('\n', ' | '))
    tab('bill')
    bt = main_text()
    rec('10-제휴강사', '이번 달 정산: 임대료 500,000원 · 강사료 750,000원', '연습실 임대료 (청구액)' in bt and '500,000원' in bt and '강사료 정산' in bt and '750,000원' in bt, bt[:250].replace('\n', ' | '))
    rec('10-제휴강사', '악보 이용료 무료 포함 배지', 'JDrum 악보 이용료는 임대료에 무료 포함' in bt)
    rec('10-제휴강사', '회원비 합계 1,250,000원', '1,250,000원' in bt)
    rec('10-제휴강사', '확인 요청 상태 표시', '확인 요청' in bt)
    rec('10-제휴강사', '제자별 정산 참고 카드 6명', pg.locator('#instMembersCard .mrow').count() == 6)
    tab('our')
    pg.click('[data-act="add-pmember"]')
    pg.wait_for_timeout(120)
    pg.click('.quickfees button[data-fee="300000"]')
    pg.wait_for_timeout(80)
    pv = pg.inner_text('#feePreview')
    rec('10-제휴강사', '제자 추가 시트: 30만 → 임대 100,000원 · 강사료 200,000원', '임대료 100,000원' in pv and '강사료 200,000원' in pv, pv[:90])
    pg.fill('#f-name', '제자 07')
    pg.click('form[data-form="pmember"] button[type="submit"]')
    pg.wait_for_timeout(250)
    rec('10-제휴강사', '제자 07 추가 → 7명', pg.locator('.mrow[data-act="edit-pmember"]').count() == 7 and '제자 07' in main_text())
    tab('bill')
    bt2 = main_text()
    rec('10-제휴강사', '정산 재계산: 임대료 600,000원 · 강사료 950,000원', '600,000원' in bt2 and '950,000원' in bt2 and '1,550,000원' in bt2, [x for x in won_nums(bt2) if x in (600000, 950000, 1550000)])

    # 새로고침 후에도 역할·데이터 유지
    pg.reload(wait_until='load')
    pg.wait_for_timeout(300)
    rec('10-제휴강사', '새로고침 후 역할(제휴 강사)·데이터 유지', '제휴 강사' in pg.inner_text('.role-btn') and pg.locator('.mrow[data-act="edit-pmember"]').count() == 7, pg.inner_text('.role-btn'))
    # 요청 큐 읽기 전용
    tab('requests')
    rec('10-제휴강사', '제휴 강사 요청 큐 읽기 전용', pg.locator('.r-actions').count() == 0 and pg.locator('.rcard').count() >= 1)

    # ───────────────────────────────────────────────
    # 11. 스크린샷 (초기화 후 3장)
    # ───────────────────────────────────────────────
    boot_fresh('owner')
    pg.wait_for_timeout(250)
    pg.screenshot(path=str(SHOTS / 'owner_summary.png'))
    rec('11-스크린샷', 'owner_summary.png 저장', (SHOTS / 'owner_summary.png').stat().st_size > 10000)

    switch_role('instructor_admin')
    tab('bill')
    pg.wait_for_timeout(2900)
    pg.screenshot(path=str(SHOTS / 'instructor_view.png'))
    rec('11-스크린샷', 'instructor_view.png 저장 (이번 달 정산)', (SHOTS / 'instructor_view.png').stat().st_size > 10000 and '이번 달 정산' in main_text())

    switch_role('sub_admin')
    tab('members')
    pg.wait_for_timeout(2900)
    pg.screenshot(path=str(SHOTS / 'sub_admin_view.png'))
    rec('11-스크린샷', 'sub_admin_view.png 저장 (개인·레슨)', (SHOTS / 'sub_admin_view.png').stat().st_size > 10000 and '입금 확인 요청' in main_text())

    # ───────────────────────────────────────────────
    # 12. 콘솔 에러 0
    # ───────────────────────────────────────────────
    rec('12-콘솔', '콘솔 에러 0 · pageerror 0', len(errors) == 0, errors)

    browser.close()

fails = [r for r in results if not r['pass']]
summary = {'total': len(results), 'pass': len(results) - len(fails), 'fail': len(fails), 'failed': fails}
(OUT / 'qa_results.json').write_text(json.dumps({'summary': summary, 'results': results}, ensure_ascii=False, indent=2), encoding='utf-8')
print(f"\n=== TOTAL {len(results)} · PASS {len(results)-len(fails)} · FAIL {len(fails)} ===")
if fails:
    for f in fails:
        print('FAILED:', f['scenario'], f['step'], f['detail'])
sys.exit(1 if fails else 0)

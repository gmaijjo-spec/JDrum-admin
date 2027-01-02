#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""JDrum 관리자 4층 연습실 탭 — 체험(데모) 모드 Playwright 390px 종합 검증.

검증 항목
  1) 탭 추가(메인 6탭 · 서브 4탭) · 4층 연습실 탭 진입 · 월회원 6명(완납 4/미납 2, 악보 권한 활성 4)
  2) 요약 탭 연동(초기): 예상 매출 1,212,000 · 4층 연습실 600,000 · 미납 2명 완납 처리 버튼
  3) 월별 납부 원탭 체크(완납 ↔ 미납) → 악보 권한 배지(활성/중지) · 요약 입금/미입금 즉시 자동 연동
     + 새로고침 후에도 저장 유지 · 요약 탭 [완납 처리] 버튼 연동
  4) 예약: 오늘 2건 · 방 필터 · 날짜 이동 · 추가(월회원 자동 채움·빠른 선택·겹침 거부) · 수정 · 삭제
  5) 월 이동(2026년 12월 → 연습실회원 05 1명) · 원래 달 복귀
  6) 월회원 추가·수정·삭제 → 요약 예상 매출 연동
  7) 서브 관리자: 4층 연습실 탭 권한(금액·완납 체크 숨김, 예약 등록/수정 가능)
  8) 스크린샷 2장: screenshots/practice_room_tab.png · screenshots/practice_room_summary.png
  9) 콘솔 에러 0 · pageerror 0
"""
import json, os, pathlib, re, sys, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path('/workspace/work/jdrum-admin-web')
SHOTS = ROOT / 'screenshots'
OUT = ROOT / 'qa'
SHOTS.mkdir(parents=True, exist_ok=True)
PORT = 8769

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
class Srv(socketserver.TCPServer):
    allow_reuse_address = True
threading.Thread(target=lambda: Srv(('127.0.0.1', PORT), functools.partial(Quiet, directory=str(ROOT))).serve_forever(), daemon=True).start()

URL = f'http://127.0.0.1:{PORT}/index.html'
results = []
def rec(scn, step, ok, detail=''):
    results.append({'scenario': scn, 'step': step, 'pass': bool(ok), 'detail': str(detail)[:600]})
    print(('PASS ' if ok else 'FAIL ') + f'[{scn}] {step}' + (f' — {str(detail)[:300]}' if detail else ''), flush=True)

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

    def main_text():
        return pg.inner_text('#main')

    def tab(t):
        pg.click(f'button.tab[data-tab="{t}"]')
        pg.wait_for_timeout(180)

    def switch_role(r):
        pg.click('.role-btn')
        pg.wait_for_timeout(140)
        pg.click(f'.roleopt[data-role="{r}"]')
        pg.wait_for_timeout(220)

    def room_row(mid):
        return pg.locator(f'.room-row[data-room-member="{mid}"]')

    # ───────────────────────────────────────────────
    # 1. 4층 연습실 탭 진입 · 월회원 6명
    # ───────────────────────────────────────────────
    boot_fresh('owner')
    tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('1-탭', '메인 관리자 6탭(요약·협력사·개인·레슨·4층 연습실·요청 큐·설정)', tabs == ['summary', 'partners', 'members', 'room', 'requests', 'settings'], tabs)
    rec('1-탭', '4층 연습실 탭 라벨', '4층 연습실' in pg.inner_text('button.tab[data-tab="room"]'), pg.inner_text('button.tab[data-tab="room"]'))
    tab('room')
    now_ym = pg.evaluate("() => { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }")
    y, m = now_ym.split('-')
    rec('1-연습실', '탭 제목 4층 연습실 · 현재 달 표시', pg.inner_text('.pt') == '4층 연습실' and f'{y}년 {int(m)}월' in pg.inner_text('#roomMonthLabel'), pg.inner_text('#roomMonthLabel'))
    rec('1-연습실', '월회원 6명 행', pg.locator('.room-row').count() == 6, pg.locator('.room-row').count())
    names = pg.eval_on_selector_all('.room-row .mm-name', 'els => els.map(e => e.innerText)')
    rec('1-연습실', '회원 이름 6명(연습실회원 01~06)', all(f'연습실회원 0{i}' in ' '.join(names) for i in range(1, 7)), names)
    pay_states = pg.eval_on_selector_all('.room-row', 'els => els.map(e => e.dataset.pay)')
    score_states = pg.eval_on_selector_all('.room-row', 'els => els.map(e => e.dataset.score)')
    rec('1-연습실', '완납 4명 · 미납 2명', pay_states.count('paid') == 4 and pay_states.count('unpaid') == 2, pay_states)
    rec('1-연습실', '악보 권한 활성 4명 · 중지 2명', score_states.count('active') == 4 and score_states.count('off') == 2, score_states)
    rec('1-연습실', '악보 권한 배지 문구(활성/중지)', pg.locator('.room-row [data-score-badge="active"]').count() == 4 and pg.locator('.room-row [data-score-badge="off"]').count() == 2 and '악보 권한 활성' in main_text() and '악보 권한 중지' in main_text())
    rs = pg.inner_text('#roomPaySummary')
    rec('1-연습실', '요약 스트립: 완납 4명 400,000원 · 미납 2명 200,000원 · 악보 권한 활성 4명', '완납' in rs and '4명' in rs and '400,000원' in rs and '200,000원' in rs and '악보 권한 활성' in rs, rs.replace('\n', ' | '))
    rec('1-연습실', '회원 행에 연락처·이번 주 사용 횟수·등록 기간·월 회비', '010-0000-0301' in room_row('demo-m-r1').inner_text() and '/5회' in room_row('demo-m-r1').inner_text() and '월 100,000원' in room_row('demo-m-r1').inner_text(), room_row('demo-m-r1').inner_text().replace('\n', ' | '))
    rec('1-연습실', '미납 회원 행: 미납 · 완납 버튼 / 완납 회원 행: 완납 ✓ 버튼', pg.locator('.room-row[data-pay="unpaid"] .room-pay-toggle').count() == 2 and pg.locator('.room-row[data-pay="paid"] .room-pay-toggle.is-paid').count() == 4)

    # ───────────────────────────────────────────────
    # 2. 요약 탭 연동 (초기)
    # ───────────────────────────────────────────────
    tab('summary')
    rec('2-요약연동', '예상 매출 1,212,000원 (기존 612,000 + 4층 연습실 600,000)', '1,212,000' in pg.inner_text('#summaryTotal'), pg.inner_text('#summaryTotal'))
    rec('2-요약연동', '입금 완료 446,000원 · 미입금 766,000원', '446,000' in pg.inner_text('#summaryPaid') and '766,000' in pg.inner_text('#summaryUnpaid'))
    bd = pg.inner_text('#summaryBreakdown')
    rec('2-요약연동', '항목별: 4층 연습실 월회원 600,000원 · 완납 4/6명 · 악보권한 활성 4명', '4층 연습실 월회원' in bd and '600,000원' in bd and '완납 4/6명' in bd and '악보권한 활성 4명' in bd, bd.replace('\n', ' | '))
    rec('2-요약연동', '미입금 목록에 4층 연습실 미납 2명 · 완납 처리 버튼', pg.locator('[data-room-bill]').count() == 2 and pg.locator('[data-room-bill] [data-act="room-pay"]').count() == 2)
    st = pg.inner_text('#summaryStatus')
    rec('2-요약연동', '입금 현황: 완료 7건 · 확인 요청 1건 · 미입금 대기 5건', '7건' in st and '1건' in st and '5건' in st, st.replace('\n', ' | '))

    # ───────────────────────────────────────────────
    # 3. 납부 원탭 체크 → 악보 권한 · 요약 즉시 연동
    # ───────────────────────────────────────────────
    tab('room')
    room_row('demo-m-r5').locator('[data-act="room-pay"]').click()
    pg.wait_for_timeout(300)
    rec('3-납부연동', '연습실회원 05 미납 → 완납: data-pay=paid', room_row('demo-m-r5').get_attribute('data-pay') == 'paid', room_row('demo-m-r5').get_attribute('data-pay'))
    rec('3-납부연동', '완납 즉시 악보 권한 활성 배지', room_row('demo-m-r5').get_attribute('data-score') == 'active' and '악보 권한 활성' in room_row('demo-m-r5').inner_text(), room_row('demo-m-r5').inner_text().replace('\n', ' | '))
    rs = pg.inner_text('#roomPaySummary')
    rec('3-납부연동', '요약 스트립: 완납 5명 500,000원 · 미납 1명 100,000원 · 악보 권한 활성 5명', '5명' in rs and '500,000원' in rs and '100,000원' in rs, rs.replace('\n', ' | '))
    rec('3-납부연동', '토스트 안내(완납 처리 · 악보 권한 활성)', '완납 처리' in pg.inner_text('#toast') and '악보 권한 활성' in pg.inner_text('#toast'), pg.inner_text('#toast'))
    tab('summary')
    rec('3-납부연동', '요약 즉시 연동: 입금 완료 546,000원 · 미입금 666,000원 (예상 매출 1,212,000 유지)', '546,000' in pg.inner_text('#summaryPaid') and '666,000' in pg.inner_text('#summaryUnpaid') and '1,212,000' in pg.inner_text('#summaryTotal'), [pg.inner_text('#summaryPaid'), pg.inner_text('#summaryUnpaid')])
    rec('3-납부연동', '미입금 목록에서 05 사라짐(1건: 연습실회원 06)', pg.locator('[data-room-bill]').count() == 1 and pg.locator('[data-room-bill="demo-m-r6"]').count() == 1 and pg.locator('[data-room-bill="demo-m-r5"]').count() == 0)
    st = pg.inner_text('#summaryStatus')
    rec('3-납부연동', '입금 현황: 완료 8건 · 미입금 대기 4건', '8건' in st and '4건' in st, st.replace('\n', ' | '))
    rec('3-납부연동', '항목별: 완납 5/6명 · 악보권한 활성 5명', '완납 5/6명' in pg.inner_text('#summaryBreakdown') and '악보권한 활성 5명' in pg.inner_text('#summaryBreakdown'))

    # 새로고침 후에도 저장 유지
    pg.reload(wait_until='load')
    pg.wait_for_timeout(350)
    tab('room')
    rec('3-납부연동', '새로고침 후에도 완납·악보 권한 활성 유지', room_row('demo-m-r5').get_attribute('data-pay') == 'paid' and room_row('demo-m-r5').get_attribute('data-score') == 'active')

    # 요약 탭 [완납 처리] 버튼으로 연습실회원 06 완납
    tab('summary')
    pg.locator('[data-room-bill="demo-m-r6"] [data-act="room-pay"]').click()
    pg.wait_for_timeout(300)
    rec('3-납부연동', '요약 [완납 처리] → 연습실회원 06 완납 · 미입금 3건 · 입금 완료 646,000원', pg.locator('[data-room-bill]').count() == 0 and '646,000' in pg.inner_text('#summaryPaid') and '3건' in pg.inner_text('#summaryStatus'), [pg.inner_text('#summaryPaid'), pg.inner_text('#summaryStatus').replace('\n', ' ')])

    # 원복 (05·06 미납으로)
    tab('room')
    room_row('demo-m-r5').locator('[data-act="room-pay"]').click()
    pg.wait_for_timeout(300)
    room_row('demo-m-r6').locator('[data-act="room-pay"]').click()
    pg.wait_for_timeout(300)
    rec('3-납부연동', '미납으로 되돌리기 → data-pay=unpaid · 악보 권한 중지 배지', room_row('demo-m-r5').get_attribute('data-pay') == 'unpaid' and room_row('demo-m-r5').get_attribute('data-score') == 'off' and '악보 권한 중지' in room_row('demo-m-r5').inner_text())
    tab('summary')
    rec('3-납부연동', '원복 후 요약: 입금 완료 446,000원 · 미입금 766,000원 · 연습실 미납 2건', '446,000' in pg.inner_text('#summaryPaid') and '766,000' in pg.inner_text('#summaryUnpaid') and pg.locator('[data-room-bill]').count() == 2)

    # ───────────────────────────────────────────────
    # 4. 예약: 목록 · 필터 · 날짜 이동 · 추가 · 겹침 · 수정 · 삭제
    # ───────────────────────────────────────────────
    tab('room')
    today = pg.input_value('#roomDate')
    rec('4-예약', '오늘 예약 2건 표시(14:00~16:00 1번 방 월회원 / 18:00~19:30 2번 방 시간제)', pg.locator('.brow2').count() == 2 and '14:00~16:00' in main_text() and '1번 방' in main_text() and '연습실회원 05' in main_text() and '월회원 차감' in main_text() and '시간제 손님' in main_text() and '미결제 20,000원' in main_text(), main_text().split('예약\n')[-1][:300].replace('\n', ' | '))
    rec('4-예약', '월 예약 건수 표시(이번 달 4건)', '4건' in pg.inner_text('#roomBookingCard h2'), pg.inner_text('#roomBookingCard h2'))
    pg.click('#roomFilterChips .chip[data-f="r1"]')
    pg.wait_for_timeout(150)
    rec('4-예약', '1번 방 필터 → 1건', pg.locator('.brow2').count() == 1 and '연습실회원 05' in main_text())
    pg.click('#roomFilterChips .chip[data-f="all"]')
    pg.wait_for_timeout(150)
    pg.click('[data-act="room-date"][data-delta="1"]')
    pg.wait_for_timeout(200)
    rec('4-예약', '다음 날 → 내일 예약 1건(연습실회원 01)', pg.locator('.brow2').count() == 1 and '연습실회원 01' in main_text() and '15:00~16:30' in main_text())
    pg.click('[data-act="room-date"][data-delta="0"]')
    pg.wait_for_timeout(200)
    rec('4-예약', '오늘 버튼 → 오늘로 복귀', pg.input_value('#roomDate') == today and pg.locator('.brow2').count() == 2)

    # 예약 추가 — 월회원 연결 자동 채움
    pg.click('[data-act="add-booking"]')
    pg.wait_for_timeout(200)
    rec('4-예약추가', '예약 추가 시트 열림', pg.locator('form[data-form="booking"]').count() == 1 and pg.inner_text('.sheet h2') == '연습실 예약 추가')
    pg.select_option('#f-bmember', 'demo-m-r3')
    pg.wait_for_timeout(150)
    rec('4-예약추가', '월회원 선택 → 이름·연락처 자동 채움 · 요금 0 · 월회원 차감', pg.input_value('#f-bname') == '연습실회원 03' and pg.input_value('#f-bphone') == '010-0000-0303' and pg.input_value('#f-bamount') == '0' and pg.input_value('#f-bpay') == 'member', [pg.input_value('#f-bname'), pg.input_value('#f-bamount'), pg.input_value('#f-bpay')])
    rec('4-예약추가', '미리보기: 2시간 · 14:00~16:00 · 월회원 차감 (0원)', '2시간' in pg.inner_text('#bookingPreview') and '14:00~16:00' in pg.inner_text('#bookingPreview') and '월회원 차감 (0원)' in pg.inner_text('#bookingPreview'), pg.inner_text('#bookingPreview'))
    pg.click('#bookingPresets [data-preset="hourly120"]')
    pg.wait_for_timeout(100)
    rec('4-예약추가', '빠른 선택 2시간 30,000 → 요금 30,000 · 미결제', pg.input_value('#f-bamount') == '30000' and pg.input_value('#f-bpay') == 'unpaid' and '30,000원' in pg.inner_text('#bookingPreview'), pg.inner_text('#bookingPreview'))
    pg.click('#bookingPresets [data-preset="member90"]')
    pg.wait_for_timeout(100)
    rec('4-예약추가', '빠른 선택 월회원 90분 → 요금 0 · 월회원 차감 · 1시간 30분', pg.input_value('#f-bamount') == '0' and pg.input_value('#f-bpay') == 'member' and '1시간 30분' in pg.inner_text('#bookingPreview'), pg.inner_text('#bookingPreview'))
    pg.select_option('#f-broom', 'r3')
    pg.select_option('#f-bstart', '1140')
    pg.wait_for_timeout(100)
    rec('4-예약추가', '시작 19:00 선택 시 종료 자동 20:30', pg.input_value('#f-bend') == '1230', pg.input_value('#f-bend'))
    pg.fill('#f-bmemo', 'QA 예약 메모')
    pg.click('form[data-form="booking"] button[type="submit"]')
    pg.wait_for_timeout(350)
    rec('4-예약추가', '저장 → 오늘 예약 3건 · 새 예약 행(19:00~20:30 · 3번 방 · 연습실회원 03 · 월회원 차감)', pg.locator('.brow2').count() == 3 and pg.locator('.brow2[data-room="r3"]').count() == 1 and '19:00~20:30' in pg.locator('.brow2[data-room="r3"]').inner_text() and '연습실회원 03' in pg.locator('.brow2[data-room="r3"]').inner_text() and 'QA 예약 메모' in pg.locator('.brow2[data-room="r3"]').inner_text(), pg.locator('.brow2[data-room="r3"]').inner_text().replace('\n', ' | '))
    rec('4-예약추가', '등록 후 이번 주 사용 횟수 1/5회로 증가', '이번 주 1/5회' in room_row('demo-m-r3').inner_text(), room_row('demo-m-r3').inner_text().replace('\n', ' | '))

    # 겹침 거부
    pg.click('[data-act="add-booking"]')
    pg.wait_for_timeout(200)
    pg.select_option('#f-broom', 'r3')
    pg.select_option('#f-bstart', '1140')
    pg.wait_for_timeout(80)
    pg.select_option('#f-bend', '1230')
    pg.fill('#f-bname', '겹침 테스트')
    pg.click('form[data-form="booking"] button[type="submit"]')
    pg.wait_for_timeout(250)
    rec('4-예약겹침', '같은 방 같은 시간 예약 거부 문구', pg.locator('form[data-form="booking"]').count() == 1 and '같은 방 같은 시간에 이미 예약이 있습니다' in pg.inner_text('#sheetErr') and '연습실회원 03' in pg.inner_text('#sheetErr'), pg.inner_text('#sheetErr'))
    pg.click('.sheet [data-act="close-sheet"]')
    pg.wait_for_timeout(150)
    rec('4-예약겹침', '거부 시 예약 수 변화 없음(3건 유지)', pg.locator('.brow2').count() == 3)

    # 수정
    pg.locator('.brow2[data-room="r3"] [data-act="edit-booking"]').click()
    pg.wait_for_timeout(200)
    rec('4-예약수정', '예약 수정 시트: 기존 값 채워짐 · 삭제 버튼(메인)', pg.inner_text('.sheet h2') == '연습실 예약 수정' and pg.input_value('#f-bname') == '연습실회원 03' and pg.input_value('#f-bstart') == '1140' and pg.locator('.sheet [data-act="ask-delete-booking"]').count() == 1)
    pg.select_option('#f-bstatus', 'completed')
    pg.click('form[data-form="booking"] button[type="submit"]')
    pg.wait_for_timeout(350)
    rec('4-예약수정', '상태 이용완료로 저장 → 행 상태 completed · 이용완료 배지', pg.locator('.brow2[data-room="r3"]').get_attribute('data-status') == 'completed' and '이용완료' in pg.locator('.brow2[data-room="r3"]').inner_text(), pg.locator('.brow2[data-room="r3"]').inner_text().replace('\n', ' | '))

    # 삭제
    pg.locator('.brow2[data-room="r3"] [data-act="edit-booking"]').click()
    pg.wait_for_timeout(200)
    pg.click('[data-act="ask-delete-booking"]')
    pg.wait_for_timeout(200)
    rec('4-예약삭제', '삭제 확인 시트 문구', '예약을 삭제합니다' in pg.inner_text('.sheet') and '연습실회원 03' in pg.inner_text('.sheet'))
    pg.click('[data-act="confirm-yes"]')
    pg.wait_for_timeout(350)
    rec('4-예약삭제', '삭제 후 오늘 예약 2건 · 3번 방 행 없음', pg.locator('.brow2').count() == 2 and pg.locator('.brow2[data-room="r3"]').count() == 0)

    # ───────────────────────────────────────────────
    # 5. 월 이동
    # ───────────────────────────────────────────────
    pg.click('[data-act="room-month"][data-delta="-1"]')
    pg.wait_for_timeout(220)
    rec('5-월이동', '이전 달 → 라벨 변경', pg.inner_text('#roomMonthLabel') == '이전 달' or pg.inner_text('#roomMonthLabel') != f'{y}년 {int(m)}월', pg.inner_text('#roomMonthLabel'))
    rs = pg.inner_text('#roomPaySummary')
    rec('5-월이동', '지난달: 등록 시작일 기준 대상 1명(연습실회원 05) · 완납 1명 100,000원', pg.locator('.room-row').count() == 1 and '연습실회원 05' in main_text() and '100,000원' in rs, [pg.locator('.room-row').count(), rs.replace('\n', ' ')])
    pg.click('[data-act="room-month"][data-delta="0"]')
    pg.wait_for_timeout(220)
    rec('5-월이동', '이번 달 버튼 → 6명 복귀', pg.inner_text('#roomMonthLabel') == f'{y}년 {int(m)}월' and pg.locator('.room-row').count() == 6)

    # ───────────────────────────────────────────────
    # 6. 월회원 추가 · 수정 · 삭제 → 요약 연동
    # ───────────────────────────────────────────────
    pg.click('[data-act="add-roommember"]')
    pg.wait_for_timeout(200)
    rec('6-월회원관리', '월회원 추가 시트(월 회비 100,000 · 등록 기간 기본값)', pg.inner_text('.sheet h2') == '4층 연습실 월회원 추가' and pg.input_value('#f-rfee') == '100000' and pg.input_value('#f-rstart').endswith('-01'), [pg.input_value('#f-rfee'), pg.input_value('#f-rstart')])
    pg.fill('#f-rname', 'QA룸회원')
    pg.fill('#f-rphone', '010-0000-0399')
    pg.click('form[data-form="roommember"] button[type="submit"]')
    pg.wait_for_timeout(350)
    rec('6-월회원관리', '월회원 추가 → 7명 · 미납 · 악보 권한 중지 · 예상 700,000원', pg.locator('.room-row').count() == 7 and 'QA룸회원' in main_text() and '700,000원' in pg.inner_text('#roomMemberCard') and pg.locator('.room-row[data-pay="unpaid"]').count() == 3, pg.locator('.room-row', has_text='QA룸회원').inner_text().replace('\n', ' | '))
    tab('summary')
    rec('6-월회원관리', '요약 예상 매출 1,312,000원(신규 1명 +100,000)', '1,312,000' in pg.inner_text('#summaryTotal') and pg.locator('[data-room-bill]').count() == 3)
    tab('room')
    pg.locator('.room-row', has_text='QA룸회원').locator('.mm').click()
    pg.wait_for_timeout(200)
    pg.fill('#f-rfee', '110000')
    pg.click('form[data-form="roommember"] button[type="submit"]')
    pg.wait_for_timeout(350)
    rec('6-월회원관리', '월 회비 110,000원 수정 → 행에 반영', '월 110,000원' in pg.locator('.room-row', has_text='QA룸회원').inner_text())
    pg.locator('.room-row', has_text='QA룸회원').locator('.mm').click()
    pg.wait_for_timeout(200)
    pg.click('.sheet [data-act="ask-delete-member"]')
    pg.wait_for_timeout(200)
    pg.click('[data-act="confirm-yes"]')
    pg.wait_for_timeout(350)
    rec('6-월회원관리', '월회원 삭제 → 6명 · QA룸회원 없음', pg.locator('.room-row').count() == 6 and 'QA룸회원' not in main_text())
    tab('summary')
    rec('6-월회원관리', '요약 예상 매출 1,212,000원 원복', '1,212,000' in pg.inner_text('#summaryTotal'))

    # ───────────────────────────────────────────────
    # 7. 서브 관리자
    # ───────────────────────────────────────────────
    switch_role('sub_admin')
    tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('7-서브', '서브 4탭(협력사·개인·레슨·4층 연습실·요청 큐)', tabs == ['partners', 'members', 'room', 'requests'], tabs)
    tab('room')
    rec('7-서브', '서브 4층 연습실: 월회원 6명 · 완납/미납 배지 · 악보 권한 배지', pg.locator('.room-row').count() == 6 and pg.locator('.room-row [data-score-badge]').count() == 6 and '완납' in main_text() and '미납' in main_text())
    rec('7-서브', '서브: 회원 금액·완납 체크 버튼·월회원 추가/수정 숨김', re.search(r'[\d,]+\s*원', pg.inner_text('#roomMemberCard')) is None and pg.locator('#roomMemberCard [data-act="room-pay"]').count() == 0 and pg.locator('[data-act="add-roommember"], [data-act="edit-roommember"]').count() == 0)
    rec('7-서브', '서브: 예약 추가·수정 버튼 있음(삭제는 메인 전용)', pg.locator('[data-act="add-booking"]').count() == 1 and pg.locator('[data-act="edit-booking"]').count() >= 1)
    pg.locator('[data-act="edit-booking"]').first.click()
    pg.wait_for_timeout(200)
    rec('7-서브', '서브 예약 수정 시트: 삭제 버튼 없음', pg.locator('.sheet [data-act="ask-delete-booking"]').count() == 0 and '메인 관리자만' in pg.inner_text('.sheet'))
    pg.click('.sheet [data-act="close-sheet"]')
    pg.wait_for_timeout(120)

    # ───────────────────────────────────────────────
    # 8. 스크린샷 2장 (초기화한 메인 관리자 화면)
    # ───────────────────────────────────────────────
    boot_fresh('owner')
    tab('room')
    pg.wait_for_timeout(200)
    pg.set_viewport_size({'width': 390, 'height': 1900})
    pg.wait_for_timeout(150)
    sh1 = SHOTS / 'practice_room_tab.png'
    pg.screenshot(path=str(sh1))
    rec('8-스크린샷', 'practice_room_tab.png 저장 (4층 연습실 탭: 월회원 6명·납부·악보 권한·예약)', sh1.exists() and sh1.stat().st_size > 10000 and '4층 연습실' in main_text() and '악보 권한 활성' in main_text(), sh1.stat().st_size if sh1.exists() else 0)
    tab('summary')
    pg.wait_for_timeout(200)
    pg.set_viewport_size({'width': 390, 'height': 1560})
    pg.wait_for_timeout(150)
    sh2 = SHOTS / 'practice_room_summary.png'
    pg.screenshot(path=str(sh2))
    rec('8-스크린샷', 'practice_room_summary.png 저장 (요약 탭: 4층 연습실 월회원 600,000 · 미납 2명 완납 처리)', sh2.exists() and sh2.stat().st_size > 10000 and '4층 연습실 월회원' in pg.inner_text('#summaryBreakdown') and pg.locator('[data-room-bill]').count() == 2, sh2.stat().st_size if sh2.exists() else 0)

    # ───────────────────────────────────────────────
    # 9. 콘솔 에러 0
    # ───────────────────────────────────────────────
    rec('9-콘솔', '콘솔 에러 0 · pageerror 0', len(errors) == 0, errors)

    browser.close()

fails = [r for r in results if not r['pass']]
summary = {'total': len(results), 'pass': len(results) - len(fails), 'fail': len(fails), 'failed': fails}
(OUT / 'qa_practice_room_results.json').write_text(json.dumps({'summary': summary, 'results': results}, ensure_ascii=False, indent=2), encoding='utf-8')
print(f"\n=== PRACTICE ROOM TOTAL {len(results)} · PASS {len(results)-len(fails)} · FAIL {len(fails)} ===")
if fails:
    for f in fails:
        print('FAILED:', f['scenario'], f['step'], f['detail'])
sys.exit(1 if fails else 0)

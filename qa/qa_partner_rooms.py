#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""JDrum 관리자 · 협력사별 연습실 방 구축 & 예약 — 체험(데모) 모드 Playwright 390px 종합 검증.

검증 항목
  1) 협력사 회장(partner_admin) 탭: 우리 회원 · 이번 달 청구 · 연습실·방 관리 · 요청 큐
     → '🥁 연습실·방 관리' 탭 진입 · 자기 협력사 방만(합주실 A·연습방 1·연습방 2) · 타사 방 비노출
  2) 방 추가(이름·유형·수용 인원·운영 시간·장비 메모) → 목록·운영 수 반영 · 중복 이름/시간 오류 검증
  3) 방 수정 · 활성/비활성 토글(비활성 방은 예약 선택에서 제외) · 방 삭제(확인 시트)
  4) 연습생 예약: 날짜 이동 · 방 필터 · 추가 · 같은 방 겹침 거부 · 운영 시간 밖 거부 · 수정(이용완료) · 삭제
  5) 새로고침 후에도 저장 유지 · Esc 로 시트 닫기 · 탭 뒤로가기 내비게이션
  6) 협력사별 데이터 격리: 제휴 강사(instructor_admin)는 자기 방·예약만 · 타 협력사 방 조작 거부
  7) 본사 관리자(owner): 협력사 필터(전체 / 본점 4층 / 각 협력사) · 전체 현황(방 수·오늘 예약) ·
     협력사 방·예약 대리 관리(추가·삭제) · 본점 4층 화면 무변경(월회원 6명·오늘 예약 2건)
  8) 서브 관리자(sub_admin): 전체 현황 보기 전용(협력사 방 추가·수정·삭제 버튼 없음)
  9) 390px 가로 넘침 0 · 콘솔 JS 오류 0
 10) 스크린샷 2장: screenshots/partner_rooms_manage.png · screenshots/partner_rooms_owner_all.png
"""
import json, os, pathlib, re, sys, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path('/workspace/work/jdrum-admin-web')
SHOTS = ROOT / 'screenshots'
OUT = ROOT / 'qa'
SHOTS.mkdir(parents=True, exist_ok=True)
PORT = 8773

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
class Srv(socketserver.TCPServer):
    allow_reuse_address = True
threading.Thread(target=lambda: Srv(('127.0.0.1', PORT), functools.partial(Quiet, directory=str(ROOT))).serve_forever(), daemon=True).start()

URL = f'http://127.0.0.1:{PORT}/index.html'
results = []
def rec(scn, step, ok, detail=''):
    results.append({'scenario': scn, 'step': step, 'pass': bool(ok), 'detail': str(detail)[:600]})
    print(('PASS ' if ok else 'FAIL ') + f'[{scn}] {step}' + (f' — {str(detail)[:260]}' if detail != '' else ''), flush=True)

errors = []
with sync_playwright() as p:
    browser = p.chromium.launch(env={**os.environ, 'LD_LIBRARY_PATH': '/workspace/.cache/sysroot/usr/lib/x86_64-linux-gnu'})
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='ko-KR')
    pg = ctx.new_page()
    pg.on('console', lambda m: errors.append('console: ' + m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    pg.on('dialog', lambda d: d.dismiss())

    def boot_fresh(role='partner_admin'):
        pg.goto(URL, wait_until='load')
        pg.evaluate("(role) => { localStorage.clear(); localStorage.setItem('jdrum_admin_role', role); localStorage.setItem('jdrum_admin_demo_force', '1'); }", role)
        pg.reload(wait_until='load')
        pg.wait_for_timeout(320)

    def main_text():
        return pg.inner_text('#main')

    def tab(t):
        pg.click(f'button.tab[data-tab="{t}"]')
        pg.wait_for_timeout(200)

    def switch_role(r):
        pg.click('.role-btn')
        pg.wait_for_timeout(150)
        pg.click(f'.roleopt[data-role="{r}"]')
        pg.wait_for_timeout(260)

    def find_room(text):
        return pg.locator('.proom-item', has_text=text)

    def overflow_ok():
        w = pg.evaluate("() => [document.documentElement.scrollWidth, window.innerWidth]")
        return w[0] <= w[1], w

    # ───────────────────────────────────────────────
    # 1. 협력사 회장 — 🥁 연습실·방 관리 탭 진입
    # ───────────────────────────────────────────────
    boot_fresh('partner_admin')
    tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('1-탭', 'partner_admin 4탭: 우리 회원·이번 달 청구·연습실·방 관리·요청 큐', tabs == ['our', 'bill', 'prooms', 'requests'], tabs)
    rec('1-탭', '연습실·방 관리 탭 버튼 라벨', '연습실·방 관리' in pg.inner_text('button.tab[data-tab="prooms"]'), pg.inner_text('button.tab[data-tab="prooms"]'))
    tab('prooms')
    mt = main_text()
    rec('1-탭', '탭 제목 🥁 연습실·방 관리 · 리듬 드럼동호회', pg.inner_text('.pt') == '🥁 연습실·방 관리' and '리듬 드럼동호회' in pg.inner_text('.ps'), pg.inner_text('.pt') + ' / ' + pg.inner_text('.ps'))
    rec('1-방목록', '자기 연습실 방 3개(합주실 A·연습방 1·연습방 2)', pg.locator('.proom-item').count() == 3 and all(x in mt for x in ['합주실 A', '연습방 1', '연습방 2']), pg.locator('.proom-item').count())
    rec('1-방목록', '운영 중 2개 · 비활성 1개(연습방 2)', pg.locator('.proom-item[data-active="true"]').count() == 2 and pg.locator('.proom-item[data-active="false"]').count() == 1 and '비활성' in find_room('연습방 2').inner_text(), [pg.locator('.proom-item[data-active="true"]').count(), pg.locator('.proom-item[data-active="false"]').count()])
    rec('1-방목록', '방 카드 정보: 유형·수용 인원·운영 시간·장비 메모', '합주' in find_room('합주실 A').inner_text() and '수용 6명' in find_room('합주실 A').inner_text() and '10:00~22:00' in find_room('합주실 A').inner_text() and '드럼 세트 · 앰프 2 · 건반' in find_room('합주실 A').inner_text() and find_room('합주실 A').get_attribute('data-proom-type') == '합주', find_room('합주실 A').inner_text().replace('\n', ' | '))
    rec('1-격리', '타 협력사 방 비노출(드럼 레슨실·개인 레슨방 없음)', '드럼 레슨실' not in mt and '개인 레슨방' not in mt and '스틱 음악학원' not in mt and '원스틱 드럼레슨' not in mt)
    rec('1-예약목록', '오늘 연습생 예약 1건(18:00~20:00 합주실 A 동호회 회원 01)', pg.locator('#proomBookingList .pbrow').count() == 1 and '18:00~20:00' in main_text() and '합주실 A' in pg.inner_text('#proomBookingList') and '동호회 회원 01' in pg.inner_text('#proomBookingList'), pg.inner_text('#proomBookingList').replace('\n', ' | ') if pg.locator('#proomBookingList').count() else '')
    rec('1-예약목록', '방 필터 칩: 전체 방 + 방 3개(연습방 2 (비활성) 포함)', pg.locator('#proomFilterChips .chip').count() == 4 and '연습방 2 (비활성)' in pg.inner_text('#proomFilterChips'), pg.inner_text('#proomFilterChips').replace('\n', ' | '))
    pg.click('#proomFilterChips .chip:has-text("연습방 1")'); pg.wait_for_timeout(150)
    rec('1-예약목록', '연습방 1 필터 → 오늘 예약 0건 안내', pg.locator('.pbrow').count() == 0 and '연습생 예약이 없습니다' in main_text())
    pg.click('#proomFilterChips .chip:has-text("전체 방")'); pg.wait_for_timeout(150)
    rec('1-예약목록', '전체 방 필터 → 1건 복귀', pg.locator('.pbrow').count() == 1)
    ok, w = overflow_ok()
    rec('1-레이아웃', '390px 가로 넘침 0 (협력사 연습실·방 관리 탭)', ok, w)

    # ───────────────────────────────────────────────
    # 2. 방 추가 · 검증(중복 이름·운영 시간)
    # ───────────────────────────────────────────────
    pg.click('[data-act="add-proom"]'); pg.wait_for_timeout(220)
    rec('2-방추가', '방 추가 시트 열림 · 소속 협력사 표시', pg.inner_text('.sheet h2') == '연습실 방 추가' and '리듬 드럼동호회' in pg.inner_text('.sheet'), pg.inner_text('.sheet-h') if pg.locator('.sheet').count() else '')
    rec('2-방추가', '방 유형 선택지: 개인·레슨·합주 (기본 개인)', pg.eval_on_selector_all('#rmTypeSeg button', 'els => els.map(e => e.textContent)') == ['개인', '레슨', '합주'] and pg.input_value('#f-rmtype') == '개인')
    ok, w = overflow_ok()
    rec('2-레이아웃', '390px 가로 넘침 0 (방 추가 시트)', ok, w)
    pg.click('#rmTypeSeg button[data-kind="합주"]'); pg.wait_for_timeout(80)
    rec('2-방추가', '방 유형 합주 선택 → hidden 값·aria-pressed 반영', pg.input_value('#f-rmtype') == '합주' and pg.get_attribute('#rmTypeSeg button[data-kind="합주"]', 'aria-pressed') == 'true')
    pg.fill('#f-rmname', 'QA 합주실')
    pg.fill('#f-rmcap', '4')
    pg.fill('#f-rmopen', '10:00')
    pg.fill('#f-rmclose', '21:00')
    pg.fill('#f-rmequip', '전자드럼 2 · 앰프')
    pg.click('form[data-form="proom"] button[type="submit"]'); pg.wait_for_timeout(400)
    qa_room = find_room('QA 합주실')
    rec('2-방추가', '방 추가 → 4개 · QA 합주실(합주·수용 4명·10:00~21:00·전자드럼 2 · 앰프)', pg.locator('.proom-item').count() == 4 and qa_room.count() == 1 and '합주' in qa_room.inner_text() and '수용 4명' in qa_room.inner_text() and '10:00~21:00' in qa_room.inner_text() and '전자드럼 2 · 앰프' in qa_room.inner_text() and qa_room.get_attribute('data-active') == 'true', qa_room.inner_text().replace('\n', ' | ') if qa_room.count() else '')
    rec('2-방추가', '헤더 카운트 4개 · 운영 3개 · 토스트 안내', '4개 · 운영 3개' in pg.inner_text('#proomCard h2') and '연습실 방을 추가했습니다' in pg.inner_text('#toast'), [pg.inner_text('#proomCard h2'), pg.inner_text('#toast')])

    # 중복 이름 거부
    pg.click('[data-act="add-proom"]'); pg.wait_for_timeout(200)
    pg.fill('#f-rmname', 'QA 합주실')
    pg.click('form[data-form="proom"] button[type="submit"]'); pg.wait_for_timeout(200)
    rec('2-검증', '같은 이름 방 추가 거부 문구', pg.locator('form[data-form="proom"]').count() == 1 and '같은 이름의 방이 이미 있습니다' in pg.inner_text('#sheetErr'), pg.inner_text('#sheetErr'))
    pg.click('.sheet [data-act="close-sheet"]'); pg.wait_for_timeout(150)
    # 빈 이름 · 운영 시간 오류
    pg.click('[data-act="add-proom"]'); pg.wait_for_timeout(200)
    pg.click('form[data-form="proom"] button[type="submit"]'); pg.wait_for_timeout(200)
    rec('2-검증', '방 이름 없이 저장 거부', '방 이름을 입력하세요' in pg.inner_text('#sheetErr'), pg.inner_text('#sheetErr'))
    pg.fill('#f-rmname', '시간 오류 방'); pg.fill('#f-rmopen', '22:00'); pg.fill('#f-rmclose', '09:00')
    pg.click('form[data-form="proom"] button[type="submit"]'); pg.wait_for_timeout(200)
    rec('2-검증', '운영 종료가 시작보다 빠르면 거부', '운영 종료 시간은 시작 시간보다 늦어야 합니다' in pg.inner_text('#sheetErr'), pg.inner_text('#sheetErr'))
    pg.click('.sheet [data-act="close-sheet"]'); pg.wait_for_timeout(150)
    rec('2-검증', '거부 시 방 수 변화 없음(4개 유지)', pg.locator('.proom-item').count() == 4)

    # ───────────────────────────────────────────────
    # 3. 방 수정 · 활성/비활성 · 삭제
    # ───────────────────────────────────────────────
    qa_room.locator('[data-act="edit-proom"]').click(); pg.wait_for_timeout(220)
    rec('3-방수정', '방 수정 시트: 기존 값 채워짐(이름·유형·수용·시간·장비)', pg.inner_text('.sheet h2') == '연습실 방 수정' and pg.input_value('#f-rmname') == 'QA 합주실' and pg.input_value('#f-rmtype') == '합주' and pg.input_value('#f-rmcap') == '4' and pg.input_value('#f-rmopen') == '10:00' and pg.input_value('#f-rmclose') == '21:00' and '전자드럼 2 · 앰프' in pg.input_value('#f-rmequip'), [pg.inner_text('.sheet h2'), pg.input_value('#f-rmname'), pg.input_value('#f-rmtype'), pg.input_value('#f-rmcap')])
    pg.fill('#f-rmname', 'QA 합주실 B'); pg.fill('#f-rmcap', '5'); pg.fill('#f-rmclose', '20:00')
    pg.click('form[data-form="proom"] button[type="submit"]'); pg.wait_for_timeout(400)
    qa_room = find_room('QA 합주실 B')
    rec('3-방수정', '수정 저장 → QA 합주실 B · 수용 5명 · 10:00~20:00', qa_room.count() == 1 and '수용 5명' in qa_room.inner_text() and '10:00~20:00' in qa_room.inner_text() and 'QA 합주실' not in pg.inner_text('#proomList').replace('QA 합주실 B', ''), qa_room.inner_text().replace('\n', ' | ') if qa_room.count() else '')

    # 비활성 → 예약 선택 제외
    qa_room.locator('[data-act="toggle-proom"]').click(); pg.wait_for_timeout(400)
    qa_room = find_room('QA 합주실 B')
    rec('3-활성토글', '비활성 전환 → data-active=false · 비활성 배지 · 운영 2개', qa_room.get_attribute('data-active') == 'false' and '비활성' in qa_room.inner_text() and '4개 · 운영 2개' in pg.inner_text('#proomCard h2') and '비활성화했습니다' in pg.inner_text('#toast'), [qa_room.get_attribute('data-active'), pg.inner_text('#proomCard h2'), pg.inner_text('#toast')])
    pg.click('[data-act="add-pbooking"]'); pg.wait_for_timeout(220)
    opts = pg.eval_on_selector_all('#f-pbroom option', 'els => els.map(e => e.textContent)')
    rec('3-활성토글', '비활성 방 2개(연습방 2·QA 합주실 B)는 새 예약 방 선택에서 제외', len(opts) == 2 and any('합주실 A' in o for o in opts) and any('연습방 1' in o for o in opts) and not any('QA 합주실 B' in o for o in opts) and not any('연습방 2' in o for o in opts), opts)
    pg.click('.sheet [data-act="close-sheet"]'); pg.wait_for_timeout(150)
    qa_room.locator('[data-act="toggle-proom"]').click(); pg.wait_for_timeout(400)
    qa_room = find_room('QA 합주실 B')
    rec('3-활성토글', '다시 활성화 → data-active=true · 운영 중 · 운영 3개', qa_room.get_attribute('data-active') == 'true' and '운영 중' in qa_room.inner_text() and '4개 · 운영 3개' in pg.inner_text('#proomCard h2') and '활성화했습니다' in pg.inner_text('#toast'), [qa_room.get_attribute('data-active'), pg.inner_text('#proomCard h2')])

    # ───────────────────────────────────────────────
    # 4. 연습생 예약 — 겹침 거부 · 운영 시간 밖 거부 · 추가 · 수정 · 삭제
    # ───────────────────────────────────────────────
    pg.click('[data-act="add-pbooking"]'); pg.wait_for_timeout(220)
    rec('4-예약추가', '연습생 예약 추가 시트 · 기본 방 합주실 A · 날짜 오늘', pg.inner_text('.sheet h2') == '연습생 예약 추가' and '합주실 A' in pg.eval_on_selector('#f-pbroom', 'e => e.options[e.selectedIndex].textContent') and pg.input_value('#f-pbdate') == pg.input_value('#proomDate'), [pg.inner_text('.sheet h2') if pg.locator('.sheet').count() else '', pg.eval_on_selector('#f-pbroom', 'e => e.options[e.selectedIndex].textContent')])
    ok, w = overflow_ok()
    rec('4-레이아웃', '390px 가로 넘침 0 (연습생 예약 시트)', ok, w)
    pg.fill('#f-pbname', 'QA 연습생')
    pg.select_option('#f-pbstart', '1080'); pg.wait_for_timeout(80)
    pg.select_option('#f-pbend', '1170'); pg.wait_for_timeout(80)
    pg.click('form[data-form="pbooking"] button[type="submit"]'); pg.wait_for_timeout(250)
    err = pg.inner_text('#sheetErr')
    rec('4-겹침', '같은 방 18:00~19:30 겹침 거부(동호회 회원 01 18:00~20:00)', pg.locator('form[data-form="pbooking"]').count() == 1 and '같은 방 같은 시간에 이미 예약이 있습니다' in err and '동호회 회원 01' in err and '18:00~20:00' in err, err)
    rec('4-겹침', '거부 시 예약 수 변화 없음(1건 유지)', pg.locator('.pbrow').count() == 1)
    pg.select_option('#f-pbstart', '1200'); pg.wait_for_timeout(100)
    pg.select_option('#f-pbend', '1290'); pg.wait_for_timeout(100)
    pg.click('form[data-form="pbooking"] button[type="submit"]'); pg.wait_for_timeout(450)
    rec('4-예약추가', '20:00~21:30 저장 → 오늘 예약 2건 · QA 연습생 행', pg.locator('.pbrow').count() == 2 and pg.locator('.pbrow', has_text='QA 연습생').count() == 1 and '20:00~21:30' in pg.locator('.pbrow', has_text='QA 연습생').inner_text() and '합주실 A' in pg.locator('.pbrow', has_text='QA 연습생').inner_text(), pg.locator('.pbrow', has_text='QA 연습생').inner_text().replace('\n', ' | ') if pg.locator('.pbrow', has_text='QA 연습생').count() else '')
    rec('4-예약추가', '토스트: 연습생 예약을 등록했습니다', '연습생 예약을 등록했습니다' in pg.inner_text('#toast'), pg.inner_text('#toast'))

    # 운영 시간 밖 거부 (QA 합주실 B: 10:00~20:00)
    pg.click('[data-act="add-pbooking"]'); pg.wait_for_timeout(220)
    opt_b = pg.eval_on_selector_all('#f-pbroom option', 'els => els.map(e => [e.value, e.textContent])')
    vb = [o for o in opt_b if 'QA 합주실 B' in o[1]]
    if vb: pg.select_option('#f-pbroom', vb[0][0])
    pg.select_option('#f-pbstart', '480'); pg.wait_for_timeout(100)
    pg.select_option('#f-pbend', '540'); pg.wait_for_timeout(100)
    pg.fill('#f-pbname', '시간밖 연습생')
    pg.click('form[data-form="pbooking"] button[type="submit"]'); pg.wait_for_timeout(250)
    rec('4-운영시간', '운영 시간(10:00~20:00) 밖 예약 거부', len(vb) == 1 and '운영 시간(10:00~20:00) 안에서만 예약할 수 있습니다' in pg.inner_text('#sheetErr'), pg.inner_text('#sheetErr'))
    pg.select_option('#f-pbstart', '600'); pg.wait_for_timeout(100)
    pg.select_option('#f-pbend', '660'); pg.wait_for_timeout(100)
    pg.fill('#f-pbname', '')
    pg.click('form[data-form="pbooking"] button[type="submit"]'); pg.wait_for_timeout(200)
    rec('4-검증', '예약자 이름 없이 저장 거부', '예약자(연습생) 이름을 입력하세요' in pg.inner_text('#sheetErr'), pg.inner_text('#sheetErr'))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(250)
    rec('4-내비', 'Esc → 예약 시트 닫힘 · 연습실·방 관리 탭 유지', pg.locator('.sheet').count() == 0 and pg.locator('button.tab[data-selected="x"]').count() == 0 and pg.locator('button.tab[data-tab="prooms"][aria-selected="true"]').count() == 1)

    # 예약 수정 → 이용완료
    pg.locator('.pbrow', has_text='QA 연습생').locator('[data-act="edit-pbooking"]').click(); pg.wait_for_timeout(220)
    rec('4-예약수정', '예약 수정 시트: 기존 값(이름·시작·종료·상태) 채워짐', pg.inner_text('.sheet h2') == '연습생 예약 수정' and pg.input_value('#f-pbname') == 'QA 연습생' and pg.input_value('#f-pbstart') == '1200' and pg.input_value('#f-pbend') == '1290' and pg.input_value('#f-pbstatus') == 'reserved', [pg.inner_text('.sheet h2') if pg.locator('.sheet').count() else '', pg.input_value('#f-pbname')])
    pg.select_option('#f-pbstatus', 'completed')
    pg.click('form[data-form="pbooking"] button[type="submit"]'); pg.wait_for_timeout(450)
    rec('4-예약수정', '이용완료 저장 → data-status=completed · 이용완료 배지', pg.locator('.pbrow', has_text='QA 연습생').get_attribute('data-status') == 'completed' and '이용완료' in pg.locator('.pbrow', has_text='QA 연습생').inner_text(), pg.locator('.pbrow', has_text='QA 연습생').inner_text().replace('\n', ' | '))

    # 예약 삭제 (확인 시트)
    pg.locator('.pbrow', has_text='QA 연습생').locator('[data-act="edit-pbooking"]').click(); pg.wait_for_timeout(220)
    pg.click('.sheet [data-act="ask-delete-pbooking"]'); pg.wait_for_timeout(220)
    rec('4-예약삭제', '삭제 확인 시트 문구(QA 연습생·예약을 삭제합니다)', '연습생 예약 삭제' in pg.inner_text('.sheet-h') and 'QA 연습생' in pg.inner_text('.sheet') and '예약을 삭제합니다' in pg.inner_text('.sheet'), pg.inner_text('.sheet-h') if pg.locator('.sheet').count() else '')
    pg.click('[data-act="confirm-yes"]'); pg.wait_for_timeout(450)
    rec('4-예약삭제', '삭제 후 오늘 예약 1건 · QA 연습생 없음 · 토스트', pg.locator('.pbrow').count() == 1 and 'QA 연습생' not in main_text() and '연습생 예약을 삭제했습니다' in pg.inner_text('#toast'), pg.locator('.pbrow').count())

    # 날짜 이동
    pg.click('[data-act="proom-date"][data-delta="1"]'); pg.wait_for_timeout(220)
    rec('4-날짜이동', '다음 날 → 내일 예약 없음 안내(리듬 드럼동호회)', pg.locator('.pbrow').count() == 0 and '연습생 예약이 없습니다' in main_text())
    pg.click('[data-act="proom-date"][data-delta="0"]'); pg.wait_for_timeout(220)
    rec('4-날짜이동', '오늘 버튼 → 오늘로 복귀(1건)', pg.locator('.pbrow').count() == 1)

    # ───────────────────────────────────────────────
    # 5. 새로고침 유지 · 뒤로가기 내비게이션
    # ───────────────────────────────────────────────
    pg.reload(wait_until='load'); pg.wait_for_timeout(350)
    tab('prooms')
    rec('5-저장유지', '새로고침 후 QA 합주실 B 방 유지(4개)', pg.locator('.proom-item').count() == 4 and find_room('QA 합주실 B').count() == 1, pg.locator('.proom-item').count())
    # 방 삭제(협력사 회장이 자기 방 삭제) → 원래 방 3개로 정리
    find_room('QA 합주실 B').locator('[data-act="ask-delete-proom"]').click(); pg.wait_for_timeout(220)
    rec('5-방삭제', '방 삭제 확인 시트(QA 합주실 B)', '연습실 방 삭제' in pg.inner_text('.sheet-h') and 'QA 합주실 B' in pg.inner_text('.sheet'), pg.inner_text('.sheet').replace('\n', ' | ')[:160] if pg.locator('.sheet').count() else '')
    pg.click('[data-act="confirm-yes"]'); pg.wait_for_timeout(420)
    rec('5-방삭제', '자기 방 삭제 → 3개(합주실 A·연습방 1·연습방 2) · QA 합주실 B 없음', pg.locator('.proom-item').count() == 3 and 'QA 합주실 B' not in main_text() and '연습실 방을 삭제했습니다' in pg.inner_text('#toast'), pg.locator('.proom-item').count())
    tab('our')
    depth_now = pg.evaluate("() => (history.state && history.state.depth) || 0")
    pg.click('[data-act="nav-back"]'); pg.wait_for_timeout(300)
    rec('5-내비', '[← 이전] → 연습실·방 관리 탭 복귀(히스토리 뒤로가기)', pg.locator('button.tab[data-tab="prooms"][aria-selected="true"]').count() == 1 and depth_now >= 1, [depth_now, pg.locator('button.tab[aria-selected="true"]').get_attribute('data-tab')])
    rec('5-내비', '헤더 [← 이전] 버튼 44px 이상', pg.locator('[data-act="nav-back"]').bounding_box()['height'] >= 44, pg.locator('[data-act="nav-back"]').bounding_box())

    # ───────────────────────────────────────────────
    # 6. 협력사별 데이터 격리
    # ───────────────────────────────────────────────
    # 6-1. 협력사 회장이 타 협력사 방 id 로 직접 조작 시도 → 권한 거부(시트 없음·데이터 변화 없음)
    pg.evaluate("""() => {
      var b = document.createElement('button'); b.id = '__probe_del'; b.setAttribute('data-act', 'ask-delete-proom'); b.setAttribute('data-id', 'demo-rm-inst1');
      b.style.display = 'none'; document.body.appendChild(b); b.click(); b.remove();
    }""")
    pg.wait_for_timeout(200)
    opened = pg.locator('.sheet').count()
    pg.evaluate("""() => {
      var b = document.createElement('button'); b.id = '__probe_tog'; b.setAttribute('data-act', 'toggle-proom'); b.setAttribute('data-id', 'demo-rm-inst1');
      b.style.display = 'none'; document.body.appendChild(b); b.click(); b.remove();
    }""")
    pg.wait_for_timeout(300)
    inst_active = pg.evaluate("() => JSON.parse(localStorage.getItem('jdrum_admin_demo_v1')).rooms.filter(r => r.id === 'demo-rm-inst1').map(r => r.is_active)")
    rec('6-격리', '협력사 회장이 타 협력사 방 삭제·토글 시도 → 시트 안 열림 · 데이터 불변', opened == 0 and inst_active == [True] and pg.locator('.proom-item').count() == 3, [opened, inst_active])
    # 6-2. 제휴 강사(instructor_admin) 전환 → 자기 방·예약만
    switch_role('instructor_admin')
    tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('6-격리', '제휴 강사 4탭(연습실·방 관리 포함)', tabs == ['our', 'bill', 'prooms', 'requests'], tabs)
    tab('prooms')
    it = main_text()
    rec('6-격리', '제휴 강사: 원스틱 드럼레슨 · 자기 방 1개(개인 레슨방)만', pg.inner_text('.pt') == '🥁 연습실·방 관리' and '원스틱 드럼레슨' in pg.inner_text('.ps') and pg.locator('.proom-item').count() == 1 and '개인 레슨방' in it, pg.locator('.proom-item').count())
    rec('6-격리', '타 협력사 방·예약(합주실 A·QA 합주실 B·동호회 회원 01) 비노출', '합주실 A' not in it and 'QA 합주실 B' not in it and '동호회 회원 01' not in it)
    rec('6-격리', '제휴 강사 오늘 예약 1건(14:00~15:00 개인 레슨방 제자 01)', pg.locator('.pbrow').count() == 1 and '14:00~15:00' in pg.inner_text('#proomBookingList') and '제자 01' in pg.inner_text('#proomBookingList') and '개인 레슨방' in pg.inner_text('#proomBookingList'), pg.inner_text('#proomBookingList').replace('\n', ' | '))
    pg.click('[data-act="proom-date"][data-delta="1"]'); pg.wait_for_timeout(220)
    rec('6-격리', '제휴 강사 내일 예약 1건(17:00~18:00 제자 02)', pg.locator('.pbrow').count() == 1 and '17:00~18:00' in pg.inner_text('#proomBookingList') and '제자 02' in pg.inner_text('#proomBookingList'), pg.inner_text('#proomBookingList').replace('\n', ' | '))
    pg.click('[data-act="proom-date"][data-delta="0"]'); pg.wait_for_timeout(220)
    # 제휴 강사 방 추가 → 협력사 회장 화면에 안 보여야 함
    pg.click('[data-act="add-proom"]'); pg.wait_for_timeout(220)
    pg.fill('#f-rmname', 'QA 강사방'); pg.fill('#f-rmcap', '1')
    pg.click('form[data-form="proom"] button[type="submit"]'); pg.wait_for_timeout(400)
    rec('6-격리', '제휴 강사 방 추가(QA 강사방) → 자기 방 2개', pg.locator('.proom-item').count() == 2 and find_room('QA 강사방').count() == 1)
    switch_role('partner_admin')
    tab('prooms')
    rec('6-격리', '협력사 회장 화면: QA 강사방·개인 레슨방 비노출 · 자기 방 3개 유지', pg.locator('.proom-item').count() == 3 and 'QA 강사방' not in main_text() and '개인 레슨방' not in main_text(), pg.locator('.proom-item').count())
    # 정리: 제휴 강사 QA 강사방 삭제
    switch_role('instructor_admin')
    tab('prooms')
    find_room('QA 강사방').locator('[data-act="ask-delete-proom"]').click(); pg.wait_for_timeout(200)
    rec('6-방삭제', '제휴 강사 QA 강사방 삭제 확인 시트', '연습실 방 삭제' in pg.inner_text('.sheet-h') and 'QA 강사방' in pg.inner_text('.sheet'), pg.inner_text('.sheet').replace('\n', ' | ')[:160] if pg.locator('.sheet').count() else '')
    pg.click('[data-act="confirm-yes"]'); pg.wait_for_timeout(400)
    rec('6-방삭제', '삭제 후 자기 방 1개(개인 레슨방) · 토스트', pg.locator('.proom-item').count() == 1 and 'QA 강사방' not in main_text() and '연습실 방을 삭제했습니다' in pg.inner_text('#toast'), pg.locator('.proom-item').count())

    # ───────────────────────────────────────────────
    # 7. 본사 관리자(owner): 협력사 필터 · 전체 현황 · 대리 관리 · 본점 무변경
    # ───────────────────────────────────────────────
    switch_role('owner')
    tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('7-owner', 'owner 6탭(기존 그대로 · 4층 연습실 포함)', tabs == ['summary', 'partners', 'members', 'room', 'requests', 'settings'], tabs)
    tab('room')
    chips = pg.eval_on_selector_all('#roomScopeChips .chip', 'els => els.map(e => e.textContent)')
    rec('7-필터', '협력사 필터 칩: 본점 4층 · 전체 · 리듬 드럼동호회 · 스틱 음악학원 · 원스틱 드럼레슨', chips == ['본점 4층', '전체', '리듬 드럼동호회', '스틱 음악학원', '원스틱 드럼레슨'], chips)
    rec('7-필터', '기본 선택: 본점 4층', pg.get_attribute('#roomScopeChips .chip[data-scope="hq"]', 'aria-pressed') == 'true')
    rec('7-본점', '본점 4층 화면 그대로: 제목 4층 연습실 · 월회원 6명 · 오늘 예약 2건', pg.inner_text('.pt') == '4층 연습실' and pg.locator('.room-row').count() == 6 and pg.locator('.brow2').count() == 2 and '동호회 회원 01' not in pg.inner_text('#roomBookingList'), [pg.locator('.room-row').count(), pg.locator('.brow2').count()])
    pc = pg.inner_text('#partnerRoomsCard')
    rec('7-본점', '협력사 연습실 현황 카드: 방 6개 · 오늘 예약 3건', '방 6개 · 오늘 예약 3건' in pc and pg.locator('#partnerRoomsCard [data-partner-rooms]').count() == 3, pc.replace('\n', ' | ')[:220])
    rec('7-본점', '협력사별 요약: 리듬 방 3개(운영 2)·오늘 1건 / 스틱 2개(2)·1건 / 원스틱 1개(1)·1건', '방 3개 (운영 2개) · 오늘 예약 1건' in pg.inner_text('[data-partner-rooms="demo-club"]') and '방 2개 (운영 2개) · 오늘 예약 1건' in pg.inner_text('[data-partner-rooms="demo-acad"]') and '방 1개 (운영 1개) · 오늘 예약 1건' in pg.inner_text('[data-partner-rooms="demo-inst"]'), [pg.inner_text('[data-partner-rooms="demo-club"]').replace('\n', ' | '), pg.inner_text('[data-partner-rooms="demo-inst"]').replace('\n', ' | ')])
    ok, w = overflow_ok()
    rec('7-레이아웃', '390px 가로 넘침 0 (본점 + 협력사 현황 카드)', ok, w)

    # 전체
    pg.click('#roomScopeChips .chip[data-scope="all"]'); pg.wait_for_timeout(250)
    ov = pg.inner_text('#roomsOverviewAll')
    rec('7-전체', '전체 현황: 카드 4개(본점·리듬·스틱·원스틱) · 방 11개 · 오늘 예약 5건', pg.locator('#roomsOverviewAll .roomcard').count() == 4 and '방 11개 · 오늘 예약 5건' in pg.inner_text('#roomsOverviewAll h2'), pg.inner_text('#roomsOverviewAll h2'))
    rec('7-전체', '본점 카드: 방 5개(운영 5) · 오늘 예약 2건 · 14:00~16:00 1번 방 연습실회원 05', '방 5개 (운영 5) · 오늘 예약 2건' in pg.inner_text('[data-room-scope-card="hq"]') and '14:00~16:00' in pg.inner_text('[data-room-scope-card="hq"]') and '1번 방' in pg.inner_text('[data-room-scope-card="hq"]') and '연습실회원 05' in pg.inner_text('[data-room-scope-card="hq"]'), pg.inner_text('[data-room-scope-card="hq"]').replace('\n', ' | ')[:240])
    rec('7-전체', '리듬 카드: 방 3개(운영 2) · 오늘 예약 1건(18:00~20:00 합주실 A 동호회 회원 01)', '방 3개 (운영 2) · 오늘 예약 1건' in pg.inner_text('[data-room-scope-card="demo-club"]') and '18:00~20:00' in pg.inner_text('[data-room-scope-card="demo-club"]') and '합주실 A' in pg.inner_text('[data-room-scope-card="demo-club"]') and '동호회 회원 01' in pg.inner_text('[data-room-scope-card="demo-club"]') and '20:00~21:30' not in ov, pg.inner_text('[data-room-scope-card="demo-club"]').replace('\n', ' | ')[:240])
    rec('7-전체', '스틱 카드: 방 2개(운영 2) · 오늘 예약 1건(16:00~17:00 드럼 레슨실 1)', pg.locator('[data-room-scope-card="demo-acad"]').count() == 1 and '방 2개 (운영 2) · 오늘 예약 1건' in pg.inner_text('[data-room-scope-card="demo-acad"]') and '16:00~17:00' in pg.inner_text('[data-room-scope-card="demo-acad"]') and '드럼 레슨실 1' in pg.inner_text('[data-room-scope-card="demo-acad"]'), pg.inner_text('[data-room-scope-card="demo-acad"]').replace('\n', ' | ')[:240])
    rec('7-전체', '원스틱 카드: 방 1개(운영 1) · 오늘 예약 1건(14:00~15:00 개인 레슨방 제자 01)', '방 1개 (운영 1) · 오늘 예약 1건' in pg.inner_text('[data-room-scope-card="demo-inst"]') and '14:00~15:00' in pg.inner_text('[data-room-scope-card="demo-inst"]') and '개인 레슨방' in pg.inner_text('[data-room-scope-card="demo-inst"]') and '제자 01' in pg.inner_text('[data-room-scope-card="demo-inst"]'), pg.inner_text('[data-room-scope-card="demo-inst"]').replace('\n', ' | ')[:240])
    ok, w = overflow_ok()
    rec('7-레이아웃', '390px 가로 넘침 0 (전체 연습실 현황)', ok, w)

    # 협력사 카드 → 그 협력사 관리 화면
    pg.click('[data-room-scope-card="demo-club"] [data-act="room-scope"]'); pg.wait_for_timeout(250)
    rec('7-대리관리', '리듬 드럼동호회 관리 화면: 제목·방 3개·수정/비활성/삭제/방 추가 버튼', pg.inner_text('.det-title') == '리듬 드럼동호회' and pg.locator('.proom-item').count() == 3 and pg.locator('[data-act="add-proom"]').count() == 1 and pg.locator('.proom-item [data-act="edit-proom"]').count() == 3 and pg.locator('.proom-item [data-act="toggle-proom"]').count() == 3 and pg.locator('.proom-item [data-act="ask-delete-proom"]').count() == 3, [pg.inner_text('.det-title') if pg.locator('.det-title').count() else '', pg.locator('.proom-item').count()])
    rec('7-대리관리', '리듬 연습생 예약 1건 · 수정 버튼 · 예약 추가 버튼', pg.locator('.pbrow').count() == 1 and pg.locator('.pbrow', has_text='동호회 회원 01').count() == 1 and pg.locator('.pbrow [data-act="edit-pbooking"]').count() == 1 and pg.locator('[data-act="add-pbooking"]').count() == 1, pg.locator('.pbrow').count())
    # 본사가 대리로 방 추가 → 삭제
    pg.click('[data-act="add-proom"]'); pg.wait_for_timeout(220)
    pg.fill('#f-rmname', '본사 대리 등록방'); pg.fill('#f-rmcap', '2')
    pg.click('form[data-form="proom"] button[type="submit"]'); pg.wait_for_timeout(420)
    rec('7-대리관리', '본사가 협력사 방 추가(본사 대리 등록방) → 4개', pg.locator('.proom-item').count() == 4 and find_room('본사 대리 등록방').count() == 1 and '연습실 방을 추가했습니다' in pg.inner_text('#toast'), pg.locator('.proom-item').count())
    find_room('본사 대리 등록방').locator('[data-act="ask-delete-proom"]').click(); pg.wait_for_timeout(220)
    pg.click('[data-act="confirm-yes"]'); pg.wait_for_timeout(420)
    rec('7-대리관리', '본사가 협력사 방 삭제 → 3개', pg.locator('.proom-item').count() == 3 and '본사 대리 등록방' not in main_text() and '연습실 방을 삭제했습니다' in pg.inner_text('#toast'), pg.locator('.proom-item').count())
    ok, w = overflow_ok()
    rec('7-레이아웃', '390px 가로 넘침 0 (협력사 관리 화면)', ok, w)

    # 본점 복귀
    pg.click('#roomScopeChips .chip[data-scope="hq"]'); pg.wait_for_timeout(250)
    rec('7-본점', '본점 4층 복귀: 월회원 6명 · 오늘 예약 2건 · 제목 4층 연습실', pg.inner_text('.pt') == '4층 연습실' and pg.locator('.room-row').count() == 6 and pg.locator('.brow2').count() == 2, [pg.locator('.room-row').count(), pg.locator('.brow2').count()])

    # 7-2. 협력사 방·예약은 본점 데이터와 완전히 분리 (요약 금액 불변 1,212,000)
    tab('summary')
    rec('7-본점', '요약 예상 매출 그대로 1,212,000원(협력사 방·예약은 매출 계산과 무관)', '1,212,000' in pg.inner_text('#summaryTotal'), pg.inner_text('#summaryTotal'))

    # ───────────────────────────────────────────────
    # 8. 서브 관리자: 협력사 현황 보기 전용
    # ───────────────────────────────────────────────
    switch_role('sub_admin')
    tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('8-서브', '서브 4탭(기존 그대로)', tabs == ['partners', 'members', 'room', 'requests'], tabs)
    tab('room')
    rec('8-서브', '서브 본점 화면: 월회원 6명 · 오늘 예약 2건 · 협력사 현황 카드', pg.locator('.room-row').count() == 6 and pg.locator('.brow2').count() == 2 and pg.locator('#partnerRoomsCard').count() == 1)
    pg.click('#roomScopeChips .chip[data-scope="all"]'); pg.wait_for_timeout(250)
    rec('8-서브', '서브 전체 현황: 카드 4개 · 방·예약 관리 버튼 대신 보기 버튼 · 안내 문구', pg.locator('#roomsOverviewAll .roomcard').count() == 4 and '방·예약 보기 ›' in pg.inner_text('[data-room-scope-card="demo-club"]') and '메인 관리자만 할 수 있습니다' in pg.inner_text('#roomsOverviewAll'), pg.inner_text('[data-room-scope-card="demo-club"]').replace('\n', ' | ')[:160])
    pg.click('[data-room-scope-card="demo-club"] [data-act="room-scope"]'); pg.wait_for_timeout(250)
    sub_cnt = pg.locator('.proom-item').count()
    sub_bk = pg.locator('.pbrow').count()
    sub_forb = pg.locator('[data-act="add-proom"], [data-act="edit-proom"], [data-act="toggle-proom"], [data-act="ask-delete-proom"], [data-act="add-pbooking"], [data-act="edit-pbooking"]').count()
    sub_ro = '읽기 전용' in main_text()
    rec('8-서브', '서브 협력사 화면(읽기 전용): 방 3개·예약 1건 표시 · 방 추가/수정/삭제·예약 추가/수정 버튼 없음', sub_cnt == 3 and sub_bk == 1 and sub_forb == 0 and sub_ro, [sub_cnt, sub_bk, sub_forb, sub_ro, pg.locator('.sheet').count()])

    # ───────────────────────────────────────────────
    # 9. 스크린샷 2장 (초기화한 상태)
    # ───────────────────────────────────────────────
    boot_fresh('partner_admin')
    tab('prooms')
    pg.wait_for_timeout(200)
    pg.set_viewport_size({'width': 390, 'height': 1800})
    pg.wait_for_timeout(180)
    sh1 = SHOTS / 'partner_rooms_manage.png'
    pg.screenshot(path=str(sh1))
    rec('9-스크린샷', 'partner_rooms_manage.png 저장 (협력사 회장 연습실·방 관리: 방 3개·예약 1건)', sh1.exists() and sh1.stat().st_size > 10000 and '🥁 연습실·방 관리' in main_text() and pg.locator('.proom-item').count() == 3 and pg.locator('.pbrow').count() == 1, sh1.stat().st_size if sh1.exists() else 0)

    boot_fresh('owner')
    tab('room')
    pg.click('#roomScopeChips .chip[data-scope="all"]'); pg.wait_for_timeout(250)
    pg.set_viewport_size({'width': 390, 'height': 2100})
    pg.wait_for_timeout(180)
    sh2 = SHOTS / 'partner_rooms_owner_all.png'
    pg.screenshot(path=str(sh2))
    rec('9-스크린샷', 'partner_rooms_owner_all.png 저장 (본사 전체 연습실 현황: 방 11개·오늘 예약 5건)', sh2.exists() and sh2.stat().st_size > 10000 and pg.locator('#roomsOverviewAll .roomcard').count() == 4 and '전체 연습실 현황' in main_text() and '협력사 연습실 현황' not in main_text(), sh2.stat().st_size if sh2.exists() else 0)

    # ───────────────────────────────────────────────
    # 10. 콘솔 오류 0
    # ───────────────────────────────────────────────
    rec('10-콘솔', '콘솔 에러 0 · pageerror 0', len(errors) == 0, errors)

    browser.close()

fails = [r for r in results if not r['pass']]
summary = {'total': len(results), 'pass': len(results) - len(fails), 'fail': len(fails), 'failed': fails}
(OUT / 'qa_partner_rooms_results.json').write_text(json.dumps({'summary': summary, 'results': results}, ensure_ascii=False, indent=2), encoding='utf-8')
print(f"\n=== PARTNER ROOMS TOTAL {len(results)} · PASS {len(results)-len(fails)} · FAIL {len(fails)} ===")
if fails:
    for f in fails:
        print('FAILED:', f['scenario'], f['step'], f['detail'])
sys.exit(1 if fails else 0)

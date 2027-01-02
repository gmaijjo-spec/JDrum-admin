/*!
 * JDrum 관리자 · 협력사 별도 웹앱 (정적 SPA)
 * - 브랜드: JDrum / JDrum 연습실
 * - 모드 ① 체험(데모): localStorage 저장 · 4개 역할 원탭 전환
 * - 모드 ② 실제 Supabase: 이메일·비밀번호 로그인 + DB RLS 권한 강제 (anon key만 사용)
 * - 제휴 강사 정산 공식: 연습실 임대료 = min(max(회원비 - 강사료 고정액, 0), 임대료 상한), 강사료 = 회원비 - 임대료
 */
(function () {
  'use strict';

  /* ═════════════════════════ 상수 ═════════════════════════ */
  var LS = { DEMO: 'jdrum_admin_demo_v1', ROLE: 'jdrum_admin_role', SUPA: 'jdrum_admin_supa', FORCE_DEMO: 'jdrum_admin_demo_force' };
  /* 체험(데모) 바로가기 주소의 ?demo= 값 — 1: 데모 강제 진입 · 0: 실전(로그인) 모드 복귀 */
  function readDemoQuery() {
    try {
      var q = new URLSearchParams(window.location.search || '');
      if (!q.has('demo')) return null;
      var v = String(q.get('demo') || '').toLowerCase();
      if (v === '1' || v === 'true' || v === 'on' || v === 'yes') return '1';
      if (v === '0' || v === 'false' || v === 'off' || v === 'no') return '0';
    } catch (e) {}
    return null;
  }
  function stripDemoQuery() {
    try {
      var q = new URLSearchParams(window.location.search || '');
      if (!q.has('demo')) return;
      q.delete('demo');
      var s = q.toString();
      if (window.history && typeof window.history.replaceState === 'function') {
        window.history.replaceState(window.history.state, '', window.location.pathname + (s ? '?' + s : '') + (window.location.hash || ''));
      }
    } catch (e) {}
  }
  function applyDemoQuery() {
    var d = readDemoQuery();
    if (d === '1') { try { localStorage.setItem(LS.FORCE_DEMO, '1'); } catch (e) {} }
    else if (d === '0') { try { localStorage.removeItem(LS.FORCE_DEMO); } catch (e) {} }
    if (d !== null) stripDemoQuery();
  }
  var DB_NOT_READY_MSG = 'DB 초기화(schema.sql) 실행 필요 — Supabase SQL Editor에서 supabase/schema.sql을 실행한 뒤 새로고침해 주세요.';
  var SUPABASE_CDN = [
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2',
    'https://unpkg.com/@supabase/supabase-js@2'
  ];
  var JDRUM_URL = 'https://gmaijjo-spec.github.io/JDrum/';
  var DEFAULT_CFG = {
    personal_monthly: 7000,
    club_base: 30000, club_limit: 15, club_extra: 2000,
    academy_base: 50000, academy_limit: 30, academy_extra: 2000,
    instructor_base: 100000, instructor_rent_cap: 100000,
    bank_notice: ''
  };
  var QUICK_FEES = [
    { v: 150000, l: '15만' }, { v: 200000, l: '20만' }, { v: 250000, l: '25만' }, { v: 300000, l: '30만' }
  ];
  var ROLE_META = {
    owner: { label: '메인', full: '메인 관리자', cls: 'rb-owner', desc: '매출 요약 · 요금 설정 · 입금 확정 · 삭제까지' },
    sub_admin: { label: '서브', full: '서브 관리자', cls: 'rb-sub', desc: '회원 관리 · 4층 연습실 예약 · 요청 큐 정리 (매출·요금·삭제 숨김)' },
    partner_admin: { label: '협력사', full: '협력사 회장님', cls: 'rb-partner', desc: '우리 회원·연습실 방 구축·연습생 예약·이번 달 청구' },
    instructor_admin: { label: '제휴 강사', full: '제휴 강사', cls: 'rb-instructor', desc: '우리 제자·연습실 방 구축·연습생 예약·이번 달 정산' }
  };
  var TABS_BY_ROLE = {
    owner: ['summary', 'partners', 'members', 'room', 'requests', 'settings'],
    sub_admin: ['partners', 'members', 'room', 'requests'],
    partner_admin: ['our', 'bill', 'prooms', 'requests'],
    instructor_admin: ['our', 'bill', 'prooms', 'requests']
  };
  var TAB_META = {
    summary: { label: '요약', icon: 'summary' },
    partners: { label: '협력사', icon: 'partners' },
    members: { label: '개인·레슨', icon: 'members' },
    room: { label: '4층 연습실', icon: 'room' },
    prooms: { label: '연습실·방 관리', icon: 'rooms' },
    requests: { label: '요청 큐', icon: 'requests' },
    settings: { label: '설정', icon: 'settings' },
    our: { label: '우리 회원', icon: 'our' },
    bill: { label: '이번 달 청구', icon: 'bill' }
  };
  var TYPE_LABEL = { club: '동호회', academy: '학원', instructor: '제휴 강사', personal: '개인 악보회원', lesson: '레슨회원', room: '4층 연습실' };
  var TABLE_LABEL = {
    partners: '협력사', partner_members: '협력사 회원', members: '개인·레슨 회원', payments: '입금',
    pricing_config: '요금 기준', score_requests: '요청 큐', profiles: '계정',
    practice_room_bookings: '4층 연습실 예약', practice_room_payments: '4층 연습실 회비', practice_rooms: '연습실 방'
  };
  /* ── 4층 연습실 (2단계: Supabase 통합) ── */
  var ROOM_ORDER = ['r1', 'r2', 'r3', 'pad', 'vocal'];
  var ROOM_META = {
    r1: { label: '1번 방 (드럼)', short: '1번 방' },
    r2: { label: '2번 방 (드럼)', short: '2번 방' },
    r3: { label: '3번 방 (드럼)', short: '3번 방' },
    pad: { label: '패드 연습실', short: '패드' },
    vocal: { label: '보컬·색소폰 연습실', short: '보컬·색소폰' }
  };
  var ROOM_STATUS = { reserved: '예약', completed: '이용완료', cancelled: '취소' };
  var ROOM_TYPES = ['개인', '레슨', '합주'];
  var ROOM_TYPE_CLS = { '개인': 't-personal', '레슨': 't-lesson', '합주': 't-club' };
  var ROOM_MISSING_LINK_PR = '<a class="link" href="supabase/migration_practice_room.sql" target="_blank" rel="noopener">migration_practice_room.sql</a>';
  var ROOM_MISSING_LINK_PARTNER = '<a class="link" href="supabase/migration_partner_rooms.sql" target="_blank" rel="noopener">migration_partner_rooms.sql</a>';
  var ROOM_FEE_DEFAULT = 100000;
  var REQ_STATUS = { waiting: '대기', in_progress: '채보중', done: '완료' };
  var REQ_STATUS_ORDER = ['waiting', 'in_progress', 'done'];
  var PRIORITY_LABEL = { high: '높음', normal: '보통' };
  var REQ_TYPES = ['레슨회원', '개인', '협력사'];
  var PAY_LABEL = { paid: '입금 완료', pending_confirm: '확인 요청', unpaid: '미입금' };
  var PAY_CLS = { paid: 'pay-paid', pending_confirm: 'pay-pending', unpaid: 'pay-unpaid' };
  var DEMO_ACCOUNT = {
    owner: { name: '메인 관리자', partner_id: null },
    sub_admin: { name: '서브 관리자', partner_id: null },
    partner_admin: { name: '김하모 회장', partner_id: 'demo-club' },
    instructor_admin: { name: '이스틱 강사', partner_id: 'demo-inst' }
  };
  var ICONS = {
    summary: '<svg viewBox="0 0 24 24"><path d="M3 20h18"/><path d="M6 20v-9"/><path d="M12 20V4"/><path d="M18 20v-6"/></svg>',
    partners: '<svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    members: '<svg viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    requests: '<svg viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
    settings: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
    our: '<svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    bill: '<svg viewBox="0 0 24 24"><path d="M6 2h12v20l-2-1.5L14 22l-2-1.5L10 22l-2-1.5L6 22V2z"/><path d="M9 7h6M9 11h6M9 15h4"/></svg>',
    room: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="8" rx="8" ry="3.2"/><path d="M4 8v8c0 1.8 3.6 3.2 8 3.2s8-1.4 8-3.2V8"/><path d="M4 12c0 1.8 3.6 3.2 8 3.2s8-1.4 8-3.2"/></svg>',
    rooms: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="7" rx="8" ry="3"/><path d="M4 7v8c0 1.7 3.6 3 8 3s8-1.3 8-3V7"/><path d="M7.5 18.2L6 21"/><path d="M16.5 18.2L18 21"/><path d="M9 10.5l3 2 3-2"/></svg>'
  };

  /* ═════════════════════════ 상태 ═════════════════════════ */
  var S = {
    mode: 'demo', ready: false, fatal: '', month: '',
    authEmail: '', userId: null, profile: null,
    tab: '', detailPartnerId: null, filter: 'all',
    cfg: null, partners: [], pms: [], members: [], requests: [], audit: [], bills: [],
    supaCfg: null, demoForced: false, dbNotReady: false, sheet: null, loginError: '',
    roomMonth: '', roomDate: '', roomFilter: 'all', roomBookings: [], roomPayments: [], roomMissing: false,
    rooms: [], roomScope: 'hq', proomDate: '', proomFilter: 'all'
  };
  var DEMO = null; // 데모 저장소 (localStorage JSON)
  var DB = { sb: null };

  /* ═════════════════════════ 유틸 ═════════════════════════ */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;';
    });
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function monthOf(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1); }
  function fmtMonth(mk) { var p = String(mk || '').split('-'); return p[0] + '년 ' + Number(p[1]) + '월'; }
  function nowIso() { return new Date().toISOString(); }
  function isoAgo(ms) { return new Date(Date.now() - ms).toISOString(); }
  function num(n) { return Number(n || 0).toLocaleString('ko-KR'); }
  function num0(n) { var x = Number(n); return isFinite(x) ? x : 0; }
  function won(n) { return num(Math.round(Number(n) || 0)) + '원'; }
  function uid() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0; var v = c === 'x' ? r : (r & 3 | 8); return v.toString(16);
    });
  }
  function fmtDT(iso) {
    if (!iso) return '';
    var d = new Date(iso); if (isNaN(d.getTime())) return String(iso).slice(0, 16);
    return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function daysUntil(dateStr) {
    if (!dateStr) return null;
    var p = String(dateStr).slice(0, 10).split('-').map(Number);
    var t = new Date(); var a = new Date(t.getFullYear(), t.getMonth(), t.getDate());
    return Math.round((new Date(p[0], p[1] - 1, p[2]) - a) / 86400000);
  }
  function addDaysStr(n) { var d = new Date(); d.setDate(d.getDate() + n); return ymd(d); }
  function dateStrPlus(n) { return addDaysStr(n); }
  function shiftDate(dateStr, delta) {
    var p = String(dateStr || '').slice(0, 10).split('-').map(Number);
    if (p.length !== 3 || !isFinite(p[0])) return ymd(new Date());
    var d = new Date(p[0], p[1] - 1, p[2] + Number(delta || 0));
    return ymd(d);
  }
  function monthAdd(mk, delta) {
    var p = String(mk || '').split('-').map(Number);
    if (p.length !== 2 || !isFinite(p[0])) return monthOf(new Date());
    return monthOf(new Date(p[0], p[1] - 1 + Number(delta || 0), 1));
  }
  function monthLastDay(mk) {
    var p = String(mk || '').split('-').map(Number);
    if (p.length !== 2 || !isFinite(p[0])) return mk + '-31';
    var d = new Date(p[0], p[1], 0);
    return p[0] + '-' + pad2(p[1]) + '-' + pad2(d.getDate());
  }
  function dowLabel(dateStr) {
    var p = String(dateStr || '').slice(0, 10).split('-').map(Number);
    if (p.length !== 3 || !isFinite(p[0])) return '';
    return ['일', '월', '화', '수', '목', '금', '토'][new Date(p[0], p[1] - 1, p[2]).getDay()];
  }
  function minLabel(m) { var x = Math.max(0, Math.round(Number(m) || 0)); return pad2(Math.floor(x / 60)) + ':' + pad2(x % 60); }
  function durLabel(mins) {
    var x = Math.max(0, Math.round(Number(mins) || 0)); var h = Math.floor(x / 60), m = x % 60;
    if (h > 0 && m > 0) return h + '시간 ' + m + '분';
    if (h > 0) return h + '시간';
    return m + '분';
  }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function findById(arr, id) {
    for (var i = 0; i < (arr || []).length; i++) if (arr[i].id === id) return arr[i];
    return null;
  }
  function val(id) { var el = document.getElementById(id); return el ? String(el.value == null ? '' : el.value) : ''; }
  function setText(id, text) { var el = document.getElementById(id); if (el) el.textContent = text; }
  function toast(msg) {
    var el = document.getElementById('toast'); if (!el) return;
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }
  function normalizeCfg(o) {
    o = (o && typeof o === 'object') ? o : {};
    function n(v, d) { var x = Number(v); return isFinite(x) && x >= 0 ? Math.round(x) : d; }
    return {
      personal_monthly: n(o.personal_monthly, DEFAULT_CFG.personal_monthly),
      club_base: n(o.club_base, DEFAULT_CFG.club_base),
      club_limit: n(o.club_limit, DEFAULT_CFG.club_limit),
      club_extra: n(o.club_extra, DEFAULT_CFG.club_extra),
      academy_base: n(o.academy_base, DEFAULT_CFG.academy_base),
      academy_limit: n(o.academy_limit, DEFAULT_CFG.academy_limit),
      academy_extra: n(o.academy_extra, DEFAULT_CFG.academy_extra),
      instructor_base: n(o.instructor_base, DEFAULT_CFG.instructor_base),
      instructor_rent_cap: n(o.instructor_rent_cap, DEFAULT_CFG.instructor_rent_cap),
      bank_notice: typeof o.bank_notice === 'string' ? o.bank_notice : ''
    };
  }
  function headPrefix(type) { return type === 'academy' ? '원장' : type === 'instructor' ? '강사' : '회장'; }
  function isExcludedReq(r) { return /\((예시|테스트)\)|（(예시|테스트)）/.test(String(r && r.title || '')); }

  /* ═════════════════════════ 계산 (정산 공식) ═════════════════════════ */
  /* 제휴 강사 정산: 연습실 임대료 = min(max(회원비 - 강사료 고정액, 0), 임대료 상한), 강사료 = 회원비 - 임대료 */
  function instSplit(fee, cfg) {
    var f = Math.max(0, Math.round(Number(fee) || 0));
    var base = Number(cfg && cfg.instructor_base != null ? cfg.instructor_base : DEFAULT_CFG.instructor_base);
    var cap = Number(cfg && cfg.instructor_rent_cap != null ? cfg.instructor_rent_cap : DEFAULT_CFG.instructor_rent_cap);
    var rent = Math.min(Math.max(f - base, 0), cap);
    return { fee: f, rent: rent, pay: f - rent };
  }
  function memberBillable(m, month) {
    if (!m || m.status !== 'active') return false;
    if (m.expires_at && String(m.expires_at).slice(0, 10) < month + '-01') return false;
    return true;
  }
  function memberState(m) {
    if (m.status === 'paused') return { code: 'paused', label: '휴회', cls: 'b-pause' };
    if (m.expires_at) {
      var d = daysUntil(m.expires_at);
      if (d < 0) return { code: 'expired', label: '만료됨', cls: 'b-expired' };
      if (d === 0) return { code: 'soon', label: '오늘 만료', cls: 'b-soon' };
      if (d <= 14) return { code: 'soon', label: '만료 D-' + d, cls: 'b-soon' };
    }
    return { code: 'active', label: '활동', cls: 'b-active' };
  }
  function stateBadge(st) { return '<span class="badge ' + st.cls + '">' + st.label + '</span>'; }

  /* ═════════════════════════ 데모 데이터 ═════════════════════════ */
  function demoProfile(role) {
    var a = DEMO_ACCOUNT[role] || DEMO_ACCOUNT.owner;
    return { id: 'demo-' + role, name: a.name, role: role, partner_id: a.partner_id, active: true };
  }
  function seedDemo() {
    var month = monthOf(new Date());
    var created = isoAgo(86400000 * 3);
    var partners = [
      { id: 'demo-club', name: '리듬 드럼동호회', type: 'club', manager_name: '김하모', phone: '010-0000-0001', memo: '매주 토요일 오후 합주 · 초보 환영', active: true, created_at: created },
      { id: 'demo-acad', name: '스틱 음악학원', type: 'academy', manager_name: '박원장', phone: '010-0000-0002', memo: '방과 후 드럼반 운영', active: true, created_at: created },
      { id: 'demo-inst', name: '원스틱 드럼레슨', type: 'instructor', manager_name: '이스틱', phone: '010-0000-0003', memo: '개인 레슨 제자 6명', active: true, created_at: created }
    ];
    var pms = [];
    var i;
    for (i = 1; i <= 17; i++) {
      pms.push({ id: 'demo-pm-c' + pad2(i), partner_id: 'demo-club', name: '동호회 회원 ' + pad2(i), phone_last4: pad2(i) + '01', fee: 0, status: i === 17 ? 'paused' : 'active', note: i === 17 ? '다음 달 합류 예정' : '', created_at: created });
    }
    for (i = 1; i <= 31; i++) {
      pms.push({ id: 'demo-pm-a' + pad2(i), partner_id: 'demo-acad', name: '학원 수강생 ' + pad2(i), phone_last4: pad2(i) + '02', fee: 0, status: 'active', note: '', created_at: created });
    }
    var fees = [150000, 150000, 200000, 200000, 250000, 300000];
    fees.forEach(function (f, idx) {
      pms.push({ id: 'demo-pm-i' + pad2(idx + 1), partner_id: 'demo-inst', name: '제자 ' + pad2(idx + 1), phone_last4: pad2(idx + 1) + '03', fee: f, status: 'active', note: idx === 0 ? '입문 3개월차' : '', created_at: created });
    });
    var members = [
      { id: 'demo-m-p1', name: '개인회원 01', phone: '010-0000-0101', kind: 'personal', status: 'active', expires_at: null, note: '', created_at: created },
      { id: 'demo-m-p2', name: '개인회원 02', phone: '010-0000-0102', kind: 'personal', status: 'active', expires_at: dateStrPlus(12), note: '', created_at: created },
      { id: 'demo-m-p3', name: '개인회원 03', phone: '010-0000-0103', kind: 'personal', status: 'active', expires_at: null, note: '', created_at: created },
      { id: 'demo-m-p4', name: '개인회원 04', phone: '010-0000-0104', kind: 'personal', status: 'active', expires_at: null, note: '악보 3곡 신청', created_at: created },
      { id: 'demo-m-l1', name: '레슨회원 01', phone: '010-0000-0201', kind: 'lesson', status: 'active', expires_at: null, note: '레슨 무료 악보 열람', created_at: created },
      { id: 'demo-m-l2', name: '레슨회원 02', phone: '010-0000-0202', kind: 'lesson', status: 'active', expires_at: null, note: '', created_at: created }
    ];
    /* 4층 연습실 월회원 6명 (목업 — 이름·전화번호 모두 가상) — 이번 달 완납 4명 / 미납 2명 */
    var prevMonth = monthAdd(month, -1);
    var curStart = month + '-01', curEnd = monthLastDay(month);
    var prevStart = prevMonth + '-01', prevEnd = monthLastDay(prevMonth);
    var roomMocks = [
      { id: 'demo-m-r1', name: '연습실회원 01', phone: '010-0000-0301', start: curStart, end: curEnd, paid: 'paid' },
      { id: 'demo-m-r2', name: '연습실회원 02', phone: '010-0000-0302', start: curStart, end: curEnd, paid: 'paid' },
      { id: 'demo-m-r3', name: '연습실회원 03', phone: '010-0000-0303', start: curStart, end: curEnd, paid: 'paid' },
      { id: 'demo-m-r4', name: '연습실회원 04', phone: '010-0000-0304', start: curStart, end: curEnd, paid: 'paid' },
      { id: 'demo-m-r5', name: '연습실회원 05', phone: '010-0000-0305', start: prevStart, end: prevEnd, paid: 'unpaid' },
      { id: 'demo-m-r6', name: '연습실회원 06', phone: '010-0000-0306', start: curStart, end: curEnd, paid: 'unpaid' }
    ];
    var roomPay = {};
    roomMocks.forEach(function (r) {
      members.push({ id: r.id, name: r.name, phone: r.phone, kind: 'lesson', status: 'active', expires_at: null, note: '4층 연습실 월회원', created_at: created, is_room_member: true, room_fee: ROOM_FEE_DEFAULT, room_start_date: r.start, room_end_date: r.end });
      roomPay[r.id + '|' + month] = {
        member_id: r.id, month: month, amount: ROOM_FEE_DEFAULT, status: r.paid,
        paid_at: r.paid === 'paid' ? isoAgo(86400000) : null, confirmed_by: r.paid === 'paid' ? '메인 관리자' : ''
      };
      if (r.id === 'demo-m-r5') {
        roomPay[r.id + '|' + prevMonth] = { member_id: r.id, month: prevMonth, amount: ROOM_FEE_DEFAULT, status: 'paid', paid_at: isoAgo(86400000 * 30), confirmed_by: '메인 관리자' };
      }
    });
    var roomBookings = [
      { id: 'demo-b1', booking_date: dateStrPlus(0), start_min: 840, end_min: 960, room: 'r1', room_id: 'hq-r1', partner_id: null, member_id: 'demo-m-r5', booker_name: '연습실회원 05', phone: '010-0000-0305', amount: 0, pay_status: 'member', pay_method: '월회원', status: 'reserved', memo: '', created_at: created },
      { id: 'demo-b2', booking_date: dateStrPlus(0), start_min: 1080, end_min: 1170, room: 'r2', room_id: 'hq-r2', partner_id: null, member_id: null, booker_name: '시간제 손님', phone: '010-0000-0401', amount: 20000, pay_status: 'unpaid', pay_method: '', status: 'reserved', memo: '현장 결제', created_at: created },
      { id: 'demo-b3', booking_date: dateStrPlus(1), start_min: 900, end_min: 990, room: 'r1', room_id: 'hq-r1', partner_id: null, member_id: 'demo-m-r1', booker_name: '연습실회원 01', phone: '010-0000-0301', amount: 0, pay_status: 'member', pay_method: '월회원', status: 'reserved', memo: '', created_at: created },
      { id: 'demo-b4', booking_date: dateStrPlus(-1), start_min: 1140, end_min: 1230, room: 'r3', room_id: 'hq-r3', partner_id: null, member_id: 'demo-m-r2', booker_name: '연습실회원 02', phone: '010-0000-0302', amount: 0, pay_status: 'member', pay_method: '월회원', status: 'completed', memo: '', created_at: created },
      /* 협력사별 연습실 방 예약 — partner_id 가 있어 본점 4층 예약 목록에는 나오지 않습니다. */
      { id: 'demo-pb1', booking_date: dateStrPlus(0), start_min: 1080, end_min: 1200, room: 'demo-rm-club1', room_id: 'demo-rm-club1', partner_id: 'demo-club', member_id: null, booker_name: '동호회 회원 01', phone: '010-0000-0001', amount: 0, pay_status: 'paid', pay_method: '협력사 예약', status: 'reserved', memo: '합주 연습', created_at: created },
      { id: 'demo-pb2', booking_date: dateStrPlus(0), start_min: 960, end_min: 1020, room: 'demo-rm-acad1', room_id: 'demo-rm-acad1', partner_id: 'demo-acad', member_id: null, booker_name: '학원 수강생 01', phone: '010-0000-0001', amount: 0, pay_status: 'paid', pay_method: '협력사 예약', status: 'reserved', memo: '', created_at: created },
      { id: 'demo-pb3', booking_date: dateStrPlus(0), start_min: 840, end_min: 900, room: 'demo-rm-inst1', room_id: 'demo-rm-inst1', partner_id: 'demo-inst', member_id: null, booker_name: '제자 01', phone: '010-0000-0001', amount: 0, pay_status: 'paid', pay_method: '협력사 예약', status: 'reserved', memo: '개인 레슨', created_at: created },
      { id: 'demo-pb4', booking_date: dateStrPlus(1), start_min: 1020, end_min: 1080, room: 'demo-rm-inst1', room_id: 'demo-rm-inst1', partner_id: 'demo-inst', member_id: null, booker_name: '제자 02', phone: '010-0000-0002', amount: 0, pay_status: 'paid', pay_method: '협력사 예약', status: 'reserved', memo: '', created_at: created }
    ];
    /* 연습실 방 — partner_id null = 본점 4층(기본 5개 방) / 값 있음 = 협력사가 직접 구축한 방 */
    var rooms = [
      { id: 'hq-r1', partner_id: null, name: '1번 방 (드럼)', room_type: '개인', capacity: 1, equipment_note: '드럼 세트 · 메트로놈', open_time: '09:00', close_time: '22:00', is_active: true, sort_order: 1, created_at: created },
      { id: 'hq-r2', partner_id: null, name: '2번 방 (드럼)', room_type: '개인', capacity: 1, equipment_note: '드럼 세트 · 메트로놈', open_time: '09:00', close_time: '22:00', is_active: true, sort_order: 2, created_at: created },
      { id: 'hq-r3', partner_id: null, name: '3번 방 (드럼)', room_type: '개인', capacity: 1, equipment_note: '드럼 세트 · 메트로놈', open_time: '09:00', close_time: '22:00', is_active: true, sort_order: 3, created_at: created },
      { id: 'hq-pad', partner_id: null, name: '패드 연습실', room_type: '개인', capacity: 2, equipment_note: '전자드럼 패드 2대', open_time: '09:00', close_time: '22:00', is_active: true, sort_order: 4, created_at: created },
      { id: 'hq-vocal', partner_id: null, name: '보컬·색소폰 연습실', room_type: '개인', capacity: 2, equipment_note: '마이크 · 앰프', open_time: '09:00', close_time: '22:00', is_active: true, sort_order: 5, created_at: created },
      { id: 'demo-rm-club1', partner_id: 'demo-club', name: '합주실 A', room_type: '합주', capacity: 6, equipment_note: '드럼 세트 · 앰프 2 · 건반', open_time: '10:00', close_time: '22:00', is_active: true, sort_order: 1, created_at: created },
      { id: 'demo-rm-club2', partner_id: 'demo-club', name: '연습방 1', room_type: '개인', capacity: 1, equipment_note: '전자드럼 1대', open_time: '09:00', close_time: '23:00', is_active: true, sort_order: 2, created_at: created },
      { id: 'demo-rm-club3', partner_id: 'demo-club', name: '연습방 2', room_type: '개인', capacity: 1, equipment_note: '방음 보수 · 점검 중', open_time: '09:00', close_time: '22:00', is_active: false, sort_order: 3, created_at: created },
      { id: 'demo-rm-acad1', partner_id: 'demo-acad', name: '드럼 레슨실 1', room_type: '레슨', capacity: 2, equipment_note: '어쿠스틱 드럼 · 방음', open_time: '12:00', close_time: '21:00', is_active: true, sort_order: 1, created_at: created },
      { id: 'demo-rm-acad2', partner_id: 'demo-acad', name: '드럼 레슨실 2', room_type: '레슨', capacity: 2, equipment_note: '전자드럼 · 태블릿', open_time: '12:00', close_time: '21:00', is_active: true, sort_order: 2, created_at: created },
      { id: 'demo-rm-inst1', partner_id: 'demo-inst', name: '개인 레슨방', room_type: '레슨', capacity: 1, equipment_note: '드럼 세트 · 메트로놈', open_time: '10:00', close_time: '22:00', is_active: true, sort_order: 1, created_at: created }
    ];
    var requests = [
      { id: 'demo-rq1', title: 'Hotel California', artist: 'Eagles', youtube_url: 'https://www.youtube.com/watch?v=09839DpTctU', requester_id: null, requester_name: '리듬 드럼동호회', requester_type: '협력사', priority: 'high', status: 'waiting', note: '인트로 필인 포함', created_at: isoAgo(86400000 * 2) },
      { id: 'demo-rq2', title: 'Superstition', artist: 'Stevie Wonder', youtube_url: '', requester_id: null, requester_name: '개인회원 01', requester_type: '개인', priority: 'normal', status: 'waiting', note: '', created_at: isoAgo(86400000 * 1) },
      { id: 'demo-rq3', title: 'Take Five', artist: 'The Dave Brubeck Quartet', youtube_url: '', requester_id: null, requester_name: '레슨회원 01', requester_type: '레슨회원', priority: 'normal', status: 'in_progress', note: '5/4 박자', created_at: isoAgo(86400000 * 3) },
      { id: 'demo-rq4', title: 'Rosanna', artist: 'TOTO', youtube_url: '', requester_id: null, requester_name: '스틱 음악학원', requester_type: '협력사', priority: 'high', status: 'done', note: '', created_at: isoAgo(86400000 * 5) },
      { id: 'demo-rq5', title: '(예시) 샘플 채보곡', artist: '예시', youtube_url: '', requester_id: null, requester_name: '체험 예시', requester_type: '개인', priority: 'normal', status: 'waiting', note: '예시 데이터', created_at: isoAgo(3600000 * 6) }
    ];
    var pay = {};
    pay[month + '|partner|demo-club'] = { status: 'paid', confirmed_by: '메인 관리자', confirmed_at: isoAgo(86400000) };
    pay[month + '|partner|demo-acad'] = { status: 'unpaid' };
    pay[month + '|partner|demo-inst'] = { status: 'pending_confirm', requested_by: '이스틱 강사', requested_at: isoAgo(3600000 * 2) };
    pay[month + '|member|demo-m-p1'] = { status: 'paid', confirmed_by: '메인 관리자', confirmed_at: isoAgo(86400000) };
    pay[month + '|member|demo-m-p2'] = { status: 'paid', confirmed_by: '메인 관리자', confirmed_at: isoAgo(86400000) };
    pay[month + '|member|demo-m-p3'] = { status: 'unpaid' };
    pay[month + '|member|demo-m-p4'] = { status: 'unpaid' };
    var audit = [
      { id: 'demo-a1', actor_id: null, actor_name: '메인 관리자', actor_role: 'owner', action: 'update', target_table: 'pricing_config', target_id: '1', before_json: {}, after_json: { instructor_base: 100000, instructor_rent_cap: 100000 }, created_at: isoAgo(3600000 * 20) },
      { id: 'demo-a2', actor_id: null, actor_name: '메인 관리자', actor_role: 'owner', action: 'insert', target_table: 'partner_members', target_id: 'demo-pm-i06', before_json: null, after_json: { name: '제자 06', fee: 300000, partner_id: 'demo-inst' }, created_at: isoAgo(3600000 * 19) },
      { id: 'demo-a3', actor_id: null, actor_name: '이스틱 강사', actor_role: 'instructor_admin', action: 'update', target_table: 'payments', target_id: 'demo-inst', before_json: { target_type: 'partner', target_id: 'demo-inst', status: 'unpaid' }, after_json: { target_type: 'partner', target_id: 'demo-inst', status: 'pending_confirm', billed_amount: 500000 }, created_at: isoAgo(3600000 * 2) }
    ];
    return { v: 3, cfg: clone(DEFAULT_CFG), partners: partners, partner_members: pms, members: members, requests: requests, audit: audit, pay: pay, room_payments: roomPay, room_bookings: roomBookings, rooms: rooms };
  }
  function loadDemoStore() {
    var d = null;
    try { d = JSON.parse(localStorage.getItem(LS.DEMO) || 'null'); } catch (e) { d = null; }
    if (!d || !Array.isArray(d.partners) || d.v !== 3) {
      d = seedDemo();
      try { localStorage.setItem(LS.DEMO, JSON.stringify(d)); } catch (e) {}
    }
    if (!d.pay || typeof d.pay !== 'object') d.pay = {};
    if (!Array.isArray(d.audit)) d.audit = [];
    if (!Array.isArray(d.requests)) d.requests = [];
    if (!Array.isArray(d.members)) d.members = [];
    if (!Array.isArray(d.partner_members)) d.partner_members = [];
    if (!Array.isArray(d.room_bookings)) d.room_bookings = [];
    if (!d.room_payments || typeof d.room_payments !== 'object') d.room_payments = {};
    if (!Array.isArray(d.rooms)) d.rooms = [];
    return d;
  }
  function saveDemoStore() {
    try { localStorage.setItem(LS.DEMO, JSON.stringify(DEMO)); } catch (e) {}
  }
  function demoLog(action, table, targetId, before, after) {
    DEMO.audit = DEMO.audit || [];
    DEMO.audit.unshift({
      id: uid(), actor_id: null, actor_name: (S.profile && S.profile.name) || '', actor_role: (S.profile && S.profile.role) || '',
      action: action, target_table: table, target_id: String(targetId == null ? '' : targetId),
      before_json: before == null ? null : clone(before), after_json: after == null ? null : clone(after), created_at: nowIso()
    });
    if (DEMO.audit.length > 100) DEMO.audit.length = 100;
  }
  function actorName() { return (S.profile && S.profile.name) || ''; }
  function loadDemoIntoState() {
    DEMO = loadDemoStore();
    var role = null;
    try { role = localStorage.getItem(LS.ROLE); } catch (e) {}
    if (!ROLE_META[role]) role = 'owner';
    S.profile = demoProfile(role);
    S.cfg = normalizeCfg(DEMO.cfg);
    S.partners = DEMO.partners.slice().sort(function (a, b) { return String(a.created_at || '').localeCompare(String(b.created_at || '')); });
    S.pms = DEMO.partner_members.slice();
    S.members = DEMO.members.slice();
    S.requests = DEMO.requests.slice();
    S.audit = (DEMO.audit || []).slice();
    S.roomBookings = (DEMO.room_bookings || []).slice();
    S.rooms = (DEMO.rooms || []).slice();
    S.roomPayments = Object.keys(DEMO.room_payments || {}).map(function (k) { return DEMO.room_payments[k]; });
    S.roomMissing = false;
    S.bills = buildDemoBills();
    S.ready = true;
  }
  function buildDemoBills() {
    var cfg = S.cfg, out = [], pay = (DEMO && DEMO.pay) || {};
    S.partners.forEach(function (p) {
      var list = S.pms.filter(function (m) { return m.partner_id === p.id && m.status === 'active'; });
      var amount, detail;
      if (p.type === 'instructor') {
        var sumFee = 0, rent = 0, paySum = 0, groups = {};
        list.forEach(function (m) {
          var sp = instSplit(m.fee, cfg);
          sumFee += sp.fee; rent += sp.rent; paySum += sp.pay;
          groups[sp.fee] = (groups[sp.fee] || 0) + 1;
        });
        amount = rent;
        detail = {
          count: list.length, sum_fee: sumFee, rent: rent, instructor_pay: paySum,
          inst_base: cfg.instructor_base, inst_rent_cap: cfg.instructor_rent_cap,
          fee_groups: Object.keys(groups).map(Number).sort(function (a, b) { return a - b; }).map(function (f) { return { fee: f, n: groups[f] }; })
        };
      } else {
        var rule = p.type === 'academy'
          ? { base: cfg.academy_base, incl: cfg.academy_limit, extra: cfg.academy_extra }
          : { base: cfg.club_base, incl: cfg.club_limit, extra: cfg.club_extra };
        var over = Math.max(0, list.length - rule.incl);
        amount = rule.base + over * rule.extra;
        detail = { count: list.length, over: over, base: rule.base, incl: rule.incl, extra: rule.extra };
      }
      var st = pay[S.month + '|partner|' + p.id] || {};
      out.push({
        key: 'partner:' + p.id, target_type: 'partner', target_id: p.id, name: p.name, type: p.type, manager_name: p.manager_name,
        amount: amount, detail: detail, status: st.status || 'unpaid',
        requested_by: st.requested_by || '', requested_at: st.requested_at || null,
        confirmed_by: st.confirmed_by || '', confirmed_at: st.confirmed_at || null
      });
    });
    S.members.filter(function (m) { return m.kind === 'personal' && memberBillable(m, S.month); }).forEach(function (m) {
      var st = pay[S.month + '|member|' + m.id] || {};
      out.push({
        key: 'member:' + m.id, target_type: 'member', target_id: m.id, name: m.name, type: 'personal',
        amount: cfg.personal_monthly, detail: { kind: 'personal' }, status: st.status || 'unpaid',
        requested_by: st.requested_by || '', requested_at: st.requested_at || null,
        confirmed_by: st.confirmed_by || '', confirmed_at: st.confirmed_at || null
      });
    });
    return out;
  }
  function billsFromPayments(rows) {
    var partnerOrder = S.partners.map(function (p) { return p.id; });
    var out = [];
    (rows || []).forEach(function (r) {
      if (r.target_type === 'partner') {
        var p = findById(S.partners, r.target_id);
        out.push({
          key: 'partner:' + r.target_id, target_type: 'partner', target_id: r.target_id,
          name: p ? p.name : '(삭제된 협력사)', type: p ? p.type : 'club', manager_name: p ? p.manager_name : '',
          amount: num0(r.billed_amount), detail: r.detail || {}, status: r.status || 'unpaid',
          requested_by: r.requested_by || '', requested_at: r.requested_at || null,
          confirmed_by: r.confirmed_by || '', confirmed_at: r.confirmed_at || null
        });
      } else {
        var m = findById(S.members, r.target_id);
        if (m && m.kind !== 'personal') return;
        out.push({
          key: 'member:' + r.target_id, target_type: 'member', target_id: r.target_id,
          name: m ? m.name : '(삭제된 회원)', type: 'personal',
          amount: num0(r.billed_amount), detail: r.detail || { kind: 'personal' }, status: r.status || 'unpaid',
          requested_by: r.requested_by || '', requested_at: r.requested_at || null,
          confirmed_by: r.confirmed_by || '', confirmed_at: r.confirmed_at || null
        });
      }
    });
    out.sort(function (a, b) {
      var ai = a.target_type === 'partner' ? partnerOrder.indexOf(a.target_id) : 100000;
      var bi = b.target_type === 'partner' ? partnerOrder.indexOf(b.target_id) : 100000;
      if (ai < 0) ai = 99999; if (bi < 0) bi = 99999;
      return ai - bi;
    });
    return out;
  }

  /* ═════════════════════════ Supabase 연결 ═════════════════════════ */
  function globalSupaCfg() {
    var g = window.JDRUM_ADMIN_SUPABASE;
    if (g && g.url && g.anonKey) return { url: String(g.url).replace(/\/+$/, ''), anonKey: String(g.anonKey) };
    return null;
  }
  function readSupaCfg() {
    try {
      // 체험(데모) 바로가기(?demo=1) · 로그인 화면의 [체험(데모) 모드로 둘러보기]:
      // 로컬 연결 설정이나 남아 있는 로그인 세션이 있어도 실전 DB를 전혀 건드리지 않고 데모로 엽니다.
      if (localStorage.getItem(LS.FORCE_DEMO) === '1') return null;
      var raw = localStorage.getItem(LS.SUPA);
      if (raw) { var o = JSON.parse(raw); if (o && o.url && o.anonKey) return { url: o.url, anonKey: o.anonKey }; }
    } catch (e) {}
    return globalSupaCfg();
  }
  function isDbNotInit(err) {
    var m = String((err && err.message) || err || '');
    var c = String((err && err.code) || '');
    return c === 'PGRST205' || c === '42P01' || /Could not find the table|schema cache|relation .* does not exist/i.test(m);
  }
  function dbErrText(err) {
    if (isDbNotInit(err)) return DB_NOT_READY_MSG;
    var m = String((err && err.message) || err || '');
    var c = String((err && err.code) || '');
    if (c === '42501' && /permission denied for (table|function|schema)/i.test(m)) {
      return 'DB 권한 설정 필요 — Supabase SQL Editor에서 supabase/schema.sql을 다시 실행해 주세요. (' + m + ')';
    }
    return failMsg(err);
  }
  function dbNoticeHtml() {
    return '<div class="hintbox warn" id="dbNotReadyNote"><b>DB 초기화(schema.sql) 실행 필요</b><br>' +
      'Supabase 프로젝트에 아직 테이블이 없습니다. Supabase SQL Editor에서 <b>supabase/schema.sql</b> 전체를 실행한 뒤 새로고침해 주세요. ' +
      '<a class="link" href="supabase/schema.sql" target="_blank" rel="noopener">schema.sql 보기</a></div>';
  }
  function ensureSupabaseLib() {
    if (window.supabase && typeof window.supabase.createClient === 'function') return Promise.resolve();
    return new Promise(function (resolve, reject) {
      var idx = 0;
      function tryLoad() {
        if (idx >= SUPABASE_CDN.length) { reject(new Error('Supabase 라이브러리를 불러오지 못했습니다. 네트워크 연결을 확인해 주세요.')); return; }
        var s = document.createElement('script');
        s.src = SUPABASE_CDN[idx++];
        s.async = true;
        s.onload = function () { if (window.supabase) resolve(); else tryLoad(); };
        s.onerror = function () { s.remove(); tryLoad(); };
        document.head.appendChild(s);
      }
      tryLoad();
    });
  }
  function isServiceRoleKey(k) {
    if (typeof k !== 'string') return false;
    if (/^\s*sb_secret_/i.test(k)) return true;
    if (k.indexOf('service_role') >= 0) return true;
    var parts = k.split('.');
    if (parts.length === 3) {
      try {
        var b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        while (b64.length % 4) b64 += '=';
        var payload = JSON.parse(atob(b64));
        if (payload && payload.role === 'service_role') return true;
      } catch (e) {}
    }
    return false;
  }

  async function boot() {
    S.month = monthOf(new Date());
    if (!S.roomMonth) S.roomMonth = S.month;
    if (!S.roomDate) S.roomDate = ymd(new Date());
    if (!S.proomDate) S.proomDate = ymd(new Date());
    if (!S.roomScope) S.roomScope = 'hq';
    S.fatal = ''; S.dbNotReady = false;
    applyDemoQuery(); // ?demo=1 → 데모 강제 / ?demo=0 → 실전 복귀 (쿼리는 주소에서 정리)
    var cfg = readSupaCfg();
    if (cfg) {
      S.mode = 'supa'; S.supaCfg = cfg; S.demoForced = false;
      try {
        if (isServiceRoleKey(cfg.anonKey)) throw new Error('공개 키(anon 또는 sb_publishable_…)만 사용할 수 있습니다. service_role·sb_secret_ 키는 브라우저에 넣을 수 없습니다.');
        await ensureSupabaseLib();
        DB.sb = window.supabase.createClient(cfg.url, cfg.anonKey);
        // 스키마 확인: 테이블이 아직 없으면(PGRST205) 로그인 화면에 'DB 초기화(schema.sql) 실행 필요' 안내를 띄웁니다.
        try {
          var probe = await DB.sb.from('profiles').select('id').limit(1);
          if (probe && probe.error && isDbNotInit(probe.error)) S.dbNotReady = true;
        } catch (pe) {}
        var sess = await DB.sb.auth.getSession();
        if (sess && sess.data && sess.data.session) {
          await enterSupaSession(sess.data.session);
        } else {
          S.ready = true; render();
        }
        DB.sb.auth.onAuthStateChange(function (evt) {
          if (evt === 'SIGNED_OUT') { S.profile = null; S.ready = true; render(); }
        });
      } catch (e) {
        S.fatal = (e && e.message) ? e.message : String(e);
        S.ready = true; render();
      }
      return;
    }
    S.mode = 'demo';
    S.profile = null;
    var gcfg = globalSupaCfg();
    S.demoForced = !!gcfg;
    S.supaCfg = gcfg; // 설정 화면에 연결 정보를 보여 주기 위함 (데모에서는 사용하지 않음)
    loadDemoIntoState();
    if (!S.tab) S.tab = TABS_BY_ROLE[S.profile.role][0];
    render();
  }

  async function enterSupaSession(session) {
    S.authEmail = (session && session.user && session.user.email) || '';
    S.userId = session && session.user ? session.user.id : null;
    S.loginError = '';
    var r = await DB.sb.from('profiles').select('*').eq('id', S.userId).maybeSingle();
    if (r.error) {
      if (isDbNotInit(r.error)) { S.dbNotReady = true; S.loginError = ''; }
      else S.loginError = '권한 정보를 불러오지 못했습니다: ' + dbErrText(r.error);
      S.profile = null; S.ready = true; render(); return;
    }
    S.dbNotReady = false;
    var prof = r.data;
    if (!prof || !prof.active || !ROLE_META[prof.role]) {
      S.profile = { id: S.userId, name: S.authEmail, role: 'member', partner_id: null, active: false };
      S.ready = true; render(); return;
    }
    S.profile = { id: prof.id, name: prof.name || S.authEmail, role: prof.role, partner_id: prof.partner_id || null, active: true };
    S.tab = TABS_BY_ROLE[prof.role][0];
    S.detailPartnerId = null;
    S.roomMonth = S.month; S.roomDate = ymd(new Date()); S.roomFilter = 'all';
    S.roomScope = 'hq'; S.proomDate = ymd(new Date()); S.proomFilter = 'all';
    await reload();
  }

  async function reload() {
    if (S.mode === 'demo') { loadDemoIntoState(); render(); return; }
    var sb = DB.sb, role = S.profile.role, month = S.month;
    if (!sb) return;
    try {
      if (role === 'owner') {
        var sync = await sb.rpc('jd_sync_payments', { p_month: month });
        if (sync && sync.error) console.warn('[JDrum-admin] jd_sync_payments:', sync.error.message);
      }
      var staff = role === 'owner' || role === 'sub_admin';
      var q = [];
      q.push(sb.from('partners').select('*').order('created_at', { ascending: true }));
      q.push(sb.from('partner_members').select('*').order('created_at', { ascending: true }));
      if (staff) q.push(sb.from('members').select('*').order('created_at', { ascending: true }));
      q.push(sb.from('score_requests').select('*').order('created_at', { ascending: false }));
      q.push(sb.from('payments').select('*').eq('month', month));
      if (role === 'owner') {
        q.push(sb.from('pricing_config').select('*').eq('id', 1).maybeSingle());
        q.push(sb.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(40));
      }
      var res = await Promise.all(q);
      var i = 0;
      var rPartners = res[i++], rPms = res[i++], rMembers = staff ? res[i++] : null, rReqs = res[i++], rPays = res[i++];
      var rCfg = role === 'owner' ? res[i++] : null, rAudit = role === 'owner' ? res[i++] : null;
      var errs = [rPartners, rPms, rMembers, rReqs, rPays, rCfg, rAudit].filter(function (x) { return x && x.error; });
      if (errs.length) {
        console.warn('[JDrum-admin] load errors:', errs.map(function (x) { return x.error.message; }).join(' / '));
        if (isDbNotInit(errs[0].error)) S.dbNotReady = true;
        toast('일부 데이터를 불러오지 못했습니다: ' + dbErrText(errs[0].error));
      } else {
        S.dbNotReady = false;
      }
      S.partners = rPartners.data || [];
      S.pms = rPms.data || [];
      S.members = rMembers ? (rMembers.data || []) : [];
      S.requests = rReqs.data || [];
      S.cfg = rCfg ? (rCfg.data || null) : null;
      S.audit = rAudit ? (rAudit.data || []) : [];
      S.bills = billsFromPayments(rPays.data || []);
      /* 연습실 테이블 (migration_practice_room.sql · migration_partner_rooms.sql) — 아직 실행 전이면(PGRST205)
         앱 전체는 그대로 두고 연습실 화면에만 ‘실행 필요’ 안내를 띄웁니다.
         · owner·sub_admin : 전체 연습실 방·예약
         · partner_admin·instructor_admin : DB RLS 로 자기 협력사 방·예약만 조회
         · practice_room_payments(월 회비)는 본사 직원만 조회합니다. */
      try {
        var rq = [
          sb.from('practice_rooms').select('*').order('sort_order', { ascending: true }),
          sb.from('practice_room_bookings').select('*').order('booking_date', { ascending: true })
        ];
        if (staff) rq.push(sb.from('practice_room_payments').select('*'));
        var rRoom = await Promise.all(rq);
        var rErr = (rRoom[0] && rRoom[0].error) || (rRoom[1] && rRoom[1].error) || (rRoom[2] && rRoom[2].error);
        if (rErr) {
          S.roomMissing = isDbNotInit(rErr);
          if (!S.roomMissing) console.warn('[JDrum-admin] room load:', rErr.message || rErr);
          S.rooms = []; S.roomBookings = []; S.roomPayments = [];
        } else {
          S.roomMissing = false;
          S.rooms = (rRoom[0] && rRoom[0].data) || [];
          S.roomBookings = (rRoom[1] && rRoom[1].data) || [];
          S.roomPayments = staff ? ((rRoom[2] && rRoom[2].data) || []) : [];
        }
      } catch (re) {
        S.roomMissing = isDbNotInit(re);
        S.rooms = []; S.roomBookings = []; S.roomPayments = [];
      }
      S.ready = true;
      render();
    } catch (e) {
      console.error(e);
      if (isDbNotInit(e)) S.dbNotReady = true;
      toast('불러오기 실패: ' + dbErrText(e));
      S.ready = true; render();
    }
  }

  /* ═════════════════════════ 데이터 조작 (데모 = localStorage / Supabase = RLS) ═════════════════════════ */
  function failMsg(error) { return (error && error.message) ? error.message : String(error); }

  async function opSavePartner(data, id) {
    if (S.mode === 'demo') {
      if (id) {
        var i = DEMO.partners.findIndex(function (p) { return p.id === id; });
        if (i < 0) return { error: '협력사를 찾을 수 없습니다.' };
        var before = clone(DEMO.partners[i]);
        DEMO.partners[i] = Object.assign({}, before, data, { updated_at: nowIso() });
        demoLog('update', 'partners', id, before, DEMO.partners[i]);
      } else {
        var p = Object.assign({ id: uid(), active: true, created_at: nowIso() }, data);
        DEMO.partners.push(p);
        demoLog('insert', 'partners', p.id, null, p);
      }
      saveDemoStore(); await reload(); return { ok: true };
    }
    var r = id
      ? await DB.sb.from('partners').update(Object.assign({}, data, { updated_at: nowIso() })).eq('id', id)
      : await DB.sb.from('partners').insert(data);
    if (r.error) return { error: dbErrText(r.error) };
    await reload(); return { ok: true };
  }
  async function opDeletePartner(id) {
    if (S.mode === 'demo') {
      var p = findById(DEMO.partners, id); if (!p) return { ok: true };
      DEMO.partners = DEMO.partners.filter(function (x) { return x.id !== id; });
      DEMO.partner_members = DEMO.partner_members.filter(function (m) { return m.partner_id !== id; });
      Object.keys(DEMO.pay || {}).forEach(function (k) { if (k.indexOf('|partner|' + id) >= 0) delete DEMO.pay[k]; });
      demoLog('delete', 'partners', id, p, null);
      saveDemoStore(); await reload(); return { ok: true };
    }
    await DB.sb.from('payments').delete().eq('target_type', 'partner').eq('target_id', id);
    var r = await DB.sb.from('partners').delete().eq('id', id);
    if (r.error) return { error: dbErrText(r.error) };
    await reload(); return { ok: true };
  }
  async function opSavePmember(data, id) {
    if (S.mode === 'demo') {
      if (id) {
        var i = DEMO.partner_members.findIndex(function (m) { return m.id === id; });
        if (i < 0) return { error: '회원을 찾을 수 없습니다.' };
        var before = clone(DEMO.partner_members[i]);
        DEMO.partner_members[i] = Object.assign({}, before, data, { updated_at: nowIso() });
        demoLog('update', 'partner_members', id, before, DEMO.partner_members[i]);
      } else {
        var m = Object.assign({ id: uid(), status: 'active', created_at: nowIso() }, data);
        DEMO.partner_members.push(m);
        demoLog('insert', 'partner_members', m.id, null, m);
      }
      saveDemoStore(); await reload(); return { ok: true };
    }
    var r = id
      ? await DB.sb.from('partner_members').update(Object.assign({}, data, { updated_at: nowIso() })).eq('id', id)
      : await DB.sb.from('partner_members').insert(data);
    if (r.error) return { error: dbErrText(r.error) };
    await reload(); return { ok: true };
  }
  async function opDeletePmember(id) {
    if (S.mode === 'demo') {
      var m = findById(DEMO.partner_members, id); if (!m) return { ok: true };
      DEMO.partner_members = DEMO.partner_members.filter(function (x) { return x.id !== id; });
      demoLog('delete', 'partner_members', id, m, null);
      saveDemoStore(); await reload(); return { ok: true };
    }
    var r = await DB.sb.from('partner_members').delete().eq('id', id);
    if (r.error) return { error: dbErrText(r.error) };
    await reload(); return { ok: true };
  }
  async function opSaveMember(data, id) {
    if (S.mode === 'demo') {
      if (id) {
        var i = DEMO.members.findIndex(function (m) { return m.id === id; });
        if (i < 0) return { error: '회원을 찾을 수 없습니다.' };
        var before = clone(DEMO.members[i]);
        DEMO.members[i] = Object.assign({}, before, data, { updated_at: nowIso() });
        demoLog('update', 'members', id, before, DEMO.members[i]);
      } else {
        var m = Object.assign({ id: uid(), status: 'active', created_at: nowIso() }, data);
        DEMO.members.push(m);
        demoLog('insert', 'members', m.id, null, m);
      }
      saveDemoStore(); await reload(); return { ok: true };
    }
    var r = id
      ? await DB.sb.from('members').update(Object.assign({}, data, { updated_at: nowIso() })).eq('id', id)
      : await DB.sb.from('members').insert(data);
    if (r.error) return { error: dbErrText(r.error) };
    await reload(); return { ok: true };
  }
  async function opDeleteMember(id) {
    if (S.mode === 'demo') {
      var m = findById(DEMO.members, id); if (!m) return { ok: true };
      DEMO.members = DEMO.members.filter(function (x) { return x.id !== id; });
      Object.keys(DEMO.pay || {}).forEach(function (k) { if (k.indexOf('|member|' + id) >= 0) delete DEMO.pay[k]; });
      demoLog('delete', 'members', id, m, null);
      saveDemoStore(); await reload(); return { ok: true };
    }
    await DB.sb.from('payments').delete().eq('target_type', 'member').eq('target_id', id);
    var r = await DB.sb.from('members').delete().eq('id', id);
    if (r.error) return { error: dbErrText(r.error) };
    await reload(); return { ok: true };
  }
  async function opSaveCfg(data) {
    var next = normalizeCfg(data);
    if (S.mode === 'demo') {
      var before = clone(DEMO.cfg || {});
      DEMO.cfg = Object.assign({}, next, { updated_at: nowIso() });
      demoLog('update', 'pricing_config', '1', before, DEMO.cfg);
      saveDemoStore(); await reload(); return { ok: true };
    }
    var r = await DB.sb.from('pricing_config').update(Object.assign({}, next, { updated_at: nowIso() })).eq('id', 1);
    if (r.error) return { error: dbErrText(r.error) };
    await reload(); return { ok: true };
  }
  async function opPayment(bill, op) {
    var key = S.month + '|' + bill.target_type + '|' + bill.target_id;
    if (S.mode === 'demo') {
      var prev = DEMO.pay[key] || { status: 'unpaid' };
      var before = { target_type: bill.target_type, target_id: bill.target_id, status: prev.status, billed_amount: bill.amount };
      var next;
      if (op === 'request') next = { status: 'pending_confirm', requested_by: actorName(), requested_at: nowIso() };
      else if (op === 'confirm') next = Object.assign({}, prev, { status: 'paid', confirmed_by: actorName(), confirmed_at: nowIso() });
      else next = { status: 'unpaid' };
      DEMO.pay[key] = next;
      demoLog('update', 'payments', key, before, { target_type: bill.target_type, target_id: bill.target_id, status: next.status, billed_amount: bill.amount });
      saveDemoStore(); await reload(); return { ok: true };
    }
    var patch;
    if (op === 'request') patch = { status: 'pending_confirm', requested_by: actorName(), requested_at: nowIso() };
    else if (op === 'confirm') patch = { status: 'paid', confirmed_by: actorName(), confirmed_at: nowIso() };
    else patch = { status: 'unpaid', confirmed_by: '', confirmed_at: null, requested_by: '', requested_at: null };
    var r = await DB.sb.from('payments').update(patch).eq('month', S.month).eq('target_type', bill.target_type).eq('target_id', bill.target_id);
    if (r.error) return { error: dbErrText(r.error) };
    await reload(); return { ok: true };
  }
  async function opSaveRequest(data) {
    if (S.mode === 'demo') {
      var r0 = Object.assign({ id: uid(), requester_id: null, created_at: nowIso() }, data);
      DEMO.requests.unshift(r0);
      demoLog('insert', 'score_requests', r0.id, null, r0);
      saveDemoStore(); await reload(); return { ok: true };
    }
    var r = await DB.sb.from('score_requests').insert(data);
    if (r.error) return { error: dbErrText(r.error) };
    await reload(); return { ok: true };
  }
  async function opUpdateRequest(id, patch) {
    if (S.mode === 'demo') {
      var i = DEMO.requests.findIndex(function (x) { return x.id === id; });
      if (i < 0) return { error: '요청을 찾을 수 없습니다.' };
      var before = clone(DEMO.requests[i]);
      DEMO.requests[i] = Object.assign({}, before, patch, { updated_at: nowIso() });
      demoLog('update', 'score_requests', id, before, DEMO.requests[i]);
      saveDemoStore(); await reload(); return { ok: true };
    }
    var r = await DB.sb.from('score_requests').update(Object.assign({}, patch, { updated_at: nowIso() })).eq('id', id);
    if (r.error) return { error: dbErrText(r.error) };
    await reload(); return { ok: true };
  }
  /* ── 4층 연습실: 예약 저장·삭제 / 월 회비 완납·미납 ── */
  async function opSaveBooking(data, id) {
    if (S.mode === 'demo') {
      DEMO.room_bookings = DEMO.room_bookings || [];
      if (id) {
        var i = DEMO.room_bookings.findIndex(function (b) { return b.id === id; });
        if (i < 0) return { error: '예약을 찾을 수 없습니다.' };
        var before = clone(DEMO.room_bookings[i]);
        DEMO.room_bookings[i] = Object.assign({}, before, data, { updated_at: nowIso() });
        demoLog('update', 'practice_room_bookings', id, before, DEMO.room_bookings[i]);
      } else {
        var b0 = Object.assign({ id: uid(), created_at: nowIso() }, data);
        DEMO.room_bookings.push(b0);
        demoLog('insert', 'practice_room_bookings', b0.id, null, b0);
      }
      saveDemoStore(); await reload(); return { ok: true };
    }
    var r = id
      ? await DB.sb.from('practice_room_bookings').update(Object.assign({}, data, { updated_at: nowIso() })).eq('id', id)
      : await DB.sb.from('practice_room_bookings').insert(Object.assign({ created_by: S.userId || null }, data));
    if (r.error) return { error: dbErrText(r.error) };
    await reload(); return { ok: true };
  }
  async function opDeleteBooking(id) {
    if (S.mode === 'demo') {
      var b = null;
      (DEMO.room_bookings || []).forEach(function (x) { if (x.id === id) b = x; });
      if (!b) return { ok: true };
      DEMO.room_bookings = DEMO.room_bookings.filter(function (x) { return x.id !== id; });
      demoLog('delete', 'practice_room_bookings', id, b, null);
      saveDemoStore(); await reload(); return { ok: true };
    }
    var r = await DB.sb.from('practice_room_bookings').delete().eq('id', id);
    if (r.error) return { error: dbErrText(r.error) };
    await reload(); return { ok: true };
  }
  /* ── 연습실 방 (본점 4층 · 협력사별) 저장·삭제 ── */
  async function opSaveRoom(data, id) {
    if (S.mode === 'demo') {
      DEMO.rooms = DEMO.rooms || [];
      if (id) {
        var i = DEMO.rooms.findIndex(function (r) { return r.id === id; });
        if (i < 0) return { error: '연습실 방을 찾을 수 없습니다.' };
        var before = clone(DEMO.rooms[i]);
        DEMO.rooms[i] = Object.assign({}, before, data, { updated_at: nowIso() });
        demoLog('update', 'practice_rooms', id, before, DEMO.rooms[i]);
      } else {
        var r0 = Object.assign({ id: uid(), created_at: nowIso(), sort_order: 0 }, data);
        DEMO.rooms.push(r0);
        demoLog('insert', 'practice_rooms', r0.id, null, r0);
      }
      saveDemoStore(); await reload(); return { ok: true };
    }
    var r = id
      ? await DB.sb.from('practice_rooms').update(Object.assign({}, data, { updated_at: nowIso() })).eq('id', id)
      : await DB.sb.from('practice_rooms').insert(data);
    if (r.error) return { error: dbErrText(r.error) };
    await reload(); return { ok: true };
  }
  async function opDeleteRoom(id) {
    if (S.mode === 'demo') {
      var rm = findById(DEMO.rooms || [], id); if (!rm) return { ok: true };
      DEMO.rooms = (DEMO.rooms || []).filter(function (x) { return x.id !== id; });
      DEMO.room_bookings = (DEMO.room_bookings || []).filter(function (b) { return bookingRoomKey(b) !== id && b.room !== id; });
      demoLog('delete', 'practice_rooms', id, rm, null);
      saveDemoStore(); await reload(); return { ok: true };
    }
    var r = await DB.sb.from('practice_rooms').delete().eq('id', id);
    if (r.error) return { error: dbErrText(r.error) };
    await reload(); return { ok: true };
  }
  async function opRoomPay(member, month, to) {
    var amt = num0(member.room_fee !== undefined && member.room_fee !== null ? member.room_fee : ROOM_FEE_DEFAULT);
    if (S.mode === 'demo') {
      DEMO.room_payments = DEMO.room_payments || {};
      var key = member.id + '|' + month;
      var prev = DEMO.room_payments[key] || { member_id: member.id, month: month, amount: amt, status: 'unpaid', paid_at: null, confirmed_by: '' };
      var before = clone(prev);
      var next = Object.assign({}, prev, { amount: amt, status: to, paid_at: to === 'paid' ? nowIso() : null, confirmed_by: to === 'paid' ? actorName() : '' });
      DEMO.room_payments[key] = next;
      demoLog('update', 'practice_room_payments', key, before, next);
      saveDemoStore(); await reload(); return { ok: true };
    }
    var patch = {
      member_id: member.id, month: month, amount: amt, status: to,
      paid_at: to === 'paid' ? nowIso() : null, confirmed_by: to === 'paid' ? actorName() : '', updated_at: nowIso()
    };
    var r = await DB.sb.from('practice_room_payments').upsert(patch, { onConflict: 'member_id,month' });
    if (r.error) return { error: dbErrText(r.error) };
    await reload(); return { ok: true };
  }

  /* ═════════════════════════ 스코프·파생 값 ═════════════════════════ */
  function isPartnerRole() { return S.profile && (S.profile.role === 'partner_admin' || S.profile.role === 'instructor_admin'); }
  function scopedPartners() {
    if (isPartnerRole()) {
      var own = S.partners.filter(function (p) { return p.id === S.profile.partner_id; });
      return own.length ? own : S.partners.slice(0, 1);
    }
    return S.partners;
  }
  function billOf(targetType, id) {
    for (var i = 0; i < S.bills.length; i++) if (S.bills[i].target_type === targetType && S.bills[i].target_id === id) return S.bills[i];
    return null;
  }
  function findBill(key) {
    for (var i = 0; i < S.bills.length; i++) if (S.bills[i].key === key) return S.bills[i];
    return null;
  }
  function instConsts() {
    var role = S.profile ? S.profile.role : '';
    if (S.mode === 'demo' || role === 'owner') {
      return S.cfg ? { base: S.cfg.instructor_base, cap: S.cfg.instructor_rent_cap } : null;
    }
    if (role === 'sub_admin') return null;
    for (var i = 0; i < S.bills.length; i++) {
      var b = S.bills[i];
      if (b.target_type === 'partner' && b.detail && typeof b.detail.inst_base === 'number') return { base: b.detail.inst_base, cap: b.detail.inst_rent_cap };
    }
    return null;
  }
  function splitSuffix(fee) {
    var c = instConsts(); if (!c) return '';
    var sp = instSplit(fee, { instructor_base: c.base, instructor_rent_cap: c.cap });
    return ' · 임대 ' + won(sp.rent) + ' / 강사 ' + won(sp.pay);
  }
  function currentFeePreview() {
    var inp = document.getElementById('f-fee');
    var fee = Number(String(inp ? inp.value : '').replace(/[^0-9]/g, '')) || 0;
    var c = instConsts(); if (!c) return '';
    var sp = instSplit(fee, { instructor_base: c.base, instructor_rent_cap: c.cap });
    return '<b>1명 기준</b> · 연습실 임대료 <b>' + won(sp.rent) + '</b> · 강사료 <b>' + won(sp.pay) + '</b>' +
      '<span class="cap">강사료 고정액 ' + won(c.base) + ' · 임대료 상한 ' + won(c.cap) + ' · JDrum 악보 이용료는 임대료에 무료 포함</span>';
  }
  function updateFeePreview() { var el = document.getElementById('feePreview'); if (el) el.innerHTML = currentFeePreview(); }

  /* ═════════════════════════ 4층 연습실 파생 값 ═════════════════════════ */
  function roomMembersAll() {
    return (S.members || []).filter(function (m) { return m.is_room_member === true; });
  }
  /* 해당 달 회비 청구 대상: 활동 중이고 등록 시작일이 그 달 말일을 넘지 않는 4층 연습실 월회원 */
  function roomTargetMembers(month) {
    var lastDay = monthLastDay(month);
    return roomMembersAll().filter(function (m) {
      if (m.status === 'paused') return false;
      var sd = m.room_start_date ? String(m.room_start_date).slice(0, 10) : '';
      if (sd && sd > lastDay) return false;
      return true;
    }).sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || ''), 'ko'); });
  }
  function roomPaymentOf(memberId, month) {
    for (var i = 0; i < (S.roomPayments || []).length; i++) {
      var p = S.roomPayments[i];
      if (p.member_id === memberId && p.month === month) return p;
    }
    return null;
  }
  function roomPayStatus(memberId, month) {
    var p = roomPaymentOf(memberId, month);
    return p && p.status === 'paid' ? 'paid' : 'unpaid';
  }
  /* 악보 이용 권한 — 해당 달 회비 완납(paid) + 활동 중일 때 true (DB 함수 jd_is_score_active 와 같은 규칙) */
  function roomScoreActive(m, month) {
    if (!m || m.is_room_member !== true || m.status === 'paused') return false;
    var lastDay = monthLastDay(month);
    if (m.room_start_date && String(m.room_start_date).slice(0, 10) > lastDay) return false;
    return roomPayStatus(m.id, month) === 'paid';
  }
  function roomFeeOf(m) {
    return num0(m && m.room_fee !== undefined && m.room_fee !== null ? m.room_fee : ROOM_FEE_DEFAULT);
  }
  function roomSummary(month) {
    var out = { count: 0, expected: 0, paid: 0, paidCount: 0, unpaid: 0, unpaidCount: 0, active: 0, list: [] };
    roomTargetMembers(month).forEach(function (m) {
      var fee = roomFeeOf(m);
      var st = roomPayStatus(m.id, month);
      var pay = roomPaymentOf(m.id, month);
      out.count++; out.expected += fee;
      if (st === 'paid') { out.paid += fee; out.paidCount++; out.active++; }
      else { out.unpaid += fee; out.unpaidCount++; }
      out.list.push({ member: m, status: st, fee: fee, scoreActive: st === 'paid', payment: pay });
    });
    return out;
  }
  /* 이번 주(월~일) 월회원 차감 예약 사용 횟수 (주 5회 기준 표시용) */
  function roomWeekCount(memberName, dateStr) {
    var p = String(dateStr || '').slice(0, 10).split('-').map(Number);
    if (p.length !== 3 || !isFinite(p[0])) return 0;
    var d = new Date(p[0], p[1] - 1, p[2]);
    var day = d.getDay(); var diff = day === 0 ? -6 : 1 - day;
    var mon = new Date(p[0], p[1] - 1, p[2] + diff);
    var sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
    var from = ymd(mon), to = ymd(sun);
    return (S.roomBookings || []).filter(function (b) {
      return !b.partner_id && b.pay_status === 'member' && b.status !== 'cancelled' && b.booker_name === memberName
        && String(b.booking_date).slice(0, 10) >= from && String(b.booking_date).slice(0, 10) <= to;
    }).length;
  }

  /* ═════════════════════════ 연습실 방 파생 값 (본점 4층 + 협력사별 방·예약) ═════════════════════════ */
  function bookingRoomKey(b) { return (b && b.room_id != null && b.room_id !== '') ? String(b.room_id) : String((b && b.room) || ''); }
  function findBookingById(id) {
    var out = null;
    (S.roomBookings || []).forEach(function (b) { if (b.id === id) out = b; });
    return out;
  }
  function hqRooms() {
    return (S.rooms || []).filter(function (r) { return !r.partner_id; }).sort(function (a, b) {
      return (num0(a.sort_order) - num0(b.sort_order)) || String(a.name || '').localeCompare(String(b.name || ''), 'ko');
    });
  }
  /* 본점 4층 예약의 room 코드(r1·r2·r3·pad·vocal) → practice_rooms.id (본점 4층 기본 방 5개) */
  function hqRoomIdForCode(code) {
    var list = hqRooms();
    if (!list.length) return null;
    var want = (ROOM_META[code] || {}).label || '';
    for (var i = 0; i < list.length; i++) if (want && list[i].name === want) return list[i].id;
    var idx = ROOM_ORDER.indexOf(code);
    return (idx >= 0 && list[idx]) ? list[idx].id : null;
  }
  function partnerRooms(partnerId) {
    var pid = partnerId || null;
    return (S.rooms || []).filter(function (r) { return (r.partner_id || null) === pid; }).sort(function (a, b) {
      return (num0(a.sort_order) - num0(b.sort_order)) || String(a.created_at || '').localeCompare(String(b.created_at || '')) || String(a.name || '').localeCompare(String(b.name || ''), 'ko');
    });
  }
  function roomIsActive(r) { return !(r && r.is_active === false); }
  function roomNameOfBooking(b) {
    if (!b) return '';
    if (!b.partner_id) return (ROOM_META[b.room] || { short: b.room || '-' }).short;
    var r = findById(S.rooms, b.room_id) || findById(S.rooms, b.room);
    return r ? r.name : '삭제된 방';
  }
  /* 예약 겹침 검사 — 같은 날 · 같은 협력사 범위 · 같은 방(room_id 또는 room 코드) · 겹치는 시간 · 취소 제외 */
  function findBookingClash(list, cand) {
    var clash = null;
    var cKey = bookingRoomKey(cand);
    var cDate = String(cand.booking_date || '').slice(0, 10);
    var cPid = cand.partner_id || null;
    (list || []).forEach(function (b) {
      if (clash || (cand.id && b.id === cand.id)) return;
      if ((b.status || 'reserved') === 'cancelled' || cand.status === 'cancelled') return;
      if (String(b.booking_date || '').slice(0, 10) !== cDate) return;
      if ((b.partner_id || null) !== cPid) return;
      if (bookingRoomKey(b) !== cKey) return;
      if (num0(b.start_min) < num0(cand.end_min) && num0(b.end_min) > num0(cand.start_min)) clash = b;
    });
    return clash;
  }
  /* 이 협력사 연습실 방·예약을 관리(등록·수정·삭제)할 수 있는지 — owner 전체 / 협력사·제휴 강사는 자기 협력사만 */
  function canManageRooms(partnerId) {
    var role = S.profile ? S.profile.role : '';
    if (role === 'owner') return true;
    if (role === 'partner_admin' || role === 'instructor_admin') return !!partnerId && partnerId === S.profile.partner_id;
    return false;
  }
  function partnerTodayBookings(partnerId, dateStr) {
    var pid = partnerId || null;
    var d = dateStr || ymd(new Date());
    return (S.roomBookings || []).filter(function (b) {
      return (b.partner_id || null) === pid && String(b.booking_date || '').slice(0, 10) === d && (b.status || 'reserved') !== 'cancelled';
    }).sort(function (a, b) { return num0(a.start_min) - num0(b.start_min); });
  }

  function summarize() {
    var out = {
      total: 0, paid: 0, pending: 0, unpaid: 0, paidCount: 0, pendingCount: 0, unpaidCount: 0,
      club: { places: 0, mem: 0, amount: 0 }, academy: { places: 0, mem: 0, amount: 0 },
      instructor: { places: 0, mem: 0, amount: 0, pay: 0, sum_fee: 0 },
      personal: { count: 0, amount: 0 }, lesson: { count: 0 }, unpaidList: [],
      room: { count: 0, expected: 0, paid: 0, paidCount: 0, unpaid: 0, unpaidCount: 0, active: 0, list: [] }
    };
    S.bills.forEach(function (b) {
      if (b.target_type === 'partner') {
        var p = findById(S.partners, b.target_id);
        var type = p ? p.type : b.type;
        var bucket = type === 'academy' ? out.academy : (type === 'instructor' ? out.instructor : out.club);
        bucket.places++;
        bucket.mem += num0(b.detail && b.detail.count);
        bucket.amount += b.amount;
        if (type === 'instructor') {
          bucket.pay += num0(b.detail && b.detail.instructor_pay);
          bucket.sum_fee += num0(b.detail && b.detail.sum_fee);
        }
      } else {
        out.personal.count++; out.personal.amount += b.amount;
      }
      out.total += b.amount;
      if (b.status === 'paid') { out.paid += b.amount; out.paidCount++; }
      else {
        if (b.status === 'pending_confirm') { out.pending += b.amount; out.pendingCount++; }
        else { out.unpaid += b.amount; out.unpaidCount++; }
        out.unpaidList.push(b);
      }
    });
    out.lesson.count = S.members.filter(function (m) { return m.kind === 'lesson' && m.status === 'active'; }).length;
    /* 4층 연습실 월회원 — 월 회비 납부가 요약 예상 매출·입금 현황에 바로 연동됩니다. */
    var rm = roomSummary(S.month);
    out.room = rm;
    out.total += rm.expected;
    out.paid += rm.paid; out.paidCount += rm.paidCount;
    out.unpaid += rm.unpaid; out.unpaidCount += rm.unpaidCount;
    rm.list.forEach(function (x) {
      if (x.status === 'paid') return;
      out.unpaidList.push({
        key: 'room:' + x.member.id, target_type: 'room', target_id: x.member.id, name: x.member.name,
        type: 'room', amount: x.fee, status: 'unpaid', detail: { room: true, month: S.month, scoreActive: false }
      });
    });
    out.unpaidList.sort(function (a, b) { return b.amount - a.amount; });
    return out;
  }

  /* ═════════════════════════ 뒤로가기 내비게이션 (히스토리 스택) ═════════════════════════
   * - 탭 전환·상세·시트 열기/닫기마다 history.pushState로 화면 상태를 쌓고,
   *   브라우저/안드로이드 뒤로가기(popstate) · 헤더 [← 이전] · Esc · Ctrl+B 로 돌아옵니다.
   * - Backspace는 삭제 키이므로 뒤로가기 단축키로 쓰지 않습니다. */
  var NAV = {
    on: false, bootId: 'jd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    depth: 0, sig: '', stack: [], applying: false, ignorePop: 0, replaceNext: false, pushNext: false
  };
  function navRole() { return (S.profile && ROLE_META[S.profile.role]) ? S.profile.role : ''; }
  function navCanTrack() { return !!(S.ready && S.profile && ROLE_META[S.profile.role]); }
  function navView() {
    var sheet = S.sheet ? clone(S.sheet) : null;
    return { role: navRole(), tab: S.tab || '', detail: S.detailPartnerId || null, sheet: sheet };
  }
  function navSnap() { var v = navView(); return { sig: JSON.stringify(v), view: v }; }
  function navState(snap) { return { __jdrumNav: true, boot: NAV.bootId, depth: NAV.depth, sig: snap.sig, view: snap.view }; }
  function navCanBack() { return NAV.on && (NAV.depth > 0 || !!S.sheet || !!S.detailPartnerId); }
  function navBackBtnHtml() {
    var hide = navCanBack() ? '' : ' hidden';
    return '<button class="navback" type="button" data-act="nav-back" aria-label="이전 화면으로 돌아가기" title="이전 화면 (Esc / Ctrl+B)"' + hide + '><span class="nb-a" aria-hidden="true">←</span><span>이전</span></button>';
  }
  function navUpdateBackBtn() {
    var show = navCanBack();
    var list = document.querySelectorAll('[data-act="nav-back"]');
    for (var i = 0; i < list.length; i++) list[i].hidden = !show;
  }
  function navDisable() {
    if (NAV.on || NAV.depth) { NAV.on = false; NAV.depth = 0; NAV.sig = ''; NAV.stack = []; NAV.ignorePop = 0; }
    try { history.replaceState({ __jdrumNav: true, boot: NAV.bootId, depth: 0, sig: 'login', view: null }, ''); } catch (e) {}
    navUpdateBackBtn();
  }
  function navEnsureInit() {
    if (NAV.on || !navCanTrack()) return;
    NAV.on = true; NAV.depth = 0; NAV.stack = []; NAV.ignorePop = 0;
    var snap = navSnap();
    NAV.sig = snap.sig; NAV.stack[0] = snap;
    try { history.replaceState(navState(snap), ''); } catch (e) {}
    navUpdateBackBtn();
  }
  function navSyncAfterRender() {
    if (!navCanTrack()) { navDisable(); return; }
    if (!NAV.on) { navEnsureInit(); return; }
    if (NAV.applying) return;
    var snap = navSnap();
    if (snap.sig === NAV.sig) { NAV.pushNext = false; NAV.replaceNext = false; navUpdateBackBtn(); return; }
    if (NAV.replaceNext) {
      NAV.replaceNext = false; NAV.pushNext = false;
      NAV.sig = snap.sig; NAV.stack.length = NAV.depth; NAV.stack[NAV.depth] = snap;
      try { history.replaceState(navState(snap), ''); } catch (e) {}
      navUpdateBackBtn(); return;
    }
    var forcePush = NAV.pushNext; NAV.pushNext = false;
    if (!forcePush) {
      for (var i = NAV.depth - 1; i >= 0; i--) {
        if (NAV.stack[i] && NAV.stack[i].sig === snap.sig) {
          var delta = NAV.depth - i;
          NAV.depth = i; NAV.sig = snap.sig; NAV.stack.length = i + 1; NAV.stack[i] = snap;
          NAV.ignorePop += 1;
          try { history.go(-delta); } catch (e) { NAV.ignorePop -= 1; }
          navUpdateBackBtn(); return;
        }
      }
    }
    NAV.depth += 1; NAV.sig = snap.sig;
    NAV.stack.length = NAV.depth; NAV.stack[NAV.depth] = snap;
    try { history.pushState(navState(snap), ''); } catch (e) {}
    navUpdateBackBtn();
  }
  function navBack(fallback) {
    if (NAV.on && NAV.depth > 0) { try { history.back(); return true; } catch (e) {} }
    if (typeof fallback === 'function') fallback();
    return false;
  }
  function navApplyView(v) {
    if (!v) return;
    NAV.applying = true;
    try {
      if (S.mode !== 'demo' && S.profile && v.role && v.role !== S.profile.role) return; // 실전 모드에서는 역할 고정
      if (S.mode === 'demo' && v.role && ROLE_META[v.role] && TABS_BY_ROLE[v.role] && (!S.profile || S.profile.role !== v.role)) {
        try { localStorage.setItem(LS.ROLE, v.role); } catch (e) {}
        S.roomScope = 'hq'; S.proomDate = ymd(new Date()); S.proomFilter = 'all';
        loadDemoIntoState();
      }
      var role = S.profile ? S.profile.role : '';
      var ids = TABS_BY_ROLE[role] || [];
      if (ids.indexOf(v.tab) >= 0) S.tab = v.tab;
      S.detailPartnerId = v.detail || null;
      S.sheet = v.sheet ? clone(v.sheet) : null;
      render();
    } finally { NAV.applying = false; navUpdateBackBtn(); }
  }
  window.addEventListener('popstate', function (e) {
    var st = e.state;
    if (!st || !st.__jdrumNav || st.boot !== NAV.bootId || !NAV.on) return;
    NAV.depth = st.depth || 0; NAV.sig = st.sig || '';
    NAV.stack.length = NAV.depth;
    if (st.view) NAV.stack[NAV.depth] = { sig: NAV.sig, view: st.view };
    if (NAV.ignorePop > 0) { NAV.ignorePop -= 1; navUpdateBackBtn(); return; }
    if (st.view) navApplyView(st.view);
    navUpdateBackBtn();
  });
  function navIsEditing(el) {
    if (!el) return false;
    var tag = String(el.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable === true;
  }
  /* 단축키: Esc = 모달 닫기 / 이전 화면 · Ctrl+B = 이전 화면 (입력창 밖에서만)
   * Alt+← 는 브라우저 기본 뒤로가기(popstate)에 그대로 맡깁니다. Backspace 는 삭제 키이므로 쓰지 않습니다. */
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (S.sheet) { e.preventDefault(); closeSheet(); return; }
      if (navCanBack()) { e.preventDefault(); navBack(); return; }
      return;
    }
    if (e.key && e.key.toLowerCase() === 'b' && e.ctrlKey && !e.metaKey && !e.altKey) {
      if (navIsEditing(e.target)) return;
      if (!navCanBack()) return;
      e.preventDefault();
      navBack();
      return;
    }
  });

  /* ═════════════════════════ 렌더: 공통 ═════════════════════════ */
  function render() {
    var app = document.getElementById('app');
    if (!app) return;
    if (!S.ready) { app.innerHTML = '<div class="splash">불러오는 중…</div>'; navDisable(); return; }
    if (S.mode === 'supa' && S.fatal) { app.innerHTML = renderFatal(); navDisable(); return; }
    if (S.mode === 'supa' && !S.profile) { app.innerHTML = renderLogin(); navDisable(); return; }
    if (S.mode === 'supa' && (!S.profile || !ROLE_META[S.profile.role])) { app.innerHTML = renderNoAccess(); navDisable(); return; }
    app.innerHTML = renderShell();
    renderSheet();
    navSyncAfterRender();
  }
  function roleMeta() { return ROLE_META[S.profile.role]; }
  function tabsFor(role) {
    return TABS_BY_ROLE[role].map(function (t) {
      if (t === 'bill') return { id: 'bill', label: role === 'instructor_admin' ? '이번 달 정산' : '이번 달 청구', icon: 'bill' };
      if (t === 'our') return { id: 'our', label: role === 'instructor_admin' ? '우리 제자' : '우리 회원', icon: 'our' };
      return { id: t, label: TAB_META[t].label, icon: TAB_META[t].icon };
    });
  }
  function renderShell() {
    var role = S.profile.role;
    var tabs = tabsFor(role);
    var ids = tabs.map(function (t) { return t.id; });
    if (ids.indexOf(S.tab) < 0) S.tab = ids[0];
    var body;
    if (S.detailPartnerId) {
      body = renderPartnerDetail(S.detailPartnerId, true);
    } else if (S.tab === 'summary') { body = renderSummary(); }
    else if (S.tab === 'partners') { body = renderPartners(); }
    else if (S.tab === 'members') { body = renderMembersTab(); }
    else if (S.tab === 'room') { body = renderRoom(); }
    else if (S.tab === 'prooms') { body = renderProoms(); }
    else if (S.tab === 'requests') { body = renderRequests(); }
    else if (S.tab === 'settings') { body = renderSettings(); }
    else if (S.tab === 'our') {
      var own = findById(S.partners, S.profile.partner_id) || S.partners[0];
      body = own
        ? renderPartnerDetail(own.id, false)
        : '<h1 class="pt">' + (role === 'instructor_admin' ? '우리 제자' : '우리 회원') + '</h1><div class="empty">연결된 협력사 정보가 없습니다. 메인 관리자에게 문의하세요.</div>';
    }
    else if (S.tab === 'bill') { body = renderBill(); }
    else { body = ''; }
    return renderDemoBar() + renderHeader() + '<main class="wrap" id="main">' + (S.dbNotReady ? dbNoticeHtml() : '') + body + '<p class="foot">JDrum 연습실 · 관리자·협력사 전용</p></main>' + renderNav(tabs);
  }
  function renderDemoBar() {
    // 데모 모드이고 실제 로그인 모드로 돌아갈 Supabase 연결이 있을 때만 상단 배너를 띄웁니다.
    if (S.mode !== 'demo' || !S.demoForced) return '';
    return '<div class="demo-bar" id="demoBar" role="region" aria-label="체험(데모) 모드 안내"><div class="demo-bar-in">' +
      '<span class="demo-bar-t">🧪 <b>체험(데모) 모드</b> · 실제 DB에는 저장되지 않아요</span>' +
      '<button class="demo-exit" type="button" data-act="exit-demo-top">실제 로그인 모드로 돌아가기</button>' +
      '</div></div>';
  }
  function renderHeader() {
    var r = roleMeta();
    var demo = S.mode === 'demo';
    var right;
    if (demo) {
      right = '<button class="role-btn ' + r.cls + '" data-act="open-role" aria-label="역할 전환"><span class="dot"></span>' + r.label +
        '<svg class="chev-d" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>';
    } else {
      right = '<span class="role-badge ' + r.cls + '"><span class="dot"></span>' + r.label + '</span><button class="linkbtn" data-act="logout">로그아웃</button>';
    }
    var sub = demo
      ? '체험(데모) 모드 · 바꾼 내용은 이 브라우저에만 저장됩니다'
      : esc(S.authEmail) + ' · ' + r.full;
    return '<header class="hd"><div class="hd-in">' + navBackBtnHtml() + '<div class="brand"><span class="logo">JD</span><span class="bt">JDrum 관리자</span>' +
      (demo ? '<span class="demo-pill">(데모)</span>' : '') +
      '</div><div class="hd-r">' + right + '</div></div><div class="hd-sub">' + sub + '</div></header>';
  }
  function renderNav(tabs) {
    return '<nav class="nav" aria-label="탭 이동"><div class="nav-in">' + tabs.map(function (t) {
      var sel = (S.tab === t.id) ? 'true' : 'false';
      return '<button class="tab" data-act="tab" data-tab="' + t.id + '" aria-selected="' + sel + '"><span class="ticon">' + ICONS[t.icon] + '</span><span>' + t.label + '</span></button>';
    }).join('') + '</div></nav>';
  }
  function payChip(status) { return '<span class="pay ' + (PAY_CLS[status] || 'pay-unpaid') + '">' + (PAY_LABEL[status] || '미입금') + '</span>'; }
  function brow(k, v, cls) { return '<div class="brow' + (cls ? ' ' + cls : '') + '"><span class="k">' + k + '</span><span class="v">' + v + '</span></div>'; }

  /* ═════════════════════════ 렌더: 로그인·안내 ═════════════════════════ */
  function renderLogin() {
    var hasGlobal = !!globalSupaCfg();
    var hasLocal = false;
    try { hasLocal = !!localStorage.getItem(LS.SUPA); } catch (e) {}
    var demoLabel = (hasGlobal && !hasLocal) ? '체험(데모) 모드로 둘러보기 (로그인 없이)' : '연결 해제하고 체험(데모) 모드로 보기';
    return '<div class="center-wrap"><div class="center-card">' +
      '<span class="logo big">JD</span>' +
      '<h1>JDrum 관리자</h1>' +
      '<p class="ps">이메일과 비밀번호로 로그인하세요.</p>' +
      (S.dbNotReady ? dbNoticeHtml() : '') +
      '<form data-form="login" novalidate>' +
      '<label class="fld"><span>이메일</span><input id="f-email" type="email" inputmode="email" autocomplete="username" placeholder="name@example.com"></label>' +
      '<label class="fld"><span>비밀번호</span><input id="f-pass" type="password" autocomplete="current-password"></label>' +
      '<p class="err" id="loginErr">' + esc(S.loginError || '') + '</p>' +
      '<button class="btn wide" type="submit">로그인</button>' +
      '</form>' +
      '<p class="fld-note" style="margin-top:12px;text-align:center">연결된 Supabase: ' + esc((S.supaCfg && S.supaCfg.url) || '') + '</p>' +
      '<button class="linkbtn" data-act="disconnect-supa">' + demoLabel + '</button>' +
      '</div></div>';
  }
  function renderNoAccess() {
    return '<div class="center-wrap"><div class="center-card">' +
      '<span class="logo big">JD</span><h1>관리자 권한이 없습니다</h1>' +
      '<p class="ps">' + esc(S.authEmail) + ' 계정에 관리자 권한(profiles)이 없거나 비활성 상태입니다. 메인 관리자에게 권한 부여를 요청하세요.</p>' +
      '<button class="btn wide" data-act="logout">로그아웃</button>' +
      '</div></div>';
  }
  function renderFatal() {
    return '<div class="center-wrap"><div class="center-card">' +
      '<span class="logo big">JD</span><h1>Supabase에 연결하지 못했습니다</h1>' +
      '<p class="ps">' + esc(S.fatal) + '</p>' +
      '<div class="btnrow"><button class="btn primary" data-act="retry-boot">다시 시도</button><button class="btn ghost" data-act="disconnect-supa">체험(데모) 모드로</button></div>' +
      '</div></div>';
  }

  /* ═════════════════════════ 렌더: 요약 (owner) ═════════════════════════ */
  function renderSummary() {
    var sm = summarize();
    var ml = fmtMonth(S.month);
    var pct = sm.total ? Math.round(sm.paid / sm.total * 100) : 0;
    var h = '<h1 class="pt">요약</h1><p class="ps">' + ml + ' 예상 매출과 입금 현황</p>';
    h += '<section class="card hero" id="summaryHero">' +
      '<div class="hero-lbl">' + ml + ' 예상 매출</div>' +
      '<div class="hero-num" id="summaryTotal">' + num(sm.total) + '<span>원</span></div>' +
      '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
      '<div class="hero-row"><div><span class="q">입금 완료</span><b id="summaryPaid">' + won(sm.paid) + '</b></div>' +
      '<div class="r"><span class="q">미입금 (' + (sm.pendingCount + sm.unpaidCount) + '건)</span><b id="summaryUnpaid">' + won(sm.total - sm.paid) + '</b></div></div>' +
      '</section>';
    h += '<section class="card" id="summaryBreakdown"><h2 class="ct">항목별 예상 매출</h2>';
    h += bline('d-club', '동호회', sm.club.places + '곳 · ' + sm.club.mem + '명', sm.club.amount);
    h += bline('d-academy', '학원', sm.academy.places + '곳 · ' + sm.academy.mem + '명', sm.academy.amount);
    h += bline('d-instructor', '제휴 강사 연습실 임대료', '제자 ' + sm.instructor.mem + '명 · 강사료 정산 ' + won(sm.instructor.pay), sm.instructor.amount);
    h += bline('d-personal', '개인 악보회원', sm.personal.count + '명', sm.personal.amount);
    h += bline('d-room', '4층 연습실 월회원', '완납 ' + sm.room.paidCount + '/' + sm.room.count + '명 · 악보권한 활성 ' + sm.room.active + '명', sm.room.expected);
    h += '<div class="bl zero"><span class="bdot d-lesson"></span><span class="bl-n">레슨회원 <i>' + sm.lesson.count + '명</i></span><b>무료</b></div>';
    h += '<div class="totline"><span>합계</span><b>' + won(sm.total) + '</b></div></section>';
    h += '<section class="card" id="summaryStatus"><h2 class="ct">입금 현황</h2>' +
      '<div class="stats">' +
      '<div class="stat ok"><span class="q">입금 완료</span><b>' + sm.paidCount + '건</b><span class="s-amt">' + won(sm.paid) + '</span></div>' +
      '<div class="stat warn"><span class="q">확인 요청</span><b>' + sm.pendingCount + '건</b><span class="s-amt">' + won(sm.pending) + '</span></div>' +
      '<div class="stat red"><span class="q">미입금 대기</span><b>' + sm.unpaidCount + '건</b><span class="s-amt">' + won(sm.unpaid) + '</span></div>' +
      '</div></section>';
    h += '<section class="sec"><div class="sec-h"><h2>미입금 목록</h2><span class="cnt">' + sm.unpaidList.length + '건</span></div>';
    if (!sm.unpaidList.length) h += '<div class="empty">미입금 내역이 없습니다.</div>';
    sm.unpaidList.forEach(function (b) {
      if (b.target_type === 'room') {
        h += '<div class="ubill" data-room-bill="' + b.target_id + '"><div class="u-main"><div class="u-name"><span class="tag t-room">4층 연습실</span>' + esc(b.name) + '</div>' +
          '<div class="u-sub">월 연습실 회비 · 미납이면 악보 권한 중지</div></div>' +
          '<div class="u-right"><b>' + won(b.amount) + '</b>' +
          (S.profile.role === 'owner' ? '<button class="btn sm" data-act="room-pay" data-id="' + b.target_id + '" data-month="' + S.month + '" data-to="paid">완납 처리</button>' : '') +
          '</div></div>';
        return;
      }
      var sub = b.target_type === 'partner'
        ? (b.type === 'instructor' ? '연습실 임대료 · 제자 ' + num0(b.detail && b.detail.count) + '명' : TYPE_LABEL[b.type] + ' · 청구 ' + num0(b.detail && b.detail.count) + '명')
        : '개인 악보회원';
      h += '<div class="ubill" data-bill="' + b.key + '"><div class="u-main"><div class="u-name"><span class="tag t-' + b.type + '">' + TYPE_LABEL[b.type] + '</span>' + esc(b.name) + '</div>' +
        '<div class="u-sub">' + sub + (b.status === 'pending_confirm' ? ' · 입금 확인 요청됨' : '') + '</div></div>' +
        '<div class="u-right"><b>' + won(b.amount) + '</b>' +
        '<button class="btn sm" data-act="pay" data-key="' + b.key + '" data-op="confirm">입금 확정</button></div></div>';
    });
    h += '</section>';
    return h;
  }
  function bline(dot, name, sub, amount) {
    return '<div class="bl"><span class="bdot ' + dot + '"></span><span class="bl-n">' + name + ' <i>' + sub + '</i></span><b>' + won(amount) + '</b></div>';
  }

  /* ═════════════════════════ 렌더: 협력사 목록 ═════════════════════════ */
  function renderPartners() {
    var role = S.profile.role, isOwner = role === 'owner', isSub = role === 'sub_admin';
    var filters = [['all', '전체'], ['club', '동호회'], ['academy', '학원'], ['instructor', '제휴 강사']];
    if (isOwner) filters.push(['unpaid', '미입금']);
    var partners = scopedPartners();
    var filtered = partners.filter(function (p) {
      if (S.filter === 'all') return true;
      if (S.filter === 'unpaid') { var b = billOf('partner', p.id); return !!(b && b.status !== 'paid'); }
      return p.type === S.filter;
    });
    var h = '<h1 class="pt">협력사</h1><p class="ps">동호회 · 학원 · 제휴 강사</p>';
    if (isOwner) h += '<button class="btn plus" data-act="add-partner">+ 협력사 추가</button>';
    h += '<div class="chips">' + filters.map(function (f) {
      return '<button class="chip" data-act="filter" data-f="' + f[0] + '" aria-pressed="' + (S.filter === f[0] ? 'true' : 'false') + '">' + f[1] + '</button>';
    }).join('') + '</div>';
    if (!filtered.length) h += '<div class="empty">' + (partners.length ? '해당하는 협력사가 없습니다.' : '등록된 협력사가 없습니다.') + '</div>';
    filtered.forEach(function (p) {
      var bill = billOf('partner', p.id);
      var cnt = S.pms.filter(function (m) { return m.partner_id === p.id && m.status === 'active'; }).length;
      var isInst = p.type === 'instructor';
      h += '<div class="pcard" role="button" tabindex="0" data-act="open-partner" data-id="' + p.id + '">' +
        '<div class="pc-top"><span class="tag t-' + p.type + '">' + TYPE_LABEL[p.type] + '</span><span class="pc-name">' + esc(p.name) + '</span></div>' +
        '<div class="pc-sub">' + headPrefix(p.type) + ' ' + esc(p.manager_name || '-') + ' · ' + (isInst ? '제자 ' : '청구 인원 ') + cnt + '명</div>' +
        '<div class="pc-bot">' +
        (isSub
          ? '<span class="pc-amt">회원 관리</span>'
          : '<span class="pc-amt">' + (isInst ? '연습실 임대료 ' : '') + '<b>' + won(bill ? bill.amount : 0) + '</b></span>' + (bill ? payChip(bill.status) : '')) +
        '<span class="chev">›</span></div>' +
        ((isInst && !isSub && bill) ? '<div class="pc-note">강사료 정산 ' + won(num0(bill.detail && bill.detail.instructor_pay)) + ' · JDrum 악보 이용료 임대료에 무료 포함</div>' : '') +
        '</div>';
    });
    return h;
  }

  /* ═════════════════════════ 렌더: 협력사 상세 ═════════════════════════ */
  function billCardHtml(bill, p, role) {
    var isInst = p.type === 'instructor';
    var isOwner = role === 'owner';
    var partnerRole = role === 'partner_admin' || role === 'instructor_admin';
    var d = bill.detail || {};
    var h = '<section class="card" id="billCard">';
    if (isInst) {
      h += '<h2 class="ct">이번 달 정산 <span class="cnt">' + fmtMonth(S.month) + '</span></h2>';
      h += brow('제자', num0(d.count) + '명 · 월 회원비 합계 ' + won(d.sum_fee));
      h += brow('연습실 임대료 (청구액)', won(bill.amount), 'big');
      h += brow('강사료 정산', won(d.instructor_pay));
      if (d.fee_groups && d.fee_groups.length) {
        h += brow('회원비 구성', d.fee_groups.map(function (g) { return won(g.fee) + ' × ' + g.n + '명'; }).join(' · '));
      }
      h += '<div class="freebadge">JDrum 악보 이용료는 임대료에 무료 포함</div>';
      if (typeof d.inst_base === 'number') {
        h += '<p class="hint" style="margin:10px 0 0">연습실 임대료 = 제자 월 회원비 − 강사료 고정액(' + won(d.inst_base) + '), 임대료 상한 ' + won(d.inst_rent_cap) + '<br>강사료 = 회원비 − 연습실 임대료</p>';
      }
    } else {
      h += '<h2 class="ct">이번 달 청구액 <span class="cnt">' + fmtMonth(S.month) + '</span></h2>';
      h += brow('청구 인원', num0(d.count) + '명 (기준 ' + num0(d.incl) + '명 포함)');
      h += brow('기본 요금', won(d.base));
      h += brow('초과 요금', num0(d.over) + '명 × ' + won(d.extra));
      h += brow('이번 달 청구액', won(bill.amount), 'big');
    }
    h += '<div class="payrow">';
    if (isOwner) {
      h += payChip(bill.status);
      if (bill.status === 'pending_confirm') h += '<span class="hint" style="margin:0">입금 확인 요청이 들어왔습니다</span>';
      h += '<span class="grow"></span>';
      if (bill.status === 'paid') h += '<button class="btn ghost sm" data-act="pay" data-key="' + bill.key + '" data-op="unconfirm">입금 확정 취소</button>';
      else h += '<button class="btn sm" data-act="pay" data-key="' + bill.key + '" data-op="confirm">입금 확정</button>';
    } else if (partnerRole) {
      h += payChip(bill.status) + '<span class="grow"></span>';
      if (bill.status === 'unpaid') h += '<button class="btn sm" data-act="pay" data-key="' + bill.key + '" data-op="request">입금 확인 요청</button>';
      else if (bill.status === 'pending_confirm') h += '<span class="hint" style="margin:0">메인 관리자 확인을 기다리는 중입니다</span>';
      else if (bill.confirmed_at) h += '<span class="hint" style="margin:0">' + esc(fmtDT(bill.confirmed_at)) + ' 확정</span>';
    }
    h += '</div></section>';
    return h;
  }

  function renderPartnerDetail(partnerId, showBack) {
    var p = findById(S.partners, partnerId);
    var role = S.profile.role;
    var isOwner = role === 'owner', isSub = role === 'sub_admin', partnerRole = isPartnerRole();
    if (!p) return (showBack ? '<button class="back" data-act="close-detail">‹ 돌아가기</button>' : '') + '<div class="empty">협력사를 찾을 수 없습니다.</div>';
    var bill = billOf('partner', p.id);
    var pms = S.pms.filter(function (m) { return m.partner_id === p.id; }).sort(function (a, b) {
      var sa = a.status === 'paused' ? 1 : 0, sb = b.status === 'paused' ? 1 : 0;
      if (sa !== sb) return sa - sb;
      return String(a.created_at || '').localeCompare(String(b.created_at || ''));
    });
    var isInst = p.type === 'instructor';
    var memberWord = isInst ? '제자' : '회원';
    var showMoney = isOwner || partnerRole;
    var h = '';
    if (showBack) h += '<button class="back" data-act="close-detail">‹ 협력사</button>';
    h += '<div class="det-head"><h1 class="det-title">' + esc(p.name) + '</h1><span class="tag t-' + p.type + '">' + TYPE_LABEL[p.type] + '</span></div>';
    h += '<p class="det-sub">' + headPrefix(p.type) + ' ' + esc(p.manager_name || '-') + (p.phone ? ' · ' + esc(p.phone) : '') + '</p>';
    if (showMoney && bill) h += billCardHtml(bill, p, role);
    else if (isSub) h += '<div class="hintbox">요금·입금 정보는 메인 관리자만 볼 수 있습니다. 서브 관리자는 회원 관리와 요청 정리만 할 수 있습니다.</div>';
    h += '<section class="card"><h2 class="ct">기본 정보</h2>' +
      '<div class="kv"><span class="k">' + headPrefix(p.type) + '</span><span class="v">' + esc(p.manager_name || '-') + '</span></div>' +
      '<div class="kv"><span class="k">연락처</span><span class="v">' + esc(p.phone || '-') + '</span></div>' +
      '<div class="kv"><span class="k">메모</span><span class="v">' + (p.memo ? esc(p.memo) : '-') + '</span></div>';
    if (isOwner) h += '<div class="btnrow"><button class="btn ghost" data-act="edit-partner" data-id="' + p.id + '">정보 수정</button></div>';
    else if (isSub) h += '<div class="btnrow"><button class="btn ghost" data-act="edit-memo" data-id="' + p.id + '">연락 메모 수정</button></div>';
    h += '</section>';
    h += '<section class="card" id="pmCard"><h2 class="ct">' + memberWord + ' <span class="cnt">' + pms.length + '명</span></h2>';
    h += '<button class="btn plus" data-act="add-pmember" data-partner="' + p.id + '">+ ' + memberWord + ' 추가</button>';
    if (!pms.length) h += '<div class="empty sm">아직 등록된 ' + memberWord + '이 없습니다.</div>';
    else {
      h += '<div class="mlist">';
      pms.forEach(function (m) {
        var feeLine = '';
        if (isInst && showMoney && isFeeNum(m.fee)) feeLine = '월 ' + won(m.fee) + splitSuffix(m.fee);
        h += '<div class="mrow" data-act="edit-pmember" data-id="' + m.id + '" data-pm="' + m.id + '">' +
          '<div class="mm"><div class="mm-name">' + esc(m.name) + ' <span class="badge ' + (m.status === 'paused' ? 'b-pause' : 'b-active') + '">' + (m.status === 'paused' ? '휴회' : '활동') + '</span></div>' +
          '<div class="mm-sub">' + (m.phone_last4 ? '끝번호 ' + esc(m.phone_last4) : '') + (m.note ? (m.phone_last4 ? ' · ' : '') + esc(m.note) : '') + '</div>' +
          (feeLine ? '<div class="mm-fee">' + esc(feeLine) + '</div>' : '') + '</div>' +
          '<button class="btn pill" data-act="toggle-pmember" data-id="' + m.id + '">' + (m.status === 'paused' ? '복귀' : '휴회') + '</button>' +
          '</div>';
      });
      h += '</div>';
    }
    h += '</section>';
    if (isOwner) h += '<div class="danger-zone"><button class="btn danger" data-act="ask-delete-partner" data-id="' + p.id + '">협력사 삭제</button></div>';
    return h;
  }
  function isFeeNum(f) { var x = Number(f); return isFinite(x) && x > 0; }

  /* ═════════════════════════ 렌더: 우리 회원 / 이번 달 청구 (협력사·제휴 강사) ═════════════════════════ */
  function renderBill() {
    var role = S.profile.role;
    var isInst = role === 'instructor_admin';
    var title = isInst ? '이번 달 정산' : '이번 달 청구';
    var own = findById(S.partners, S.profile.partner_id) || S.partners[0];
    if (!own) return '<h1 class="pt">' + title + '</h1><div class="empty">연결된 협력사 정보가 없습니다.</div>';
    var bill = billOf('partner', own.id);
    var h = '<h1 class="pt">' + title + '</h1><p class="ps">' + fmtMonth(S.month) + ' · ' + esc(own.name) + '</p>';
    if (!bill) {
      h += '<div class="empty">이번 달 ' + (isInst ? '정산' : '청구') + ' 내역이 아직 없습니다. 메인 관리자가 월별 청구를 만든 뒤 표시됩니다.</div>';
      return h;
    }
    h += billCardHtml(bill, own, role);
    if (isInst) {
      var pms = S.pms.filter(function (m) { return m.partner_id === own.id && m.status === 'active'; }).sort(function (a, b) {
        return String(a.created_at || '').localeCompare(String(b.created_at || ''));
      });
      var c = (bill.detail && typeof bill.detail.inst_base === 'number') ? { base: bill.detail.inst_base, cap: bill.detail.inst_rent_cap } : instConsts();
      h += '<section class="card" id="instMembersCard"><h2 class="ct">제자별 정산 참고 <span class="cnt">' + pms.length + '명</span></h2>';
      if (!pms.length) h += '<div class="empty sm">활동 중인 제자가 없습니다.</div>';
      else {
        h += '<div class="mlist">';
        pms.forEach(function (m) {
          var fee = num0(m.fee);
          var split = c ? instSplit(fee, { instructor_base: c.base, instructor_rent_cap: c.cap }) : null;
          h += '<div class="mrow" style="cursor:default"><div class="mm"><div class="mm-name">' + esc(m.name) + '</div>' +
            '<div class="mm-sub">월 회원비 ' + won(fee) + (split ? ' · 임대 ' + won(split.rent) + ' / 강사 ' + won(split.pay) : '') + '</div></div></div>';
        });
        h += '</div>';
      }
      h += '</section>';
    }
    return h;
  }

  /* ═════════════════════════ 렌더: 개인·레슨 (owner·sub_admin) ═════════════════════════ */
  function memberPayControls(bill, role) {
    if (!bill) return '';
    var h = payChip(bill.status);
    if (role === 'owner') {
      if (bill.status === 'paid') h += '<button class="btn pill" data-act="pay" data-key="' + bill.key + '" data-op="unconfirm">되돌리기</button>';
      else h += '<button class="btn sm" data-act="pay" data-key="' + bill.key + '" data-op="confirm">입금 확정</button>';
    } else if (role === 'sub_admin') {
      if (bill.status === 'unpaid') h += '<button class="btn pill" data-act="pay" data-key="' + bill.key + '" data-op="request">입금 확인 요청</button>';
    }
    return h;
  }
  function renderMembersTab() {
    var role = S.profile.role, isOwner = role === 'owner';
    var personal = S.members.filter(function (m) { return m.kind === 'personal'; });
    var lessons = S.members.filter(function (m) { return m.kind === 'lesson'; });
    function sortActive(arr) {
      return arr.slice().sort(function (a, b) {
        var sa = a.status === 'paused' ? 1 : 0, sb = b.status === 'paused' ? 1 : 0;
        if (sa !== sb) return sa - sb;
        return String(a.name || '').localeCompare(String(b.name || ''), 'ko');
      });
    }
    personal = sortActive(personal); lessons = sortActive(lessons);
    var h = '<h1 class="pt">개인·레슨</h1><p class="ps">개인 악보회원(유료) · 레슨회원(무료)</p>';
    h += '<button class="btn plus" data-act="add-member">+ 회원 추가</button>';
    h += '<section class="card" id="personalCard"><h2 class="ct">개인 악보회원 <span class="cnt">' + personal.length + '명' +
      (isOwner && S.cfg ? ' · 월 ' + won(S.cfg.personal_monthly) + ' 기준' : '') + '</span></h2>';
    if (!personal.length) h += '<div class="empty sm">등록된 개인 악보회원이 없습니다.</div>';
    else {
      h += '<div class="mlist">';
      personal.forEach(function (m) {
        var bill = billOf('member', m.id);
        var st = memberState(m);
        h += '<div class="mrow" data-act="edit-member" data-id="' + m.id + '" data-mem="' + m.id + '">' +
          '<div class="mm"><div class="mm-name">' + esc(m.name) + ' ' + stateBadge(st) + '</div>' +
          '<div class="mm-sub">' + esc(m.phone || '연락처 없음') + (m.expires_at ? ' · 만료 ' + esc(String(m.expires_at).slice(0, 10)) : '') + (m.note ? ' · ' + esc(m.note) : '') + '</div>' +
          (isOwner && S.cfg ? '<div class="mm-fee">월 ' + won(S.cfg.personal_monthly) + '</div>' : '') + '</div>' +
          '<div class="m-act">' + (m.status === 'paused' ? '' : memberPayControls(bill, role)) + '</div></div>';
      });
      h += '</div>';
    }
    h += '</section>';
    h += '<section class="card" id="lessonCard"><h2 class="ct">레슨회원 <span class="cnt">' + lessons.length + '명 · 무료</span></h2>';
    if (!lessons.length) h += '<div class="empty sm">등록된 레슨회원이 없습니다.</div>';
    else {
      h += '<div class="mlist">';
      lessons.forEach(function (m) {
        var st = memberState(m);
        h += '<div class="mrow" data-act="edit-member" data-id="' + m.id + '" data-mem="' + m.id + '">' +
          '<div class="mm"><div class="mm-name">' + esc(m.name) + ' ' + stateBadge(st) + (m.is_room_member ? ' <span class="tag t-room">4층 연습실</span>' : '') + '</div>' +
          '<div class="mm-sub">' + esc(m.phone || '연락처 없음') + (m.note ? ' · ' + esc(m.note) : '') + '</div></div>' +
          '<div class="m-act"><span class="tag t-free">무료</span></div></div>';
      });
      h += '</div>';
    }
    h += '</section>';
    if (isOwner) h += '<p class="hint">개인 악보회원 요금은 <b>설정</b> 탭에서 바꿀 수 있습니다. 레슨회원은 무료입니다.</p>';
    return h;
  }

  /* ═════════════════════════ 렌더: 요청 큐 ═════════════════════════ */
  function reqSort(a, b) {
    var rank = { waiting: 0, in_progress: 1, done: 2 };
    var ra = rank[a.status] === undefined ? 0 : rank[a.status], rb = rank[b.status] === undefined ? 0 : rank[b.status];
    if (ra !== rb) return ra - rb;
    var pa = a.priority === 'high' ? 0 : 1, pb = b.priority === 'high' ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return String(a.created_at || '').localeCompare(String(b.created_at || ''));
  }
  function renderRequests() {
    var role = S.profile.role, canEdit = role === 'owner' || role === 'sub_admin';
    var list = S.requests.slice().sort(reqSort);
    var counts = { waiting: 0, in_progress: 0, done: 0 };
    list.forEach(function (r) { if (counts[r.status] !== undefined) counts[r.status]++; });
    var h = '<h1 class="pt">요청 큐</h1><p class="ps">채보 요청 곡 목록</p>';
    h += '<div class="hintbox"><b>자동 채보 규칙</b> — 곡 제목에 <b>(예시)</b>·<b>(테스트)</b>가 들어간 요청은 자동 채보에서 제외됩니다. 대기 중 <b>높음</b> 우선, 오래된 순으로 매일 <b>14:00 · 19:00</b> 처리됩니다.</div>';
    h += '<button class="btn plus" data-act="add-request">+ 곡 요청 등록</button>';
    h += '<div class="r-counts"><span class="tag t-waiting">대기 ' + counts.waiting + '</span><span class="tag t-in_progress">채보중 ' + counts.in_progress + '</span><span class="tag t-done">완료 ' + counts.done + '</span></div>';
    if (!list.length) h += '<div class="empty">등록된 요청이 없습니다.</div>';
    list.forEach(function (r) {
      var excl = isExcludedReq(r);
      var st = r.status || 'waiting';
      h += '<div class="rcard" data-req="' + r.id + '">' +
        '<div class="r-top"><span class="tag t-' + (r.priority === 'high' ? 'high' : 'normal') + '">' + (PRIORITY_LABEL[r.priority] || '보통') + '</span>' +
        '<span class="tag t-' + st + '">' + (REQ_STATUS[st] || '대기') + '</span>' +
        (excl ? '<span class="tag t-excl">자동 채보 제외</span>' : '') + '</div>' +
        '<div class="r-title">' + esc(r.title) + '</div>' +
        (r.artist ? '<div class="r-artist">' + esc(r.artist) + '</div>' : '') +
        '<div class="r-meta">' + esc(r.requester_type || '개인') + (r.requester_name ? ' · ' + esc(r.requester_name) : '') + ' · ' + esc(fmtDT(r.created_at)) +
        (r.youtube_url ? ' · <a class="link" href="' + esc(r.youtube_url) + '" target="_blank" rel="noopener">영상 보기 ↗</a>' : '') + '</div>' +
        (r.note ? '<div class="r-note">' + esc(r.note) + '</div>' : '') +
        (canEdit ? '<div class="r-actions"><div class="seg mini" role="group" aria-label="상태 변경">' +
          REQ_STATUS_ORDER.map(function (s) {
            return '<button data-act="req-status" data-id="' + r.id + '" data-status="' + s + '" aria-pressed="' + (st === s ? 'true' : 'false') + '">' + REQ_STATUS[s] + '</button>';
          }).join('') +
          '</div><button class="btn pill" data-act="req-priority" data-id="' + r.id + '">' + (r.priority === 'high' ? '보통으로' : '높음으로') + '</button></div>' : '') +
        '</div>';
    });
    return h;
  }

  /* ═════════════════════════ 렌더: 설정 (owner) ═════════════════════════ */
  function numField(label, id, value, unit) {
    return '<label class="fld"><span>' + label + ' <i class="unit">(' + unit + ')</i></span><input id="' + id + '" inputmode="numeric" autocomplete="off" value="' + esc(String(value)) + '"></label>';
  }
  function exTablesHtml(cfg) {
    var h = '<h3>실시간 계산 예시</h3>';
    h += '<div class="exrow th"><span>제휴 강사 · 제자 1인 월 회원비</span><span>연습실 임대료</span><span>강사료</span></div>';
    QUICK_FEES.forEach(function (q) {
      var sp = instSplit(q.v, cfg);
      h += '<div class="exrow" data-ex-fee="' + q.v + '"><span>' + won(q.v) + ' (' + q.l + ')</span><span>' + won(sp.rent) + '</span><span>' + won(sp.pay) + '</span></div>';
    });
    h += '<p class="exnote">기본값(강사료 고정 10만 · 임대료 상한 10만) 기준 15만 → 강사 10만 / 임대 5만, 20만 → 강사 10만 / 임대 10만, 25만 → 강사 15만 / 임대 10만, 30만 → 강사 20만 / 임대 10만. JDrum 악보 이용료는 임대료에 무료 포함.</p>';
    h += '<div class="exrow th" style="margin-top:10px"><span>동호회 인원</span><span>초과 인원</span><span>월 요금</span></div>';
    [10, 15, 20, 30].forEach(function (n) {
      var over = Math.max(0, n - num0(cfg.club_limit));
      h += '<div class="exrow" data-ex-club="' + n + '"><span>' + n + '명</span><span>' + over + '명</span><span>' + won(num0(cfg.club_base) + over * num0(cfg.club_extra)) + '</span></div>';
    });
    h += '<div class="exrow th" style="margin-top:10px"><span>학원 인원</span><span>초과 인원</span><span>월 요금</span></div>';
    [25, 30, 35, 40].forEach(function (n) {
      var over = Math.max(0, n - num0(cfg.academy_limit));
      h += '<div class="exrow" data-ex-academy="' + n + '"><span>' + n + '명</span><span>' + over + '명</span><span>' + won(num0(cfg.academy_base) + over * num0(cfg.academy_extra)) + '</span></div>';
    });
    h += '<p class="exnote">개인 악보회원 월 회원비: ' + won(cfg.personal_monthly) + ' · 레슨회원: 무료</p>';
    return h;
  }
  function readRateForm() {
    function v(id) {
      var el = document.getElementById(id);
      var n = Number(String(el && el.value || '').replace(/[^0-9]/g, ''));
      return isFinite(n) && n >= 0 ? Math.round(n) : 0;
    }
    var bank = document.getElementById('r-bank');
    return {
      personal_monthly: v('r-personal'),
      club_base: v('r-club-base'), club_limit: v('r-club-limit'), club_extra: v('r-club-extra'),
      academy_base: v('r-acad-base'), academy_limit: v('r-acad-limit'), academy_extra: v('r-acad-extra'),
      instructor_base: v('r-inst-base'), instructor_rent_cap: v('r-inst-rent-cap'),
      bank_notice: bank ? String(bank.value || '').trim() : ''
    };
  }
  function updateRateExamples() {
    var w = document.getElementById('exWrap');
    if (w) w.innerHTML = exTablesHtml(readRateForm());
  }
  function supaCardHtml() {
    var connected = S.mode === 'supa';
    var cfg = S.supaCfg || globalSupaCfg() || {};
    var h = '<section class="card" id="supaCard"><h2 class="ct">Supabase 연결 <span class="ok-pill' + (connected ? '' : ' off') + '">' + (connected ? '연결됨 · 실제 로그인 모드' : '체험(데모) 모드') + '</span></h2>';
    h += '<p class="hint">Project URL과 <b>공개 키</b>(anon public key 또는 <b>sb_publishable_…</b>)를 넣으면 이메일·비밀번호 로그인과 DB RLS 권한 강제가 켜집니다. <b>service_role·sb_secret_ 키는 절대 넣지 마세요.</b></p>';
    h += '<form id="supaForm" data-form="supa" novalidate>';
    h += '<label class="fld"><span>Project URL</span><input id="f-supa-url" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://xxxxx.supabase.co" value="' + esc(cfg.url || '') + '"></label>';
    h += '<label class="fld"><span>공개 키 (anon · sb_publishable_…)</span><input id="f-supa-key" type="text" autocomplete="off" spellcheck="false" placeholder="eyJhbGciOi... 또는 sb_publishable_..." value="' + esc(cfg.anonKey || '') + '"></label>';
    h += '<p class="err" id="supaErr"></p>';
    h += '<div class="btnrow"><button class="btn primary" type="submit">연결 저장</button>' +
      (connected ? '<button class="btn ghost" type="button" data-act="disconnect-supa">연결 해제</button>' : '') + '</div>';
    h += '</form>';
    if (!connected && S.demoForced) h += '<div class="btnrow"><button class="btn ghost" type="button" data-act="exit-demo">실제 로그인 모드로 돌아가기</button></div>';
    h += '<p class="fld-note" style="margin-top:10px">저장하면 새로고침되며 로그인 화면으로 바뀝니다. 테이블·RLS는 저장소의 <b>supabase/schema.sql</b>을 Supabase SQL Editor에서 실행해 만듭니다.</p>';
    h += '</section>';
    return h;
  }
  function auditCardHtml() {
    var h = '<section class="card" id="auditCard"><h2 class="ct">감사 로그 <span class="cnt">최근 ' + S.audit.length + '건</span></h2>';
    if (!S.audit.length) h += '<div class="empty sm">기록이 없습니다.</div>';
    else {
      h += '<div class="loglist">';
      S.audit.slice(0, 30).forEach(function (a) {
        h += '<div class="logrow"><span class="log-time">' + esc(fmtDT(a.created_at)) + '</span><div class="log-body">' +
          '<div class="log-act">' + esc(auditText(a)) + '</div>' +
          '<div class="log-who">' + actorBadge(a) + ' ' + esc(a.actor_name || '시스템') + '</div></div></div>';
      });
      h += '</div>';
    }
    h += '</section>';
    return h;
  }
  function infoCardHtml() {
    var demo = S.mode === 'demo';
    var h = '<section class="card"><h2 class="ct">JDrum 본체 · 앱 정보</h2>';
    h += '<p class="hint">드럼 패드·리듬·필인 연습과 악보 아카이브는 JDrum 본체 웹앱에서 사용합니다.</p>';
    h += '<a class="btn wide" href="' + JDRUM_URL + '" target="_blank" rel="noopener" id="jdrumLink">JDrum 본체 웹앱 열기 ↗</a>';
    if (demo) h += '<div class="btnrow"><button class="btn ghost" data-act="ask-reset-demo">체험 데이터 초기화</button></div>';
    h += '<p class="fld-note" style="margin-top:12px">JDrum 관리자 · 협력사 웹앱 v1.1 · GitHub Pages 정적 배포 · <a class="link" href="supabase/schema.sql" target="_blank" rel="noopener">schema.sql 보기</a> · <a class="link" href="supabase/migration_practice_room.sql" target="_blank" rel="noopener">migration_practice_room.sql 보기</a></p>';
    h += '</section>';
    return h;
  }
  function renderSettings() {
    var cfg = normalizeCfg(S.cfg || {});
    var h = '<h1 class="pt">설정</h1><p class="ps">요금 기준 · Supabase 연결 · 감사 로그</p>';
    h += '<form id="rateForm" data-form="rates" novalidate>';
    h += '<section class="card"><h2 class="ct">요금 기준</h2>';
    h += numField('개인 악보회원 월 회원비', 'r-personal', cfg.personal_monthly, '원');
    h += '<div class="subct">동호회 (club)</div>';
    h += '<div class="fld-row">' + numField('월 기본 요금', 'r-club-base', cfg.club_base, '원') + numField('포함 인원', 'r-club-limit', cfg.club_limit, '명') + numField('초과 1인당', 'r-club-extra', cfg.club_extra, '원') + '</div>';
    h += '<div class="subct">학원 (academy)</div>';
    h += '<div class="fld-row">' + numField('월 기본 요금', 'r-acad-base', cfg.academy_base, '원') + numField('포함 인원', 'r-acad-limit', cfg.academy_limit, '명') + numField('초과 1인당', 'r-acad-extra', cfg.academy_extra, '원') + '</div>';
    h += '<div class="subct">제휴 강사 (instructor)</div>';
    h += '<div class="fld-row">' + numField('강사료 고정액', 'r-inst-base', cfg.instructor_base, '원') + numField('연습실 임대료 상한', 'r-inst-rent-cap', cfg.instructor_rent_cap, '원') + '</div>';
    h += '<p class="hint">연습실 임대료 = min(max(제자 월 회원비 − 강사료 고정액, 0), 임대료 상한) · 강사료 = 회원비 − 연습실 임대료 · JDrum 악보 이용료는 임대료에 무료 포함.</p>';
    h += '<label class="fld"><span>입금 계좌 안내 (메인 관리자만 확인)</span><textarea id="r-bank" placeholder="예: 입금 계좌는 별도 안내">' + esc(cfg.bank_notice || '') + '</textarea>' +
      '<span class="fld-note">공개 소스에 실제 계좌번호를 적지 말고, 필요할 때만 이 화면에서 입력하세요.</span></label>';
    h += '<button class="btn wide" type="submit">요금 기준 저장</button>';
    h += '<div class="exwrap" id="exWrap">' + exTablesHtml(cfg) + '</div>';
    h += '</section></form>';
    h += supaCardHtml();
    h += auditCardHtml();
    h += infoCardHtml();
    return h;
  }

  /* ═════════════════════════ 렌더: 4층 연습실 (owner · sub_admin) ═════════════════════════ */
  function renderRoom() {
    var role = S.profile.role;
    if (!S.roomMonth) S.roomMonth = S.month;
    if (!S.roomDate) S.roomDate = ymd(new Date());
    var month = S.roomMonth;
    var scope = S.roomScope || 'hq';
    if (scope !== 'hq' && scope !== 'all' && !findById(S.partners, scope)) scope = S.roomScope = 'hq';
    var h = '<h1 class="pt">4층 연습실</h1><p class="ps">월회원 예약 · 월별 회비 납부 → 악보 권한 자동 연동' + (role === 'owner' ? ' · 협력사별 연습실 방·예약 관리' : '') + '</p>';
    if (S.roomMissing) {
      h += '<div class="hintbox warn" id="roomMissingNote"><b>연습실 DB(migration_practice_room.sql · migration_partner_rooms.sql) 실행 필요</b><br>' +
        'Supabase SQL Editor에서 <b>supabase/migration_practice_room.sql</b>과 <b>supabase/migration_partner_rooms.sql</b>을 차례로 실행한 뒤 새로고침해 주세요. ' +
        ROOM_MISSING_LINK_PR + ' 보기 · ' + ROOM_MISSING_LINK_PARTNER + ' 보기</div>';
    }
    h += renderRoomScopeChips();
    if (scope === 'hq') {
      h += renderHqRoomBody(month, role === 'owner');
      h += renderPartnerRoomsMiniCard(role);
    } else if (scope === 'all') {
      h += renderPartnerRoomsOverview(role);
    } else {
      var p = findById(S.partners, scope);
      h += renderPartnerRoomsPanel(p, { canManage: role === 'owner', ownerView: true, readOnly: role !== 'owner' });
    }
    return h;
  }

  /* 본점 4층 연습실 — 월회원·회비·악보 권한·예약 (기존 화면 그대로, 협력사 예약은 partner_id 로 분리) */
  function renderHqRoomBody(month, isOwner) {
    var rm = roomSummary(month);
    var h = '';

    /* ── ① 월회원 · 월별 회비 납부 (원탭 완납/미납) ── */
    h += '<section class="card" id="roomMemberCard">';
    h += '<div class="roombar" id="roomMonthBar">' +
      '<button class="btn pill" data-act="room-month" data-delta="-1" aria-label="이전 달">◀</button>' +
      '<b class="roommonth" id="roomMonthLabel">' + fmtMonth(month) + '</b>' +
      '<button class="btn pill" data-act="room-month" data-delta="1" aria-label="다음 달">▶</button>' +
      (month !== S.month ? '<button class="btn pill" data-act="room-month" data-delta="0">이번 달</button>' : '') +
      '</div>';
    h += '<h2 class="ct">월회원 · 월 회비 <span class="cnt">' + rm.count + '명' + (isOwner ? ' · 예상 ' + won(rm.expected) : '') + '</span></h2>';
    h += '<div class="room-sum" id="roomPaySummary">' +
      '<div class="stat ok"><span class="q">완납</span><b>' + rm.paidCount + '명</b><span class="s-amt">' + (isOwner ? won(rm.paid) : '납부 완료') + '</span></div>' +
      '<div class="stat red"><span class="q">미납</span><b>' + rm.unpaidCount + '명</b><span class="s-amt">' + (isOwner ? won(rm.unpaid) : '납부 전') + '</span></div>' +
      '<div class="stat"><span class="q">악보 권한 활성</span><b>' + rm.active + '명</b><span class="s-amt">완납 시 자동 활성</span></div>' +
      '</div>';
    if (!rm.list.length) h += '<div class="empty sm">' + fmtMonth(month) + ' 기준 4층 연습실 월회원이 없습니다.</div>';
    else {
      h += '<div class="mlist" id="roomMemberList">';
      rm.list.forEach(function (x) {
        var m = x.member;
        var paid = x.status === 'paid';
        var active = x.scoreActive && paid;
        var period = (m.room_start_date || m.room_end_date)
          ? ' · 등록 ' + esc(String(m.room_start_date || '').slice(0, 10)) + ' ~ ' + esc(String(m.room_end_date || '').slice(0, 10)) : '';
        h += '<div class="mrow room-row" data-room-member="' + m.id + '" data-pay="' + x.status + '" data-score="' + (active ? 'active' : 'off') + '">' +
          '<div class="mm"' + (isOwner ? ' data-act="edit-roommember" data-id="' + m.id + '" role="button" tabindex="0"' : '') + '>' +
          '<div class="mm-name">' + esc(m.name) +
          '<span class="badge score-badge ' + (active ? 'b-active' : 'b-paused') + '" data-score-badge="' + (active ? 'active' : 'off') + '">악보 권한 ' + (active ? '활성' : '중지') + '</span>' +
          (!isOwner ? '<span class="badge ' + (paid ? 'b-active' : 'b-expired') + '">' + (paid ? '완납' : '미납') + '</span>' : '') +
          '</div>' +
          '<div class="mm-sub">' + esc(m.phone || '연락처 없음') + ' · 이번 주 ' + roomWeekCount(m.name, S.roomDate) + '/5회' + period + '</div>' +
          (isOwner ? '<div class="mm-fee">월 ' + won(x.fee) + ' · ' + (paid ? (x.payment && x.payment.paid_at ? esc(fmtDT(x.payment.paid_at)) + ' 완납' : '완납') : '미납') + '</div>' : '') +
          '</div>';
        if (isOwner) {
          h += '<div class="m-act"><button class="btn pill room-pay-toggle ' + (paid ? 'is-paid' : 'is-unpaid') + '" data-act="room-pay" data-id="' + m.id + '" data-month="' + month + '" data-to="' + (paid ? 'unpaid' : 'paid') + '" aria-pressed="' + (paid ? 'true' : 'false') + '">' + (paid ? '완납 ✓' : '미납 · 완납') + '</button></div>';
        }
        h += '</div>';
      });
      h += '</div>';
    }
    if (isOwner) h += '<button class="btn plus" data-act="add-roommember">+ 월회원 추가</button>';
    h += '<p class="hint">완납을 누르면 이번 달 <b>악보 권한</b>이 바로 활성, 미납이면 중지됩니다. 요약 탭 예상 매출·미입금에도 즉시 반영됩니다.</p>';
    h += '</section>';

    /* ── ② 예약 (날짜별 리스트 · 추가/수정/삭제) ── */
    var date = S.roomDate;
    var monthBookings = (S.roomBookings || []).filter(function (b) { return !b.partner_id && String(b.booking_date).slice(0, 7) === month; });
    var dBookings = (S.roomBookings || []).filter(function (b) {
      return !b.partner_id && String(b.booking_date).slice(0, 10) === date && (S.roomFilter === 'all' || b.room === S.roomFilter);
    }).sort(function (a, b) { return num0(a.start_min) - num0(b.start_min); });
    h += '<section class="card" id="roomBookingCard"><h2 class="ct">예약 <span class="cnt">' + fmtMonth(month) + ' ' + monthBookings.length + '건</span></h2>';
    h += '<div class="roombar" id="roomDateBar">' +
      '<button class="btn pill" data-act="room-date" data-delta="-1" aria-label="이전 날">◀</button>' +
      '<input type="date" class="datein" id="roomDate" value="' + esc(date) + '" aria-label="예약 날짜">' +
      '<span class="roomdow">' + dowLabel(date) + '요일</span>' +
      '<button class="btn pill" data-act="room-date" data-delta="1" aria-label="다음 날">▶</button>' +
      '<button class="btn pill" data-act="room-date" data-delta="0">오늘</button>' +
      '</div>';
    h += '<div class="chips" id="roomFilterChips">' + [['all', '전체 방']].concat(ROOM_ORDER.map(function (r) { return [r, ROOM_META[r].short]; })).map(function (f) {
      return '<button class="chip" data-act="room-filter" data-f="' + f[0] + '" aria-pressed="' + (S.roomFilter === f[0] ? 'true' : 'false') + '">' + f[1] + '</button>';
    }).join('') + '</div>';
    if (!dBookings.length) h += '<div class="empty sm" id="roomBookingEmpty">' + esc(date) + ' (' + dowLabel(date) + ') 예약이 없습니다.</div>';
    else {
      h += '<div class="blist" id="roomBookingList">';
      dBookings.forEach(function (b) {
        var mins = num0(b.end_min) - num0(b.start_min);
        var pcls = b.pay_status === 'paid' ? 'pay-paid' : (b.pay_status === 'unpaid' ? 'pay-unpaid' : 'pay-pending');
        var ptxt = b.pay_status === 'member' ? '월회원 차감' : (b.pay_status === 'paid' ? '결제완료 ' + won(b.amount) : '미결제 ' + won(b.amount));
        var stTag = b.status === 'cancelled' ? 't-excl' : (b.status === 'completed' ? 't-done' : 't-waiting');
        var meta = [b.phone, b.pay_method, b.memo].filter(Boolean).map(function (x) { return esc(x); }).join(' · ');
        h += '<div class="brow2" data-booking="' + esc(b.id) + '" data-room="' + esc(b.room) + '" data-status="' + esc(b.status || 'reserved') + '">' +
          '<div class="b-main"><div class="b-time">' + minLabel(b.start_min) + '~' + minLabel(b.end_min) + ' <i>' + durLabel(mins) + '</i> · ' + esc((ROOM_META[b.room] || { short: b.room }).short) + '</div>' +
          '<div class="b-name">' + esc(b.booker_name || '(이름 없음)') + ' <span class="pay ' + pcls + '">' + ptxt + '</span> <span class="tag ' + stTag + '">' + (ROOM_STATUS[b.status] || '예약') + '</span></div>' +
          (meta ? '<div class="b-meta">' + meta + '</div>' : '') + '</div>' +
          '<div class="b-act"><button class="btn pill" data-act="edit-booking" data-id="' + esc(b.id) + '">수정</button></div>' +
          '</div>';
      });
      h += '</div>';
    }
    h += '<button class="btn plus" data-act="add-booking">+ 예약 추가</button>';
    h += '<p class="hint">드럼 1·2·3번 방 · 패드 연습실 · 보컬·색소폰 연습실 — 월회원은 <b>월회원 차감</b>, 시간제는 1시간반 20,000원 · 2시간 30,000원.</p>';
    h += '</section>';
    return h;
  }

  /* ═════════════════════════ 렌더: 협력사별 연습실 방 · 연습생 예약 ═════════════════════════ */
  /* 협력사 필터 — 본점 4층 / 전체 / 각 협력사 */
  function renderRoomScopeChips() {
    var cur = S.roomScope || 'hq';
    var chips = [['hq', '본점 4층'], ['all', '전체']].concat((S.partners || []).map(function (p) { return [p.id, p.name]; }));
    return '<div class="chips" id="roomScopeChips" aria-label="연습실 범위 선택">' + chips.map(function (c) {
      return '<button class="chip room-scope-chip" data-act="room-scope" data-scope="' + esc(c[0]) + '" aria-pressed="' + (cur === c[0] ? 'true' : 'false') + '">' + esc(c[1]) + '</button>';
    }).join('') + '</div>';
  }
  function roomCountsFor(pid) {
    var rooms = partnerRooms(pid);
    var active = rooms.filter(roomIsActive).length;
    var today = partnerTodayBookings(pid, ymd(new Date())).length;
    return { rooms: rooms.length, active: active, today: today };
  }
  /* 본점 화면 아래: 협력사별 방 수 · 오늘 예약 한눈에 */
  function renderPartnerRoomsMiniCard(role) {
    var totR = 0, totT = 0;
    var rows = (S.partners || []).map(function (p) {
      var c = roomCountsFor(p.id); totR += c.rooms; totT += c.today;
      return { p: p, c: c };
    });
    var h = '<section class="card" id="partnerRoomsCard"><h2 class="ct">협력사 연습실 현황 <span class="cnt">방 ' + totR + '개 · 오늘 예약 ' + totT + '건</span></h2>';
    if (!rows.length) h += '<div class="empty sm">등록된 협력사가 없습니다.</div>';
    rows.forEach(function (x) {
      h += '<div class="room-sum-row" data-partner-rooms="' + esc(x.p.id) + '">' +
        '<div class="mm"><div class="mm-name">' + esc(x.p.name) + ' <span class="tag t-' + x.p.type + '">' + TYPE_LABEL[x.p.type] + '</span></div>' +
        '<div class="mm-sub">방 ' + x.c.rooms + '개 (운영 ' + x.c.active + '개) · 오늘 예약 ' + x.c.today + '건</div></div>' +
        '<div class="m-act"><button class="btn pill" data-act="room-scope" data-scope="' + esc(x.p.id) + '">' + (role === 'owner' ? '방·예약 관리' : '보기') + '</button></div>' +
        '</div>';
    });
    h += '<p class="hint">협력사 회장님·제휴 강사가 자기 화면의 <b>🥁 연습실·방 관리</b> 탭에서 방을 구축하고 연습생 예약을 관리합니다. 협력사 이름을 누르면 본사에서도 방·예약을 확인하고 관리할 수 있습니다.</p>';
    h += '</section>';
    return h;
  }
  function roomSummaryRowHtml(pid, name, sub, tagHtml, role, scopeKey) {
    var c = roomCountsFor(pid);
    var todayList = partnerTodayBookings(pid, ymd(new Date()));
    var h = '<div class="roomcard" data-room-scope-card="' + esc(scopeKey) + '">' +
      '<div class="rc-top"><b class="rc-name">' + esc(name) + '</b>' + (tagHtml || '') + '</div>' +
      '<div class="rc-sub">' + (sub ? esc(sub) + ' · ' : '') + '방 <b>' + c.rooms + '</b>개 (운영 ' + c.active + ') · 오늘 예약 <b>' + todayList.length + '</b>건</div>';
    if (todayList.length) {
      h += '<div class="rc-today">' + todayList.map(function (b) {
        var stTag = b.status === 'completed' ? 't-done' : (b.status === 'cancelled' ? 't-excl' : 't-waiting');
        return '<div class="rc-today-row"><span class="rc-time">' + minLabel(b.start_min) + '~' + minLabel(b.end_min) + '</span> ' + esc(roomNameOfBooking(b)) + ' · ' + esc(b.booker_name || '(이름 없음)') + ' <span class="tag ' + stTag + '">' + (ROOM_STATUS[b.status] || '예약') + '</span></div>';
      }).join('') + '</div>';
    } else {
      h += '<div class="rc-today none">오늘 예약이 없습니다.</div>';
    }
    h += '<div class="btnrow"><button class="btn pill" data-act="room-scope" data-scope="' + esc(scopeKey) + '">' + (role === 'owner' ? '방·예약 관리 ›' : '방·예약 보기 ›') + '</button></div></div>';
    return h;
  }
  function renderPartnerRoomsOverview(role) {
    var totRooms = partnerRooms(null).length, totToday = partnerTodayBookings(null, ymd(new Date())).length;
    (S.partners || []).forEach(function (p) { var c = roomCountsFor(p.id); totRooms += c.rooms; totToday += c.today; });
    var h = '<section class="card" id="roomsOverviewAll"><h2 class="ct">전체 연습실 현황 <span class="cnt">방 ' + totRooms + '개 · 오늘 예약 ' + totToday + '건</span></h2>';
    h += roomSummaryRowHtml(null, '본점 4층 (JDrum 연습실)', '본사 직영', '<span class="tag t-room">본점</span>', role, 'hq');
    (S.partners || []).forEach(function (p) {
      h += roomSummaryRowHtml(p.id, p.name, TYPE_LABEL[p.type] + ' · ' + headPrefix(p.type) + ' ' + (p.manager_name || '-'), '<span class="tag t-' + p.type + '">' + TYPE_LABEL[p.type] + '</span>', role, p.id);
    });
    if (!(S.partners || []).length) h += '<div class="empty sm">등록된 협력사가 없습니다.</div>';
    h += '<p class="hint">' + (role === 'owner' ? '협력사 카드를 누르면 그 협력사의 방·예약을 관리할 수 있습니다.' : '서브 관리자는 전체 현황을 볼 수 있고, 협력사 방·예약 관리는 메인 관리자만 할 수 있습니다.') + '</p></section>';
    return h;
  }

  /* 협력사별 연습실 방 구축 + 연습생 예약 패널 (협력사 탭 · 본사 관리자 상세 공용) */
  function renderPartnerRoomsPanel(p, opts) {
    opts = opts || {};
    var canManage = !!opts.canManage;
    var today = ymd(new Date());
    var rooms = partnerRooms(p.id);
    var activeCnt = rooms.filter(roomIsActive).length;
    var h = '';
    if (opts.ownerView) {
      h += '<div class="det-head"><h1 class="det-title" style="font-size:20px">' + esc(p.name) + '</h1><span class="tag t-' + p.type + '">' + TYPE_LABEL[p.type] + '</span></div>';
      h += '<p class="ps" style="margin:4px 0 12px">' + (canManage ? '연습실 방·연습생 예약 관리 (본사 관리자)' : '연습실 방·연습생 예약 현황 (읽기 전용)') + '</p>';
    }
    h += '<section class="card" id="proomCard" data-scope-partner="' + esc(p.id) + '"><h2 class="ct">' + (opts.ownerView ? '연습실 방' : '내 연습실 방') + ' <span class="cnt">' + rooms.length + '개 · 운영 ' + activeCnt + '개</span></h2>';
    if (!rooms.length) {
      h += '<div class="empty sm" id="proomEmpty">' + (canManage ? '아직 등록한 연습실 방이 없습니다. [방 추가]로 첫 방을 만들어 보세요.' : '아직 등록된 연습실 방이 없습니다.') + '</div>';
    } else {
      h += '<div class="mlist" id="proomList">';
      rooms.forEach(function (r) {
        var off = r.is_active === false;
        h += '<div class="mrow proom-item" data-proom="' + esc(r.id) + '" data-active="' + (off ? 'false' : 'true') + '" data-proom-type="' + esc(r.room_type || '개인') + '">' +
          '<div class="mm"><div class="mm-name">' + esc(r.name) +
          ' <span class="tag ' + (ROOM_TYPE_CLS[r.room_type] || 't-normal') + '">' + esc(r.room_type || '개인') + '</span>' +
          ' <span class="badge ' + (off ? 'b-pause' : 'b-active') + '">' + (off ? '비활성' : '운영 중') + '</span></div>' +
          '<div class="mm-sub">수용 ' + num0(r.capacity || 1) + '명 · ' + esc(r.open_time || '09:00') + '~' + esc(r.close_time || '22:00') +
          (r.equipment_note ? ' · ' + esc(r.equipment_note) : '') + '</div></div>' +
          (canManage ? '<div class="m-act proom-act">' +
            '<button class="btn pill" data-act="edit-proom" data-id="' + esc(r.id) + '">수정</button>' +
            '<button class="btn pill" data-act="toggle-proom" data-id="' + esc(r.id) + '">' + (off ? '활성화' : '비활성') + '</button>' +
            '<button class="btn pill" data-act="ask-delete-proom" data-id="' + esc(r.id) + '">삭제</button>' +
            '</div>' : '') +
          '</div>';
      });
      h += '</div>';
    }
    if (canManage) h += '<button class="btn plus" data-act="add-proom" data-partner="' + esc(p.id) + '">+ 방 추가</button>';
    h += '<p class="hint">방 이름·유형(개인·레슨·합주)·수용 인원·장비·운영 시간을 등록하면 연습생 예약 화면에 바로 나타납니다. <b>비활성</b> 방은 새 예약 선택에서 빠집니다.</p>';
    h += '</section>';

    /* ── 연습생 예약 ── */
    var date = S.proomDate || today;
    var filter = S.proomFilter || 'all';
    if (filter !== 'all' && !rooms.some(function (r) { return r.id === filter; })) filter = S.proomFilter = 'all';
    var dayBookings = (S.roomBookings || []).filter(function (b) {
      return b.partner_id === p.id && String(b.booking_date || '').slice(0, 10) === date && (filter === 'all' || bookingRoomKey(b) === filter);
    }).sort(function (a, b) { return num0(a.start_min) - num0(b.start_min); });
    h += '<section class="card" id="proomBookingCard" data-pbid="' + esc(p.id) + '"><h2 class="ct">연습생 예약 <span class="cnt">' + esc(date) + ' (' + dowLabel(date) + ') · ' + dayBookings.length + '건</span></h2>';
    h += '<div class="roombar" id="proomDateBar">' +
      '<button class="btn pill" data-act="proom-date" data-delta="-1" aria-label="이전 날">◀</button>' +
      '<input type="date" class="datein" id="proomDate" value="' + esc(date) + '" aria-label="예약 날짜">' +
      '<span class="roomdow">' + dowLabel(date) + '요일</span>' +
      '<button class="btn pill" data-act="proom-date" data-delta="1" aria-label="다음 날">▶</button>' +
      '<button class="btn pill" data-act="proom-date" data-delta="0">오늘</button>' +
      '</div>';
    if (rooms.length) {
      h += '<div class="chips" id="proomFilterChips">' + [['all', '전체 방']].concat(rooms.map(function (r) { return [r.id, r.name + (r.is_active === false ? ' (비활성)' : '')]; })).map(function (f) {
        return '<button class="chip" data-act="proom-filter" data-f="' + esc(f[0]) + '" aria-pressed="' + (filter === f[0] ? 'true' : 'false') + '">' + esc(f[1]) + '</button>';
      }).join('') + '</div>';
    }
    if (!dayBookings.length) h += '<div class="empty sm" id="proomBookingEmpty">' + esc(date) + ' (' + dowLabel(date) + ') 연습생 예약이 없습니다.</div>';
    else {
      h += '<div class="blist" id="proomBookingList">';
      dayBookings.forEach(function (b) {
        var mins = num0(b.end_min) - num0(b.start_min);
        var stTag = b.status === 'cancelled' ? 't-excl' : (b.status === 'completed' ? 't-done' : 't-waiting');
        var meta = [b.phone, b.memo].filter(Boolean).map(function (x) { return esc(x); }).join(' · ');
        h += '<div class="brow2 pbrow" data-pbooking="' + esc(b.id) + '" data-proom="' + esc(bookingRoomKey(b)) + '" data-status="' + esc(b.status || 'reserved') + '">' +
          '<div class="b-main"><div class="b-time">' + minLabel(b.start_min) + '~' + minLabel(b.end_min) + ' <i>' + durLabel(mins) + '</i> · ' + esc(roomNameOfBooking(b)) + '</div>' +
          '<div class="b-name">' + esc(b.booker_name || '(이름 없음)') + ' <span class="tag ' + stTag + '">' + (ROOM_STATUS[b.status] || '예약') + '</span></div>' +
          (meta ? '<div class="b-meta">' + meta + '</div>' : '') + '</div>' +
          (canManage ? '<div class="b-act"><button class="btn pill" data-act="edit-pbooking" data-id="' + esc(b.id) + '">수정</button></div>' : '') +
          '</div>';
      });
      h += '</div>';
    }
    if (canManage) h += '<button class="btn plus" data-act="add-pbooking" data-partner="' + esc(p.id) + '">+ 예약 추가</button>';
    h += '<p class="hint">같은 방·같은 시간에는 겹쳐서 예약할 수 없고, 방 운영 시간 안에서만 예약됩니다.</p>';
    h += '</section>';
    return h;
  }

  /* ── 협력사·제휴 강사: 🥁 연습실·방 관리 탭 ── */
  function renderProoms() {
    var own = findById(S.partners, S.profile.partner_id) || S.partners[0];
    var h = '<h1 class="pt">🥁 연습실·방 관리</h1><p class="ps">' + (own ? esc(own.name) + ' · ' : '') + '우리 연습실 방 구축 · 연습생 예약</p>';
    if (S.roomMissing) {
      h += '<div class="hintbox warn" id="proomMissingNote"><b>연습실 DB(migration_practice_room.sql · migration_partner_rooms.sql) 실행 필요</b><br>' +
        'Supabase SQL Editor에서 <b>supabase/migration_practice_room.sql</b>과 <b>supabase/migration_partner_rooms.sql</b>을 차례로 실행한 뒤 새로고침해 주세요. ' +
        ROOM_MISSING_LINK_PR + ' 보기 · ' + ROOM_MISSING_LINK_PARTNER + ' 보기</div>';
    }
    if (!own) return h + '<div class="empty">연결된 협력사 정보가 없습니다. 메인 관리자에게 문의하세요.</div>';
    h += renderPartnerRoomsPanel(own, { canManage: true });
    return h;
  }

  /* ── 예약 시트 ── */
  function optList(from, to, step, selected) {
    var out = '';
    for (var m = from; m <= to; m += step) {
      out += '<option value="' + m + '"' + (Number(selected) === m ? ' selected' : '') + '>' + minLabel(m) + '</option>';
    }
    return out;
  }
  function bookingPreviewText(s, e, amt, st) {
    var mins = Math.max(30, num0(e) - num0(s));
    var price = st === 'member' ? '월회원 차감 (0원)' : won(amt);
    return '<b>' + durLabel(mins) + '</b> · ' + minLabel(num0(s)) + '~' + minLabel(num0(e)) + ' · ' + price;
  }
  function updateBookingPreview() {
    var el = document.getElementById('bookingPreview'); if (!el) return;
    var s = Number(val('f-bstart')), e = Number(val('f-bend'));
    var amount = Number(String(val('f-bamount') || '').replace(/[^0-9]/g, '')) || 0;
    el.innerHTML = bookingPreviewText(s, e, amount, val('f-bpay'));
  }
  function applyBookingPreset(preset) {
    var sEl = document.getElementById('f-bstart'), eEl = document.getElementById('f-bend');
    var aEl = document.getElementById('f-bamount'), pEl = document.getElementById('f-bpay');
    if (!sEl || !eEl) return;
    var s = Number(sEl.value) || 840;
    if (preset === 'member90') { eEl.value = String(Math.min(1380, s + 90)); if (aEl) aEl.value = '0'; if (pEl) pEl.value = 'member'; }
    else if (preset === 'hourly90') { eEl.value = String(Math.min(1380, s + 90)); if (aEl) aEl.value = '20000'; if (pEl) pEl.value = 'unpaid'; }
    else if (preset === 'hourly120') { eEl.value = String(Math.min(1380, s + 120)); if (aEl) aEl.value = '30000'; if (pEl) pEl.value = 'unpaid'; }
    updateBookingPreview();
  }
  function applyBookingMemberChoice(memberId) {
    var nameEl = document.getElementById('f-bname'), phoneEl = document.getElementById('f-bphone');
    var aEl = document.getElementById('f-bamount'), pEl = document.getElementById('f-bpay');
    if (memberId) {
      var m = findById(S.members, memberId);
      if (m) {
        if (nameEl) nameEl.value = m.name || '';
        if (phoneEl) phoneEl.value = m.phone || '';
        if (aEl) aEl.value = '0';
        if (pEl) pEl.value = 'member';
      }
    } else {
      if (aEl) aEl.value = '20000';
      if (pEl) pEl.value = 'unpaid';
    }
    updateBookingPreview();
  }
  function sheetBookingHtml() {
    var s = S.sheet;
    var b = null;
    (S.roomBookings || []).forEach(function (x) { if (x.id === s.id) b = x; });
    var editing = !!b;
    var d = b || {
      room: (S.roomFilter !== 'all' ? S.roomFilter : 'r1'), booking_date: S.roomDate || ymd(new Date()),
      start_min: 840, end_min: 960, member_id: null, booker_name: '', phone: '',
      amount: 20000, pay_status: 'unpaid', status: 'reserved', memo: ''
    };
    var activeMembers = roomMembersAll().filter(function (m) { return m.status !== 'paused'; })
      .sort(function (a, b2) { return String(a.name || '').localeCompare(String(b2.name || ''), 'ko'); });
    var h = '<div class="sheet-h"><h2>' + (editing ? '연습실 예약 수정' : '연습실 예약 추가') + '</h2><button class="x" data-act="close-sheet" aria-label="닫기">✕</button></div>';
    h += '<form data-form="booking" data-id="' + (editing ? esc(b.id) : '') + '" novalidate>';
    h += '<div class="fld-row"><label class="fld"><span>연습실</span><select id="f-broom">' + ROOM_ORDER.map(function (r) {
      return '<option value="' + r + '"' + (d.room === r ? ' selected' : '') + '>' + ROOM_META[r].label + '</option>';
    }).join('') + '</select></label>' +
      '<label class="fld"><span>날짜</span><input id="f-bdate" type="date" value="' + esc(String(d.booking_date).slice(0, 10)) + '"></label></div>';
    h += '<div class="fld-row"><label class="fld"><span>시작</span><select id="f-bstart">' + optList(540, 1350, 30, d.start_min) + '</select></label>' +
      '<label class="fld"><span>종료</span><select id="f-bend">' + optList(570, 1380, 30, d.end_min) + '</select></label></div>';
    h += '<div class="fld"><span>빠른 선택</span><div class="quickfees" id="bookingPresets">' +
      '<button type="button" data-act="booking-preset" data-preset="member90">월회원 90분</button>' +
      '<button type="button" data-act="booking-preset" data-preset="hourly90">1시간반 20,000</button>' +
      '<button type="button" data-act="booking-preset" data-preset="hourly120">2시간 30,000</button></div></div>';
    h += '<label class="fld"><span>월회원 연결</span><select id="f-bmember"><option value="">비회원(시간제)</option>' + activeMembers.map(function (m) {
      return '<option value="' + m.id + '"' + (d.member_id === m.id ? ' selected' : '') + '>' + esc(m.name) + '</option>';
    }).join('') + '</select></label>';
    h += '<div class="fld-row"><label class="fld"><span>예약자 이름</span><input id="f-bname" autocomplete="off" placeholder="예: 홍길동" value="' + esc(d.booker_name || '') + '"></label>' +
      '<label class="fld"><span>연락처</span><input id="f-bphone" inputmode="tel" autocomplete="off" placeholder="010-0000-0000" value="' + esc(d.phone || '') + '"></label></div>';
    h += '<div class="fld-row"><label class="fld"><span>요금 (원)</span><input id="f-bamount" inputmode="numeric" autocomplete="off" value="' + esc(String(num0(d.amount))) + '"></label>' +
      '<label class="fld"><span>결제 상태</span><select id="f-bpay">' + [['member', '월회원 차감'], ['paid', '결제완료'], ['unpaid', '미결제']].map(function (o) {
        return '<option value="' + o[0] + '"' + (d.pay_status === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></label></div>';
    h += '<div class="fld-row"><label class="fld"><span>예약 상태</span><select id="f-bstatus">' + ['reserved', 'completed', 'cancelled'].map(function (k) {
      return '<option value="' + k + '"' + ((d.status || 'reserved') === k ? ' selected' : '') + '>' + ROOM_STATUS[k] + '</option>';
    }).join('') + '</select></label>' +
      '<label class="fld"><span>메모 (선택)</span><input id="f-bmemo" autocomplete="off" placeholder="예: 계좌이체 · 전화 예약" value="' + esc(d.memo || '') + '"></label></div>';
    h += '<div class="preview" id="bookingPreview">' + bookingPreviewText(d.start_min, d.end_min, d.amount, d.pay_status) + '</div>';
    h += '<p class="err" id="sheetErr"></p>';
    h += '<button class="btn wide" type="submit">' + (editing ? '예약 저장' : '예약 등록') + '</button></form>';
    if (editing && S.profile.role === 'owner') h += '<div class="btnrow"><button class="btn danger" type="button" data-act="ask-delete-booking" data-id="' + esc(b.id) + '">예약 삭제</button></div>';
    if (editing && S.profile.role !== 'owner') h += '<p class="fld-note" style="margin-top:8px">예약 삭제는 메인 관리자만 할 수 있습니다. 필요 없으면 상태를 ‘취소’로 바꿔 저장하세요.</p>';
    return h;
  }

  /* ── 4층 연습실 월회원 시트 ── */
  function sheetRoomMemberHtml() {
    var s = S.sheet;
    var m = s.id ? findById(S.members, s.id) : null;
    var editing = !!m;
    var month = S.roomMonth || S.month;
    var d = m || { name: '', phone: '', room_fee: ROOM_FEE_DEFAULT, room_start_date: month + '-01', room_end_date: monthLastDay(month), note: '' };
    var h = '<div class="sheet-h"><h2>' + (editing ? '4층 연습실 월회원 수정' : '4층 연습실 월회원 추가') + '</h2><button class="x" data-act="close-sheet" aria-label="닫기">✕</button></div>';
    h += '<form data-form="roommember" data-id="' + (editing ? m.id : '') + '" novalidate>';
    h += '<div class="fld-row"><label class="fld"><span>이름</span><input id="f-rname" autocomplete="off" placeholder="예: 홍길동" value="' + esc(d.name || '') + '"></label>' +
      '<label class="fld"><span>연락처</span><input id="f-rphone" inputmode="tel" autocomplete="off" placeholder="010-0000-0000" value="' + esc(d.phone || '') + '"></label></div>';
    h += '<div class="fld-row"><label class="fld"><span>월 회비 (원)</span><input id="f-rfee" inputmode="numeric" autocomplete="off" value="' + esc(String(num0(d.room_fee !== undefined && d.room_fee !== null ? d.room_fee : ROOM_FEE_DEFAULT))) + '"></label>' +
      '<label class="fld"><span>등록 시작일</span><input id="f-rstart" type="date" value="' + esc(String(d.room_start_date || (month + '-01')).slice(0, 10)) + '"></label></div>';
    h += '<div class="fld-row"><label class="fld"><span>등록 종료일</span><input id="f-rend" type="date" value="' + esc(String(d.room_end_date || monthLastDay(month)).slice(0, 10)) + '"></label>' +
      '<label class="fld"><span>메모 (선택)</span><input id="f-rnote" autocomplete="off" placeholder="예: 주 5회 · 90분" value="' + esc(d.note || '') + '"></label></div>';
    h += '<p class="hint">저장하면 이 회원은 <b>4층 연습실 월회원</b>으로 표시되고 월 회비 완납/미납을 체크할 수 있습니다. 완납 시 해당 달 악보 권한이 활성됩니다.</p>';
    h += '<p class="err" id="sheetErr"></p>';
    h += '<button class="btn wide" type="submit">' + (editing ? '저장' : '월회원 등록') + '</button></form>';
    if (editing) {
      h += '<div class="btnrow"><button class="btn ghost" type="button" data-act="toggle-member" data-id="' + m.id + '">' + (m.status === 'paused' ? '활동으로 복귀' : '휴회로 전환') + '</button>' +
        (S.profile.role === 'owner' ? '<button class="btn danger" type="button" data-act="ask-delete-member" data-id="' + m.id + '">삭제</button>' : '') + '</div>';
      if (S.profile.role !== 'owner') h += '<p class="fld-note" style="margin-top:8px">데이터 삭제는 메인 관리자만 할 수 있습니다.</p>';
    }
    return h;
  }

  /* ── 협력사 연습실 방 시트 (추가·수정) ── */
  function sheetProomHtml() {
    var s = S.sheet;
    var r = s.id ? findById(S.rooms, s.id) : null;
    var editing = !!r;
    var pid = r ? (r.partner_id || null) : (s.partnerId || null);
    var p = pid ? findById(S.partners, pid) : null;
    if (!pid || !p || !canManageRooms(pid)) {
      return '<div class="sheet-h"><h2>안내</h2><button class="x" data-act="close-sheet" aria-label="닫기">✕</button></div><p class="sh-sub">연습실 방을 관리할 권한이 없습니다.</p>';
    }
    var d = r || { name: '', room_type: '개인', capacity: 1, equipment_note: '', open_time: '09:00', close_time: '22:00', is_active: true };
    var h = '<div class="sheet-h"><h2>' + (editing ? '연습실 방 수정' : '연습실 방 추가') + '</h2><button class="x" data-act="close-sheet" aria-label="닫기">✕</button></div>';
    h += '<p class="sh-sub">' + esc(p.name) + ' · 방 이름·유형·수용 인원·운영 시간을 정하면 연습생 예약 화면에 바로 나타납니다.</p>';
    h += '<form data-form="proom" data-id="' + (editing ? esc(r.id) : '') + '" data-partner="' + esc(pid) + '" novalidate>';
    h += '<label class="fld"><span>방 이름</span><input id="f-rmname" autocomplete="off" placeholder="예: 합주실 A · 연습방 1" value="' + esc(d.name || '') + '"></label>';
    h += '<div class="fld"><span>방 유형</span><div class="seg" id="rmTypeSeg">' + ROOM_TYPES.map(function (t) {
      return '<button type="button" data-act="set-rmtype" data-kind="' + esc(t) + '" aria-pressed="' + ((d.room_type || '개인') === t ? 'true' : 'false') + '">' + esc(t) + '</button>';
    }).join('') + '</div><input type="hidden" id="f-rmtype" value="' + esc(d.room_type || '개인') + '"></div>';
    h += '<div class="fld-row"><label class="fld"><span>수용 인원 (명)</span><input id="f-rmcap" inputmode="numeric" autocomplete="off" value="' + esc(String(num0(d.capacity || 1))) + '"></label>' +
      '<label class="fld"><span>운영 상태</span><select id="f-rmactive">' + [['true', '운영 중'], ['false', '비활성 (예약 선택 제외)']].map(function (o) {
        return '<option value="' + o[0] + '"' + ((d.is_active === false ? 'false' : 'true') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></label></div>';
    h += '<div class="fld-row"><label class="fld"><span>운영 시작</span><input id="f-rmopen" type="time" value="' + esc(d.open_time || '09:00') + '"></label>' +
      '<label class="fld"><span>운영 종료</span><input id="f-rmclose" type="time" value="' + esc(d.close_time || '22:00') + '"></label></div>';
    h += '<label class="fld"><span>장비 메모 (선택)</span><textarea id="f-rmequip" placeholder="예: 드럼 세트 · 앰프 2 · 방음">' + esc(d.equipment_note || '') + '</textarea></label>';
    h += '<p class="err" id="sheetErr"></p>';
    h += '<button class="btn wide" type="submit">' + (editing ? '방 저장' : '방 추가') + '</button></form>';
    if (editing) h += '<div class="btnrow"><button class="btn danger" type="button" data-act="ask-delete-proom" data-id="' + esc(r.id) + '">방 삭제</button></div>';
    return h;
  }

  /* ── 협력사 연습생 예약 시트 (추가·수정) ── */
  function sheetPBookingHtml() {
    var s = S.sheet;
    var b = s.id ? findBookingById(s.id) : null;
    var editing = !!b;
    var pid = b ? (b.partner_id || null) : (s.partnerId || null);
    var p = pid ? findById(S.partners, pid) : null;
    if (!pid || !p || !canManageRooms(pid)) {
      return '<div class="sheet-h"><h2>안내</h2><button class="x" data-act="close-sheet" aria-label="닫기">✕</button></div><p class="sh-sub">연습생 예약을 관리할 권한이 없습니다.</p>';
    }
    var rooms = partnerRooms(pid);
    var activeRooms = rooms.filter(roomIsActive);
    var curRoomId = b ? bookingRoomKey(b) : (activeRooms[0] ? activeRooms[0].id : (rooms[0] ? rooms[0].id : ''));
    var d = b || { booking_date: S.proomDate || ymd(new Date()), start_min: 840, end_min: 960, booker_name: '', phone: '', status: 'reserved', memo: '' };
    var opts = rooms.filter(function (r) { return roomIsActive(r) || r.id === curRoomId; });
    var h = '<div class="sheet-h"><h2>' + (editing ? '연습생 예약 수정' : '연습생 예약 추가') + '</h2><button class="x" data-act="close-sheet" aria-label="닫기">✕</button></div>';
    h += '<p class="sh-sub">' + esc(p.name) + ' · 방과 시간을 고르면 같은 방 겹침은 저장되지 않습니다.</p>';
    h += '<form data-form="pbooking" data-id="' + (editing ? esc(b.id) : '') + '" data-partner="' + esc(pid) + '" novalidate>';
    if (!opts.length) h += '<div class="hintbox warn">예약할 수 있는 방이 없습니다. 먼저 [방 추가]로 연습실 방을 만들어 주세요.</div>';
    h += '<label class="fld"><span>연습실 방</span><select id="f-pbroom">' + opts.map(function (r) {
      return '<option value="' + esc(r.id) + '"' + (curRoomId === r.id ? ' selected' : '') + '>' + esc(r.name) + ' · ' + esc(r.room_type || '개인') + ' (' + esc(r.open_time || '09:00') + '~' + esc(r.close_time || '22:00') + ')' + (roomIsActive(r) ? '' : ' · 비활성') + '</option>';
    }).join('') + '</select></label>';
    h += '<div class="fld-row"><label class="fld"><span>날짜</span><input id="f-pbdate" type="date" value="' + esc(String(d.booking_date).slice(0, 10)) + '"></label>' +
      '<label class="fld"><span>예약 상태</span><select id="f-pbstatus">' + ['reserved', 'completed', 'cancelled'].map(function (k) {
        return '<option value="' + k + '"' + ((d.status || 'reserved') === k ? ' selected' : '') + '>' + ROOM_STATUS[k] + '</option>';
      }).join('') + '</select></label></div>';
    h += '<div class="fld-row"><label class="fld"><span>시작</span><select id="f-pbstart">' + optList(480, 1350, 30, d.start_min) + '</select></label>' +
      '<label class="fld"><span>종료</span><select id="f-pbend">' + optList(510, 1380, 30, d.end_min) + '</select></label></div>';
    h += '<div class="fld-row"><label class="fld"><span>예약자(연습생) 이름</span><input id="f-pbname" autocomplete="off" placeholder="예: 홍길동" value="' + esc(d.booker_name || '') + '"></label>' +
      '<label class="fld"><span>연락처 (선택)</span><input id="f-pbphone" inputmode="tel" autocomplete="off" placeholder="010-0000-0000" value="' + esc(d.phone || '') + '"></label></div>';
    h += '<label class="fld"><span>메모 (선택)</span><input id="f-pbmemo" autocomplete="off" placeholder="예: 합주 연습 · 개인 레슨" value="' + esc(d.memo || '') + '"></label>';
    h += '<p class="hint">방 운영 시간 안에서만 예약할 수 있습니다.</p>';
    h += '<p class="err" id="sheetErr"></p>';
    h += '<button class="btn wide" type="submit">' + (editing ? '예약 저장' : '연습생 예약 등록') + '</button></form>';
    if (editing) h += '<div class="btnrow"><button class="btn danger" type="button" data-act="ask-delete-pbooking" data-id="' + esc(b.id) + '">예약 삭제</button></div>';
    return h;
  }

  async function submitBooking(form) {
    var id = form.dataset.id || null;
    var date = val('f-bdate');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return failSheet('날짜를 선택하세요.');
    var sMin = Number(val('f-bstart')), eMin = Number(val('f-bend'));
    if (!(eMin > sMin)) return failSheet('종료 시간은 시작 시간보다 늦어야 합니다.');
    var room = val('f-broom') || 'r1';
    var memberId = val('f-bmember') || null;
    var name = val('f-bname').trim();
    if (memberId && !name) { var mm = findById(S.members, memberId); if (mm) name = mm.name; }
    if (!name) return failSheet('예약자 이름을 입력하세요.');
    var clash = findBookingClash(S.roomBookings, {
      id: id, booking_date: date, start_min: sMin, end_min: eMin, room: room, room_id: hqRoomIdForCode(room), partner_id: null, status: val('f-bstatus') || 'reserved'
    });
    if (clash) {
      return failSheet('같은 방 같은 시간에 이미 예약이 있습니다: ' + (clash.booker_name || '예약') + ' (' + minLabel(clash.start_min) + '~' + minLabel(clash.end_min) + ')');
    }
    var payStatus = val('f-bpay') || 'unpaid';
    var amount = Number(String(val('f-bamount') || '').replace(/[^0-9]/g, ''));
    if (!isFinite(amount) || amount < 0) amount = 0;
    if (payStatus === 'member') amount = 0;
    var data = {
      booking_date: date, start_min: sMin, end_min: eMin, room: room, member_id: memberId, booker_name: name,
      phone: val('f-bphone').trim(), amount: Math.round(amount), pay_status: payStatus,
      pay_method: payStatus === 'member' ? '월회원' : '', status: val('f-bstatus') || 'reserved', memo: val('f-bmemo').trim()
    };
    /* migration_partner_rooms.sql 적용 후에는 본점 예약도 room_id(본점 1·2·3번·패드·보컬 방) 로 연결합니다. */
    if (S.rooms && S.rooms.length) { data.room_id = hqRoomIdForCode(room); data.partner_id = null; }
    S.roomDate = date; S.roomMonth = date.slice(0, 7);
    var res = await opSaveBooking(data, id);
    if (res.error) return failSheet(res.error);
    closeSheet();
    toast(id ? '예약을 저장했습니다.' : '연습실 예약을 등록했습니다.');
  }

  async function submitRoomMember(form) {
    if (S.mode === 'supa' && S.roomMissing) return failSheet('4층 연습실 DB(migration_practice_room.sql) 실행 후 사용할 수 있습니다.');
    if (S.profile.role !== 'owner') return failSheet('권한이 없습니다.');
    var id = form.dataset.id || null;
    var name = val('f-rname').trim();
    if (!name) return failSheet('이름을 입력하세요.');
    var fee = Number(String(val('f-rfee') || '').replace(/[^0-9]/g, ''));
    if (!isFinite(fee) || fee < 0) fee = 0;
    var start = val('f-rstart') || null, end = val('f-rend') || null;
    if (start && end && end < start) return failSheet('등록 종료일은 시작일보다 빠를 수 없습니다.');
    var data = {
      name: name, phone: val('f-rphone').trim(), note: val('f-rnote').trim(),
      is_room_member: true, room_fee: Math.round(fee), room_start_date: start, room_end_date: end
    };
    if (!id) data.kind = 'lesson';
    var res = await opSaveMember(data, id);
    if (res.error) return failSheet(res.error);
    closeSheet();
    toast(id ? '4층 연습실 월회원 정보를 저장했습니다.' : '4층 연습실 월회원을 등록했습니다.');
  }

  async function submitProom(form) {
    var id = form.dataset.id || null;
    var existing = id ? findById(S.rooms, id) : null;
    var pid = existing ? (existing.partner_id || null) : (form.dataset.partner || null);
    if (!pid || !findById(S.partners, pid) || !canManageRooms(pid)) return failSheet('이 연습실 방을 관리할 권한이 없습니다.');
    if (S.mode === 'supa' && S.roomMissing) return failSheet('연습실 DB(migration_partner_rooms.sql) 실행 후 사용할 수 있습니다.');
    var name = val('f-rmname').trim();
    if (!name) return failSheet('방 이름을 입력하세요.');
    if (name.length > 40) return failSheet('방 이름은 40자 이하로 입력하세요.');
    var dup = false;
    (S.rooms || []).forEach(function (r) {
      if (r.id === id) return;
      if ((r.partner_id || null) !== pid) return;
      if (String(r.name || '').trim().toLowerCase() === name.toLowerCase()) dup = true;
    });
    if (dup) return failSheet('같은 이름의 방이 이미 있습니다.');
    var roomType = val('f-rmtype') || '개인';
    if (ROOM_TYPES.indexOf(roomType) < 0) roomType = '개인';
    var cap = Number(String(val('f-rmcap') || '').replace(/[^0-9]/g, ''));
    if (!isFinite(cap) || cap < 1) cap = 1;
    if (cap > 200) return failSheet('수용 인원은 200명 이하로 입력하세요.');
    var open = val('f-rmopen') || '09:00', close = val('f-rmclose') || '22:00';
    if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(open) || !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(close)) return failSheet('운영 시간을 확인하세요.');
    if (close <= open) return failSheet('운영 종료 시간은 시작 시간보다 늦어야 합니다.');
    var siblings = (S.rooms || []).filter(function (r) { return (r.partner_id || null) === pid; });
    var maxOrder = 0;
    siblings.forEach(function (r) { if (num0(r.sort_order) > maxOrder) maxOrder = num0(r.sort_order); });
    var data = {
      partner_id: pid, name: name, room_type: roomType, capacity: Math.round(cap),
      equipment_note: val('f-rmequip').trim(), open_time: open, close_time: close,
      is_active: val('f-rmactive') !== 'false'
    };
    if (!id) data.sort_order = maxOrder + 1;
    var res = await opSaveRoom(data, id);
    if (res.error) return failSheet(res.error);
    closeSheet();
    toast(id ? '연습실 방을 저장했습니다.' : '연습실 방을 추가했습니다.');
  }

  async function submitPBooking(form) {
    var id = form.dataset.id || null;
    var existing = id ? findBookingById(id) : null;
    var pid = existing ? (existing.partner_id || null) : (form.dataset.partner || null);
    if (!pid || !findById(S.partners, pid) || !canManageRooms(pid)) return failSheet('이 연습생 예약을 관리할 권한이 없습니다.');
    if (S.mode === 'supa' && S.roomMissing) return failSheet('연습실 DB(migration_partner_rooms.sql) 실행 후 사용할 수 있습니다.');
    var roomId = val('f-pbroom') || '';
    var room = findById(S.rooms, roomId);
    if (!room || (room.partner_id || null) !== pid) return failSheet('연습실 방을 선택하세요.');
    if (!roomIsActive(room)) return failSheet('비활성 방에는 새 예약을 등록할 수 없습니다. 방을 활성화한 뒤 다시 시도해 주세요.');
    var date = val('f-pbdate');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return failSheet('날짜를 선택하세요.');
    var sMin = Number(val('f-pbstart')), eMin = Number(val('f-pbend'));
    if (!(eMin > sMin)) return failSheet('종료 시간은 시작 시간보다 늦어야 합니다.');
    var open = room.open_time || '09:00', close = room.close_time || '22:00';
    if (minLabel(sMin) < open || minLabel(eMin) > close) return failSheet('운영 시간(' + open + '~' + close + ') 안에서만 예약할 수 있습니다.');
    var name = val('f-pbname').trim();
    if (!name) return failSheet('예약자(연습생) 이름을 입력하세요.');
    var status = val('f-pbstatus') || 'reserved';
    if (['reserved', 'completed', 'cancelled'].indexOf(status) < 0) status = 'reserved';
    var clash = findBookingClash(S.roomBookings, { id: id, booking_date: date, start_min: sMin, end_min: eMin, room: room.id, room_id: room.id, partner_id: pid, status: status });
    if (clash) {
      return failSheet('같은 방 같은 시간에 이미 예약이 있습니다: ' + (clash.booker_name || '예약') + ' (' + minLabel(clash.start_min) + '~' + minLabel(clash.end_min) + ')');
    }
    var data = {
      booking_date: date, start_min: sMin, end_min: eMin, room: room.id, room_id: room.id, partner_id: pid,
      member_id: null, booker_name: name, phone: val('f-pbphone').trim(), amount: 0, pay_status: 'paid',
      pay_method: '협력사 예약', status: status, memo: val('f-pbmemo').trim()
    };
    S.proomDate = date;
    var res = await opSaveBooking(data, id);
    if (res.error) return failSheet(res.error);
    closeSheet();
    toast(id ? '연습생 예약을 저장했습니다.' : '연습생 예약을 등록했습니다.');
  }

  /* ═════════════════════════ 감사 로그 문구 ═════════════════════════ */
  function parseObj(x) {
    if (!x) return null;
    if (typeof x === 'string') { try { return JSON.parse(x); } catch (e) { return null; } }
    return x;
  }
  function auditText(a) {
    var after = parseObj(a.after_json), before = parseObj(a.before_json);
    var table = a.target_table || '';
    if (table === 'practice_room_payments') {
      var row = after || before || {};
      var pm = findById(S.members, row.member_id);
      var pn = pm ? pm.name : '4층 연습실 회원';
      if (a.action === 'update' || a.action === 'insert') {
        if (row.status === 'paid') return '‘' + pn + '’ 님 ' + fmtMonth(row.month) + ' 4층 연습실 회비를 완납 처리했습니다 (악보 권한 활성)';
        return '‘' + pn + '’ 님 ' + fmtMonth(row.month) + ' 4층 연습실 회비를 미납으로 되돌렸습니다 (악보 권한 중지)';
      }
      return '4층 연습실 회비 기록을 정리했습니다';
    }
    if (table === 'practice_rooms') {
      var rr0 = after || before || {};
      var rn0 = rr0.name || '연습실 방';
      if (a.action === 'insert') return '연습실 방 ‘' + rn0 + '’을 추가했습니다';
      if (a.action === 'delete') return '연습실 방 ‘' + rn0 + '’을 삭제했습니다';
      if (before && after && before.is_active !== after.is_active) return '연습실 방 ‘' + rn0 + '’을 ' + (after.is_active === false ? '비활성' : '운영 중') + '(으)로 바꿨습니다';
      return '연습실 방 ‘' + rn0 + '’을 수정했습니다';
    }
    if (table === 'practice_room_bookings') {
      var br = after || before || {};
      var bm = (br.booking_date ? String(br.booking_date).slice(5, 10) + ' ' : '') + (br.start_min != null ? minLabel(br.start_min) + '~' + minLabel(br.end_min) + ' ' : '');
      var brRoom = br.partner_id ? roomNameOfBooking(br) + ' ' : '';
      if (a.action === 'insert') return '연습실 예약(' + brRoom + bm + (br.booker_name || '') + ')을 추가했습니다';
      if (a.action === 'delete') return '연습실 예약(' + brRoom + bm + (br.booker_name || '') + ')을 삭제했습니다';
      return '연습실 예약(' + brRoom + bm + ')을 수정했습니다';
    }
    if (table === 'payments') {
      var row = after || before || {};
      var who = '';
      if (row.target_type === 'partner') { var p = findById(S.partners, row.target_id); who = p ? p.name : '협력사'; }
      else { var m = findById(S.members, row.target_id); who = m ? m.name : '개인 회원'; }
      if (a.action === 'insert') return who + ' 이번 달 청구 ' + won(row.billed_amount) + '을 생성했습니다';
      if (a.action === 'delete') return who + ' 이번 달 청구를 정리했습니다';
      if (a.action === 'update') {
        if (row.status === 'paid') return who + ' 입금을 확정했습니다';
        if (row.status === 'pending_confirm') return who + ' 입금 확인을 요청했습니다';
        if (row.status === 'unpaid') return who + ' 입금 확정을 취소했습니다';
        return who + ' 입금 정보를 수정했습니다';
      }
    }
    if (table === 'pricing_config') return '요금 기준을 수정했습니다';
    var act = a.action === 'insert' ? '추가' : a.action === 'delete' ? '삭제' : '수정';
    var nm = (after && (after.name || after.title)) || (before && (before.name || before.title)) || '';
    if (table === 'partners') return '협력사 ' + (nm ? '‘' + nm + '’ ' : '') + (act === '수정' ? '정보를 수정했습니다' : act + '했습니다');
    if (table === 'partner_members') {
      if (a.action === 'update' && before && after && before.status !== after.status) return '‘' + nm + '’ 님을 ' + (after.status === 'paused' ? '휴회로 전환했습니다' : '활동으로 복귀시켰습니다');
      return '‘' + nm + '’ 협력사 회원 정보를 ' + act + '했습니다';
    }
    if (table === 'members') {
      if (a.action === 'update' && before && after && before.status !== after.status) return '‘' + nm + '’ 님을 ' + (after.status === 'paused' ? '휴회로 전환했습니다' : '활동으로 복귀시켰습니다');
      return '‘' + nm + '’ 개인·레슨 회원 정보를 ' + act + '했습니다';
    }
    if (table === 'score_requests') {
      if (a.action === 'insert') return '곡 요청 ‘' + nm + '’을 등록했습니다';
      if (a.action === 'update' && before && after) {
        if (before.status !== after.status) return '곡 요청 ‘' + nm + '’ 상태를 ' + (REQ_STATUS[after.status] || after.status) + '(으)로 바꿨습니다';
        if (before.priority !== after.priority) return '곡 요청 ‘' + nm + '’ 우선순위를 ' + (PRIORITY_LABEL[after.priority] || after.priority) + '(으)로 바꿨습니다';
      }
      return '곡 요청 ‘' + nm + '’ 정보를 ' + act + '했습니다';
    }
    return (TABLE_LABEL[table] || table) + ' ' + act;
  }
  function actorBadge(a) {
    var m = ROLE_META[a.actor_role];
    if (!m) return '<span class="tag t-normal">시스템</span>';
    return '<span class="role-badge ' + m.cls + '" style="padding:1px 7px;font-size:10.5px;gap:0">' + m.label + '</span>';
  }

  /* ═════════════════════════ 시트 ═════════════════════════ */
  function openSheet(sheet) { S.sheet = sheet; renderSheet(); }
  function closeSheet() { S.sheet = null; renderSheet(); }
  function renderSheet() {
    var root = document.getElementById('sheetRoot'); if (!root) return;
    if (!S.sheet) { root.innerHTML = ''; document.documentElement.classList.remove('sheet-open'); navSyncAfterRender(); return; }
    var s = S.sheet, inner = '';
    if (s.type === 'role') inner = sheetRoleHtml();
    else if (s.type === 'partner') inner = sheetPartnerHtml();
    else if (s.type === 'pmember') inner = sheetPMemberHtml();
    else if (s.type === 'member') inner = sheetMemberHtml();
    else if (s.type === 'request') inner = sheetRequestHtml();
    else if (s.type === 'booking') inner = sheetBookingHtml();
    else if (s.type === 'roommember') inner = sheetRoomMemberHtml();
    else if (s.type === 'proom') inner = sheetProomHtml();
    else if (s.type === 'pbooking') inner = sheetPBookingHtml();
    else if (s.type === 'confirm') inner = sheetConfirmHtml();
    root.innerHTML = '<div class="backdrop" data-act="close-sheet"></div><div class="sheet" role="dialog" aria-modal="true">' + inner + '</div>';
    document.documentElement.classList.add('sheet-open');
    navSyncAfterRender();
  }
  function sheetRoleHtml() {
    var cur = S.profile.role;
    var h = '<div class="sheet-h"><h2>역할 전환 <span class="demo-pill">(데모)</span></h2><button class="x" data-act="close-sheet" aria-label="닫기">✕</button></div>';
    h += '<p class="sh-sub">역할을 바꿔 가며 화면과 권한 분리를 직접 눌러 확인해 보세요. 같은 체험 데이터를 역할마다 다르게 봅니다.</p>';
    h += '<div class="rolelist">';
    Object.keys(ROLE_META).forEach(function (k) {
      var r = ROLE_META[k];
      h += '<button class="roleopt" data-act="switch-role" data-role="' + k + '" aria-pressed="' + (cur === k ? 'true' : 'false') + '">' +
        '<span class="ro-top"><span class="role-badge ' + r.cls + '"><span class="dot"></span>' + r.label + '</span><b>' + r.full + '</b>' + (cur === k ? '<span class="ro-cur">현재 역할</span>' : '') + '</span>' +
        '<span class="ro-desc">' + r.desc + '</span></button>';
    });
    h += '</div>';
    return h;
  }
  function sheetPartnerHtml() {
    var s = S.sheet;
    var p = s.id ? findById(S.partners, s.id) : null;
    if (s.mode === 'memo') {
      return '<div class="sheet-h"><h2>연락 메모 수정</h2><button class="x" data-act="close-sheet">✕</button></div>' +
        '<p class="sh-sub">' + esc(p ? p.name : '') + ' · 서브 관리자는 연락 메모만 수정할 수 있습니다.</p>' +
        '<form data-form="partner" data-mode="memo" data-id="' + (p ? p.id : '') + '">' +
        '<label class="fld"><span>연락 메모</span><textarea id="f-memo" placeholder="예: 매주 토요일 오후 합주">' + esc(p ? (p.memo || '') : '') + '</textarea></label>' +
        '<p class="err" id="sheetErr"></p>' +
        '<button class="btn wide" type="submit">저장</button></form>';
    }
    var kind = s.kind || (p ? p.type : 'club');
    var title = s.mode === 'edit' ? '협력사 정보 수정' : '협력사 추가';
    var h = '<div class="sheet-h"><h2>' + title + '</h2><button class="x" data-act="close-sheet">✕</button></div>';
    h += '<form data-form="partner" data-mode="' + s.mode + '" data-id="' + (p ? p.id : '') + '" novalidate>';
    h += '<div class="fld"><span>구분</span><div class="seg" id="pKindSeg">' +
      [['club', '동호회'], ['academy', '학원'], ['instructor', '제휴 강사']].map(function (k) {
        return '<button type="button" data-act="set-kind" data-kind="' + k[0] + '" aria-pressed="' + (kind === k[0] ? 'true' : 'false') + '">' + k[1] + '</button>';
      }).join('') +
      '</div><input type="hidden" id="f-kind" value="' + kind + '"></div>';
    h += '<label class="fld"><span id="kindNameLbl">' + (kind === 'instructor' ? '이름 (상호)' : '이름') + '</span><input id="f-name" autocomplete="off" placeholder="예: ' + (kind === 'instructor' ? '원스틱 드럼레슨' : '리듬 드럼동호회') + '" value="' + esc(p ? p.name : '') + '"></label>';
    h += '<label class="fld"><span id="kindHeadLbl">' + headPrefix(kind) + ' 이름</span><input id="f-manager" autocomplete="off" placeholder="예: 김하모" value="' + esc(p ? (p.manager_name || '') : '') + '"></label>';
    h += '<label class="fld"><span>연락처 (선택)</span><input id="f-phone" inputmode="tel" autocomplete="off" placeholder="010-0000-0000" value="' + esc(p ? (p.phone || '') : '') + '"></label>';
    h += '<label class="fld"><span>메모 (선택)</span><textarea id="f-memo" placeholder="운영 시간·특이사항">' + esc(p ? (p.memo || '') : '') + '</textarea></label>';
    h += '<p class="hint" id="kindHint"' + (kind === 'instructor' ? '' : ' hidden') + '>제휴 강사: 제자 1인당 월 회원비에서 강사료 고정액을 뺀 나머지(임대료 상한까지)가 연습실 임대료가 됩니다. JDrum 악보 이용료는 임대료에 무료 포함입니다.</p>';
    h += '<p class="err" id="sheetErr"></p>';
    h += '<button class="btn wide" type="submit">' + (s.mode === 'edit' ? '수정 저장' : '추가') + '</button></form>';
    return h;
  }
  function sheetPMemberHtml() {
    var s = S.sheet;
    var m = s.id ? findById(S.pms, s.id) : null;
    var p = s.id ? (m ? findById(S.partners, m.partner_id) : null) : findById(S.partners, s.partnerId);
    if (!p) return '<div class="sheet-h"><h2>안내</h2><button class="x" data-act="close-sheet">✕</button></div><p class="sh-sub">협력사를 찾을 수 없습니다.</p>';
    var isInst = p.type === 'instructor';
    var memberWord = isInst ? '제자' : '회원';
    var role = S.profile.role;
    var fee = m ? num0(m.fee) : (isInst ? 200000 : 0);
    var h = '<div class="sheet-h"><h2>' + esc((m ? memberWord + ' 수정' : memberWord + ' 추가') + ' · ' + p.name) + '</h2><button class="x" data-act="close-sheet">✕</button></div>';
    h += '<form data-form="pmember" data-id="' + (m ? m.id : '') + '" data-partner="' + p.id + '" novalidate>';
    h += '<label class="fld"><span>' + memberWord + ' 이름</span><input id="f-name" autocomplete="off" placeholder="예: ' + (isInst ? '홍길동' : '회원 이름') + '" value="' + esc(m ? m.name : '') + '"></label>';
    h += '<label class="fld"><span>연락처 끝 4자리 (선택)</span><input id="f-last4" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="예: 0123" value="' + esc(m ? (m.phone_last4 || '') : '') + '"></label>';
    if (isInst) {
      h += '<div class="fld"><span>제자 1인당 월 회원비 (원)</span><input id="f-fee" inputmode="numeric" autocomplete="off" value="' + esc(String(fee)) + '">' +
        '<div class="quickfees">' + QUICK_FEES.map(function (q) {
          return '<button type="button" data-act="quick-fee" data-fee="' + q.v + '" aria-pressed="' + (Number(fee) === q.v ? 'true' : 'false') + '">' + q.l + '</button>';
        }).join('') + '</div></div>';
      if (role !== 'sub_admin') h += '<div class="preview" id="feePreview">' + currentFeePreview() + '</div>';
    }
    h += '<label class="fld"><span>메모 (선택)</span><input id="f-note" autocomplete="off" placeholder="예: 입문 3개월차" value="' + esc(m ? (m.note || '') : '') + '"></label>';
    h += '<p class="err" id="sheetErr"></p>';
    h += '<button class="btn wide" type="submit">' + (m ? '저장' : memberWord + ' 등록') + '</button></form>';
    if (m) {
      h += '<div class="btnrow"><button class="btn ghost" type="button" data-act="toggle-pmember" data-id="' + m.id + '">' + (m.status === 'paused' ? '활동으로 복귀' : '휴회로 전환') + '</button>' +
        (role === 'owner' ? '<button class="btn danger" type="button" data-act="ask-delete-pmember" data-id="' + m.id + '">삭제</button>' : '') + '</div>';
      if (role !== 'owner') h += '<p class="fld-note" style="margin-top:8px">데이터 삭제는 메인 관리자만 할 수 있습니다. 필요 없는 회원은 휴회로 전환하세요.</p>';
    }
    if (isInst) h += '<p class="fld-note" style="margin-top:8px">JDrum 악보 이용료는 연습실 임대료에 무료 포함됩니다.</p>';
    return h;
  }
  function sheetMemberHtml() {
    var s = S.sheet;
    var m = s.id ? findById(S.members, s.id) : null;
    var role = S.profile.role, isOwner = role === 'owner';
    var kind = s.kind || (m ? m.kind : 'personal');
    var h = '<div class="sheet-h"><h2>' + (m ? '회원 수정' : '회원 추가') + '</h2><button class="x" data-act="close-sheet">✕</button></div>';
    h += '<form data-form="member" data-id="' + (m ? m.id : '') + '" novalidate>';
    h += '<div class="fld"><span>구분</span><div class="seg" id="mKindSeg">' +
      [['lesson', '레슨회원 (무료)'], ['personal', '개인 악보회원' + (isOwner && S.cfg ? ' (월 ' + won(S.cfg.personal_monthly) + ')' : '')]].map(function (k) {
        return '<button type="button" data-act="set-mkind" data-kind="' + k[0] + '" aria-pressed="' + (kind === k[0] ? 'true' : 'false') + '">' + k[1] + '</button>';
      }).join('') + '</div><input type="hidden" id="f-mkind" value="' + kind + '"></div>';
    h += '<label class="fld"><span>이름</span><input id="f-name" autocomplete="off" placeholder="예: 홍길동" value="' + esc(m ? m.name : '') + '"></label>';
    h += '<label class="fld"><span>연락처 (선택)</span><input id="f-phone" inputmode="tel" autocomplete="off" placeholder="010-0000-0000" value="' + esc(m ? (m.phone || '') : '') + '"></label>';
    h += '<label class="fld"><span>만료일 (선택)</span><input id="f-expires" type="date" value="' + esc(m && m.expires_at ? String(m.expires_at).slice(0, 10) : '') + '"></label>';
    h += '<label class="fld"><span>메모 (선택)</span><textarea id="f-note" placeholder="예: 악보 3곡 신청">' + esc(m ? (m.note || '') : '') + '</textarea></label>';
    h += '<p class="err" id="sheetErr"></p>';
    h += '<button class="btn wide" type="submit">' + (m ? '저장' : '회원 등록') + '</button></form>';
    if (m) {
      h += '<div class="btnrow"><button class="btn ghost" type="button" data-act="toggle-member" data-id="' + m.id + '">' + (m.status === 'paused' ? '활동으로 복귀' : '휴회로 전환') + '</button>' +
        (isOwner ? '<button class="btn danger" type="button" data-act="ask-delete-member" data-id="' + m.id + '">삭제</button>' : '') + '</div>';
      if (!isOwner) h += '<p class="fld-note" style="margin-top:8px">데이터 삭제는 메인 관리자만 할 수 있습니다. 필요 없는 회원은 휴회로 전환하세요.</p>';
    }
    return h;
  }
  function sheetRequestHtml() {
    var role = S.profile.role;
    var defType = (role === 'partner_admin' || role === 'instructor_admin') ? '협력사' : '개인';
    var own = (role === 'partner_admin' || role === 'instructor_admin') ? (findById(S.partners, S.profile.partner_id) || S.partners[0]) : null;
    var defName = own ? own.name : S.profile.name;
    var h = '<div class="sheet-h"><h2>곡 요청 등록</h2><button class="x" data-act="close-sheet">✕</button></div>';
    h += '<form data-form="request" novalidate>';
    h += '<label class="fld"><span>곡 제목</span><input id="f-title" autocomplete="off" placeholder="예: Hotel California"></label>';
    h += '<label class="fld"><span>아티스트 (선택)</span><input id="f-artist" autocomplete="off" placeholder="예: Eagles"></label>';
    h += '<label class="fld"><span>유튜브 URL (선택)</span><input id="f-url" inputmode="url" autocomplete="off" placeholder="https://youtu.be/..."></label>';
    h += '<div class="fld"><span>요청 구분</span><div class="seg" id="rTypeSeg">' + REQ_TYPES.map(function (t) {
      return '<button type="button" data-act="set-rtype" data-kind="' + t + '" aria-pressed="' + (defType === t ? 'true' : 'false') + '">' + t + '</button>';
    }).join('') + '</div><input type="hidden" id="f-rtype" value="' + defType + '"></div>';
    h += '<label class="fld"><span>요청자 이름</span><input id="f-rname" autocomplete="off" value="' + esc(defName) + '"></label>';
    h += '<label class="fld"><span>메모 (선택)</span><textarea id="f-note" placeholder="예: 인트로 필인 포함"></textarea></label>';
    h += '<p class="hint">제목에 <b>(예시)</b>·<b>(테스트)</b>가 들어가면 자동 채보 대상에서 제외됩니다.</p>';
    h += '<p class="err" id="sheetErr"></p>';
    h += '<button class="btn wide" type="submit">요청 등록</button></form>';
    return h;
  }
  function sheetConfirmHtml() {
    var s = S.sheet;
    return '<div class="sheet-h"><h2>' + esc(s.title || '확인') + '</h2><button class="x" data-act="close-sheet" aria-label="닫기">✕</button></div>' +
      '<p class="sh-sub">' + (s.msg || '') + '</p>' +
      '<div class="btnrow"><button class="btn ghost" data-act="close-sheet">취소</button>' +
      '<button class="btn danger" data-act="confirm-yes" data-kind="' + esc(s.kind || '') + '" data-id="' + esc(s.id || '') + '">' + esc(s.okLabel || '확인') + '</button></div>';
  }
  function failSheet(msg) { setText('sheetErr', msg); }

  /* ═════════════════════════ 액션: 폼 제출 ═════════════════════════ */
  async function submitLogin() {
    var email = val('f-email').trim(), pass = val('f-pass');
    if (!email || !pass) { setText('loginErr', '이메일과 비밀번호를 모두 입력하세요.'); return; }
    setText('loginErr', '로그인 중…');
    var r = await DB.sb.auth.signInWithPassword({ email: email, password: pass });
    if (r.error) {
      var em = String(r.error.message || '');
      if (r.error.status === 0 || /Failed to fetch|NetworkError|fetch failed/i.test(em)) S.loginError = '서버에 연결하지 못했습니다. 네트워크 연결을 확인해 주세요.';
      else if (/invalid api key|no api key|Invalid API key/i.test(em)) S.loginError = 'Supabase 공개 키가 올바르지 않습니다. 설정에서 Project URL과 공개 키를 확인해 주세요.';
      else S.loginError = '이메일 또는 비밀번호가 맞지 않습니다.';
      render(); return;
    }
    S.loginError = '';
    await enterSupaSession(r.data.session);
  }
  async function submitRates() {
    var data = readRateForm();
    var res = await opSaveCfg(data);
    if (res.error) return toast('저장 실패: ' + res.error);
    S.sheet = null;
    toast('요금 기준을 저장했습니다.');
  }
  async function submitSupa() {
    var url = val('f-supa-url').trim().replace(/\/+$/, '');
    var key = val('f-supa-key').trim();
    function fail(m) { var el = document.getElementById('supaErr'); if (el) el.textContent = m; }
    if (!/^https:\/\/[^\s\/]+(\.[^\s\/]+)+$/i.test(url)) return fail('Project URL은 https:// 로 시작하는 주소여야 합니다. 예: https://xxxx.supabase.co');
    if (!key) return fail('공개 키(anon 또는 sb_publishable_…)를 입력하세요.');
    if (isServiceRoleKey(key)) return fail('service_role·sb_secret_ 키는 사용할 수 없습니다. 공개 키(anon 또는 sb_publishable_…)만 입력하세요.');
    fail('연결 확인 중…');
    try {
      var res = await fetch(url + '/auth/v1/settings', { headers: { apikey: key } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
    } catch (e) {
      return fail('연결 확인에 실패했습니다. URL·공개 키·네트워크를 확인하세요. (' + (e && e.message ? e.message : e) + ')');
    }
    try { localStorage.setItem(LS.SUPA, JSON.stringify({ url: url, anonKey: key })); localStorage.removeItem(LS.FORCE_DEMO); } catch (e) {}
    location.reload();
  }
  async function submitPartner(form) {
    var mode = form.dataset.mode, id = form.dataset.id || null;
    if (mode === 'memo') {
      if (S.profile.role !== 'owner' && S.profile.role !== 'sub_admin') return failSheet('권한이 없습니다.');
      var res0 = await opSavePartner({ memo: val('f-memo').trim() }, id);
      if (res0.error) return failSheet(res0.error);
      S.sheet = null; renderSheet(); toast('연락 메모를 저장했습니다.'); return;
    }
    if (S.profile.role !== 'owner') return failSheet('권한이 없습니다.');
    var kind = val('f-kind') || 'club';
    var name = val('f-name').trim();
    if (!name) return failSheet('이름을 입력하세요.');
    var data = { name: name, type: kind, manager_name: val('f-manager').trim(), phone: val('f-phone').trim(), memo: val('f-memo').trim() };
    var res = await opSavePartner(data, id);
    if (res.error) return failSheet(res.error);
    closeSheet();
    toast(mode === 'edit' ? '협력사 정보를 수정했습니다.' : (kind === 'instructor' ? '제휴 강사를 추가했습니다. 제자를 등록해 보세요.' : '협력사를 추가했습니다. 회원을 등록해 보세요.'));
  }
  async function submitPMember(form) {
    var id = form.dataset.id || null, partnerId = form.dataset.partner;
    var p = findById(S.partners, partnerId);
    if (!p) return failSheet('협력사를 찾을 수 없습니다.');
    var memberWord = p.type === 'instructor' ? '제자' : '회원';
    var name = val('f-name').trim();
    if (!name) return failSheet(memberWord + ' 이름을 입력하세요.');
    var last4 = val('f-last4').replace(/[^0-9]/g, '').slice(0, 4);
    var data = { partner_id: partnerId, name: name, phone_last4: last4, note: val('f-note').trim() };
    if (p.type === 'instructor') {
      var fee = Number(val('f-fee').replace(/[^0-9]/g, ''));
      if (!isFinite(fee) || fee < 0) fee = 0;
      data.fee = Math.round(fee);
    } else { data.fee = 0; }
    var res = await opSavePmember(data, id);
    if (res.error) return failSheet(res.error);
    closeSheet();
    toast(id ? '저장했습니다.' : (p.type === 'instructor' ? '제자를 등록했습니다.' : '회원을 등록했습니다.'));
  }
  async function submitMember(form) {
    var id = form.dataset.id || null;
    var name = val('f-name').trim();
    if (!name) return failSheet('이름을 입력하세요.');
    var exp = val('f-expires') || null;
    var data = { name: name, phone: val('f-phone').trim(), kind: val('f-mkind') || 'personal', expires_at: exp, note: val('f-note').trim() };
    var res = await opSaveMember(data, id);
    if (res.error) return failSheet(res.error);
    closeSheet();
    toast(id ? '저장했습니다.' : '회원을 등록했습니다.');
  }
  async function submitRequest(form) {
    var title = val('f-title').trim();
    if (!title) return failSheet('곡 제목을 입력하세요.');
    var url = val('f-url').trim();
    if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url.replace(/^\/+/, '');
    var data = {
      title: title, artist: val('f-artist').trim(), youtube_url: url,
      requester_type: val('f-rtype') || '개인', requester_name: val('f-rname').trim() || S.profile.name,
      priority: 'normal', status: 'waiting', note: val('f-note').trim()
    };
    var res = await opSaveRequest(data);
    if (res.error) return failSheet(res.error);
    closeSheet();
    var excl = /\((예시|테스트)\)|（(예시|테스트)）/.test(title);
    toast(excl ? '요청을 등록했습니다. (예시)·(테스트) 곡은 자동 채보에서 제외됩니다.' : '곡 요청을 등록했습니다.');
  }

  /* ═════════════════════════ 액션: 클릭 ═════════════════════════ */
  function applyKindUI(kind) {
    var hid = document.getElementById('f-kind'); if (hid) hid.value = kind;
    var seg = document.getElementById('pKindSeg');
    if (seg) Array.prototype.forEach.call(seg.querySelectorAll('button'), function (b) { b.setAttribute('aria-pressed', b.dataset.kind === kind ? 'true' : 'false'); });
    var nm = document.getElementById('kindNameLbl'); if (nm) nm.textContent = kind === 'instructor' ? '이름 (상호)' : '이름';
    var hl = document.getElementById('kindHeadLbl'); if (hl) hl.textContent = headPrefix(kind) + ' 이름';
    var hint = document.getElementById('kindHint'); if (hint) hint.hidden = kind !== 'instructor';
  }

  document.addEventListener('click', async function (e) {
    var el = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    var act = el.getAttribute('data-act');
    var id = el.getAttribute('data-id');
    var role = S.profile ? S.profile.role : '';

    try {
      if (act === 'nav-back') { navBack(); return; }
      if (act === 'open-role') { if (S.mode !== 'demo') return; openSheet({ type: 'role' }); return; }
      if (act === 'close-sheet') { closeSheet(); return; }
      if (act === 'switch-role') {
        var nr = el.getAttribute('data-role');
        if (S.mode !== 'demo' || !ROLE_META[nr]) return;
        try { localStorage.setItem(LS.ROLE, nr); } catch (err) {}
        S.sheet = null; S.detailPartnerId = null; S.tab = TABS_BY_ROLE[nr][0]; S.filter = 'all';
        S.roomMonth = S.month; S.roomDate = ymd(new Date()); S.roomFilter = 'all';
        S.roomScope = 'hq'; S.proomDate = ymd(new Date()); S.proomFilter = 'all';
        loadDemoIntoState();
        NAV.replaceNext = true; // 역할 선택 시트 자리를 새 역할 화면으로 바꿔, 뒤로가기 = 이전 역할 화면
        render();
        window.scrollTo(0, 0);
        toast(ROLE_META[nr].full + ' 역할로 전환했습니다.');
        return;
      }
      if (act === 'tab') {
        var t = el.getAttribute('data-tab');
        S.tab = t; S.detailPartnerId = null; S.sheet = null;
        NAV.pushNext = true;
        render(); window.scrollTo(0, 0); return;
      }
      if (act === 'open-partner') { S.detailPartnerId = id; render(); window.scrollTo(0, 0); return; }
      if (act === 'close-detail') { navBack(function () { S.detailPartnerId = null; render(); window.scrollTo(0, 0); }); return; }
      if (act === 'filter') { S.filter = el.getAttribute('data-f'); render(); return; }

      if (act === 'add-partner') { if (role !== 'owner') return; openSheet({ type: 'partner', mode: 'add', kind: 'club' }); return; }
      if (act === 'edit-partner') {
        if (role !== 'owner') return;
        var pe = findById(S.partners, id); if (!pe) return;
        openSheet({ type: 'partner', mode: 'edit', id: id, kind: pe.type }); return;
      }
      if (act === 'edit-memo') {
        if (role !== 'owner' && role !== 'sub_admin') return;
        openSheet({ type: 'partner', mode: 'memo', id: id }); return;
      }
      if (act === 'ask-delete-partner') {
        if (role !== 'owner') return;
        var pd = findById(S.partners, id); if (!pd) return;
        var cnt = S.pms.filter(function (m) { return m.partner_id === id; }).length;
        openSheet({ type: 'confirm', kind: 'delete-partner', id: id, title: '협력사 삭제', okLabel: '삭제',
          msg: '<b>' + esc(pd.name) + '</b> 협력사와 소속 회원 ' + cnt + '명, 이번 달 청구 내역을 모두 삭제합니다. 되돌릴 수 없습니다.' });
        return;
      }
      if (act === 'add-pmember') { openSheet({ type: 'pmember', partnerId: el.getAttribute('data-partner') }); return; }
      if (act === 'edit-pmember') { openSheet({ type: 'pmember', id: id }); return; }
      if (act === 'toggle-pmember') {
        var pm = findById(S.pms, id); if (!pm) return;
        var next = pm.status === 'paused' ? 'active' : 'paused';
        S.sheet = null;
        var res = await opSavePmember({ status: next }, id);
        if (res.error) return toast('변경 실패: ' + res.error);
        toast(next === 'paused' ? '‘' + pm.name + '’ 님을 휴회로 전환했습니다.' : '‘' + pm.name + '’ 님을 활동으로 복귀시켰습니다.');
        return;
      }
      if (act === 'ask-delete-pmember') {
        if (role !== 'owner') return;
        var pmd = findById(S.pms, id); if (!pmd) return;
        openSheet({ type: 'confirm', kind: 'delete-pmember', id: id, title: '회원 삭제', okLabel: '삭제',
          msg: '‘<b>' + esc(pmd.name) + '</b>’ 님을 명단에서 완전히 삭제합니다. 되돌릴 수 없습니다.' });
        return;
      }
      if (act === 'add-member') { if (role !== 'owner' && role !== 'sub_admin') return; openSheet({ type: 'member', kind: 'personal' }); return; }
      if (act === 'edit-member') { if (role !== 'owner' && role !== 'sub_admin') return; openSheet({ type: 'member', id: id }); return; }
      if (act === 'toggle-member') {
        if (role !== 'owner' && role !== 'sub_admin') return;
        var mm = findById(S.members, id); if (!mm) return;
        var nextM = mm.status === 'paused' ? 'active' : 'paused';
        S.sheet = null;
        var resM = await opSaveMember({ status: nextM }, id);
        if (resM.error) return toast('변경 실패: ' + resM.error);
        toast(nextM === 'paused' ? '‘' + mm.name + '’ 님을 휴회로 전환했습니다.' : '‘' + mm.name + '’ 님을 활동으로 복귀시켰습니다.');
        return;
      }
      if (act === 'ask-delete-member') {
        if (role !== 'owner') return;
        var mmd = findById(S.members, id); if (!mmd) return;
        openSheet({ type: 'confirm', kind: 'delete-member', id: id, title: '회원 삭제', okLabel: '삭제',
          msg: '‘<b>' + esc(mmd.name) + '</b>’ 님을 명단에서 완전히 삭제합니다. 되돌릴 수 없습니다.' });
        return;
      }
      if (act === 'confirm-yes') {
        var k = el.getAttribute('data-kind'), cid = el.getAttribute('data-id');
        if (k === 'reset-demo') { try { localStorage.removeItem(LS.DEMO); } catch (err) {} location.reload(); return; }
        if (k === 'delete-proom') {
          var dpr = findById(S.rooms, cid);
          if (!dpr || !canManageRooms(dpr.partner_id || null)) return;
          S.sheet = null;
          var rpr = await opDeleteRoom(cid);
          if (rpr.error) return toast('삭제 실패: ' + rpr.error);
          toast('연습실 방을 삭제했습니다.'); return;
        }
        if (k === 'delete-pbooking') {
          var dpb = findBookingById(cid);
          if (!dpb || !canManageRooms(dpb.partner_id || null)) return;
          S.sheet = null;
          var rpb = await opDeleteBooking(cid);
          if (rpb.error) return toast('삭제 실패: ' + rpb.error);
          toast('연습생 예약을 삭제했습니다.'); return;
        }
        if (role !== 'owner') return;
        if (k === 'delete-partner') {
          S.sheet = null;
          if (S.detailPartnerId === cid) S.detailPartnerId = null;
          var r1 = await opDeletePartner(cid);
          if (r1.error) return toast('삭제 실패: ' + r1.error);
          toast('협력사를 삭제했습니다.'); return;
        }
        if (k === 'delete-pmember') {
          S.sheet = null;
          var r2 = await opDeletePmember(cid);
          if (r2.error) return toast('삭제 실패: ' + r2.error);
          toast('회원을 삭제했습니다.'); return;
        }
        if (k === 'delete-member') {
          S.sheet = null;
          var r3 = await opDeleteMember(cid);
          if (r3.error) return toast('삭제 실패: ' + r3.error);
          toast('회원을 삭제했습니다.'); return;
        }
        if (k === 'delete-booking') {
          S.sheet = null;
          var r4 = await opDeleteBooking(cid);
          if (r4.error) return toast('삭제 실패: ' + r4.error);
          toast('예약을 삭제했습니다.'); return;
        }
        return;
      }
      if (act === 'ask-reset-demo') {
        if (role !== 'owner' || S.mode !== 'demo') return;
        openSheet({ type: 'confirm', kind: 'reset-demo', id: '', title: '체험 데이터 초기화', okLabel: '초기화',
          msg: '체험(데모) 데이터를 처음 상태로 되돌립니다. 추가·수정한 내용이 모두 사라집니다.' });
        return;
      }
      if (act === 'pay') {
        var bill = findBill(el.getAttribute('data-key'));
        if (!bill) return;
        var op = el.getAttribute('data-op');
        if (op === 'request' && role === 'owner') return;
        if ((op === 'confirm' || op === 'unconfirm') && role !== 'owner') return;
        var pr = await opPayment(bill, op);
        if (pr.error) return toast('처리 실패: ' + pr.error);
        toast(op === 'request' ? '입금 확인 요청을 보냈습니다.' : (op === 'confirm' ? '입금을 확정했습니다.' : '입금 확정을 취소했습니다.'));
        return;
      }
      if (act === 'add-request') { openSheet({ type: 'request' }); return; }
      /* ── 4층 연습실 ── */
      if (act === 'room-month') {
        var rDelta = el.getAttribute('data-delta');
        S.roomMonth = (rDelta === '0') ? S.month : monthAdd(S.roomMonth || S.month, Number(rDelta) || 0);
        S.sheet = null; render(); return;
      }
      if (act === 'room-date') {
        var rdd = el.getAttribute('data-delta');
        S.roomDate = (rdd === '0') ? ymd(new Date()) : shiftDate(S.roomDate || ymd(new Date()), Number(rdd) || 0);
        render(); return;
      }
      if (act === 'room-filter') { S.roomFilter = el.getAttribute('data-f') || 'all'; render(); return; }
      if (act === 'add-booking') { openSheet({ type: 'booking', id: null }); return; }
      if (act === 'edit-booking') { openSheet({ type: 'booking', id: id }); return; }
      if (act === 'ask-delete-booking') {
        if (role !== 'owner') return;
        var bkd = null;
        (S.roomBookings || []).forEach(function (x) { if (x.id === id) bkd = x; });
        if (!bkd) return;
        openSheet({ type: 'confirm', kind: 'delete-booking', id: id, title: '예약 삭제', okLabel: '삭제',
          msg: '<b>' + esc(String(bkd.booking_date).slice(0, 10)) + ' ' + minLabel(bkd.start_min) + '~' + minLabel(bkd.end_min) + '</b> ' + esc(bkd.booker_name || '') + ' 예약을 삭제합니다. 되돌릴 수 없습니다.' });
        return;
      }
      if (act === 'booking-preset') { applyBookingPreset(el.getAttribute('data-preset')); return; }
      if (act === 'add-roommember') {
        if (role !== 'owner') return;
        if (S.mode === 'supa' && S.roomMissing) return toast('4층 연습실 DB(migration_practice_room.sql) 실행 후 사용할 수 있습니다.');
        openSheet({ type: 'roommember', id: null }); return;
      }
      if (act === 'edit-roommember') {
        if (role !== 'owner') return;
        openSheet({ type: 'roommember', id: id }); return;
      }
      if (act === 'room-pay') {
        if (role !== 'owner') return;
        var rMem = findById(S.members, id);
        if (!rMem) return;
        if (S.mode === 'supa' && S.roomMissing) return toast('4층 연습실 DB(migration_practice_room.sql) 실행 후 사용할 수 있습니다.');
        var rMonth = el.getAttribute('data-month') || S.roomMonth || S.month;
        var rTo = el.getAttribute('data-to') === 'paid' ? 'paid' : 'unpaid';
        var rPay = await opRoomPay(rMem, rMonth, rTo);
        if (rPay.error) return toast('처리 실패: ' + rPay.error);
        toast(rTo === 'paid'
          ? '‘' + rMem.name + '’ 님 ' + fmtMonth(rMonth) + ' 회비를 완납 처리했습니다 · 악보 권한 활성.'
          : '‘' + rMem.name + '’ 님 ' + fmtMonth(rMonth) + ' 회비를 미납으로 되돌렸습니다 · 악보 권한 중지.');
        return;
      }
      /* ── 협력사별 연습실 방·연습생 예약 ── */
      if (act === 'room-scope') {
        S.roomScope = el.getAttribute('data-scope') || 'hq';
        S.sheet = null; S.proomFilter = 'all';
        render(); window.scrollTo(0, 0); return;
      }
      if (act === 'proom-date') {
        var pdd = el.getAttribute('data-delta');
        S.proomDate = (pdd === '0') ? ymd(new Date()) : shiftDate(S.proomDate || ymd(new Date()), Number(pdd) || 0);
        render(); return;
      }
      if (act === 'proom-filter') { S.proomFilter = el.getAttribute('data-f') || 'all'; render(); return; }
      if (act === 'add-proom') { openSheet({ type: 'proom', id: null, partnerId: el.getAttribute('data-partner') || null }); return; }
      if (act === 'edit-proom') {
        var prm = findById(S.rooms, id); if (!prm) return;
        if (!canManageRooms(prm.partner_id || null)) return;
        openSheet({ type: 'proom', id: id }); return;
      }
      if (act === 'toggle-proom') {
        var trm = findById(S.rooms, id); if (!trm) return;
        if (!canManageRooms(trm.partner_id || null)) return;
        var nextActive = trm.is_active === false;
        var tres = await opSaveRoom({ is_active: nextActive }, id);
        if (tres.error) return toast('변경 실패: ' + tres.error);
        toast(nextActive ? '‘' + trm.name + '’ 방을 활성화했습니다.' : '‘' + trm.name + '’ 방을 비활성화했습니다.');
        return;
      }
      if (act === 'ask-delete-proom') {
        var drm = findById(S.rooms, id); if (!drm || !canManageRooms(drm.partner_id || null)) return;
        var rBookCnt = (S.roomBookings || []).filter(function (b) { return bookingRoomKey(b) === drm.id; }).length;
        openSheet({ type: 'confirm', kind: 'delete-proom', id: id, title: '연습실 방 삭제', okLabel: '삭제',
          msg: '<b>' + esc(drm.name) + '</b> 방' + (rBookCnt ? '과 이 방의 예약 ' + rBookCnt + '건' : '') + '을 삭제합니다. 되돌릴 수 없습니다.' });
        return;
      }
      if (act === 'set-rmtype') {
        var rtk = el.getAttribute('data-kind') || '개인';
        var rth = document.getElementById('f-rmtype'); if (rth) rth.value = rtk;
        var rsg = el.closest('.seg');
        if (rsg) Array.prototype.forEach.call(rsg.querySelectorAll('button'), function (b) { b.setAttribute('aria-pressed', b === el ? 'true' : 'false'); });
        return;
      }
      if (act === 'add-pbooking') { openSheet({ type: 'pbooking', id: null, partnerId: el.getAttribute('data-partner') || null }); return; }
      if (act === 'edit-pbooking') {
        var epb = findBookingById(id); if (!epb) return;
        if (!canManageRooms(epb.partner_id || null)) return;
        openSheet({ type: 'pbooking', id: id }); return;
      }
      if (act === 'ask-delete-pbooking') {
        var pbd = findBookingById(id); if (!pbd || !canManageRooms(pbd.partner_id || null)) return;
        openSheet({ type: 'confirm', kind: 'delete-pbooking', id: id, title: '연습생 예약 삭제', okLabel: '삭제',
          msg: '<b>' + esc(String(pbd.booking_date).slice(0, 10)) + ' ' + minLabel(pbd.start_min) + '~' + minLabel(pbd.end_min) + '</b> ' + esc(pbd.booker_name || '') + ' 예약을 삭제합니다. 되돌릴 수 없습니다.' });
        return;
      }
      if (act === 'req-status') {
        if (role !== 'owner' && role !== 'sub_admin') return;
        var st = el.getAttribute('data-status');
        var rr = await opUpdateRequest(id, { status: st });
        if (rr.error) return toast('변경 실패: ' + rr.error);
        toast('상태를 ' + (REQ_STATUS[st] || st) + '(으)로 바꿨습니다.');
        return;
      }
      if (act === 'req-priority') {
        if (role !== 'owner' && role !== 'sub_admin') return;
        var rq = null;
        S.requests.forEach(function (x) { if (x.id === id) rq = x; });
        if (!rq) return;
        var np = rq.priority === 'high' ? 'normal' : 'high';
        var rp = await opUpdateRequest(id, { priority: np });
        if (rp.error) return toast('변경 실패: ' + rp.error);
        toast('우선순위를 ' + PRIORITY_LABEL[np] + '(으)로 바꿨습니다.');
        return;
      }
      if (act === 'set-kind') { applyKindUI(el.getAttribute('data-kind')); return; }
      if (act === 'set-mkind' || act === 'set-rtype') {
        var hidId = act === 'set-mkind' ? 'f-mkind' : 'f-rtype';
        var kk = el.getAttribute('data-kind');
        var hid = document.getElementById(hidId); if (hid) hid.value = kk;
        var sg = el.closest('.seg');
        if (sg) Array.prototype.forEach.call(sg.querySelectorAll('button'), function (b) { b.setAttribute('aria-pressed', b === el ? 'true' : 'false'); });
        return;
      }
      if (act === 'quick-fee') {
        var inp = document.getElementById('f-fee'); if (inp) inp.value = el.getAttribute('data-fee');
        var qw = el.closest('.quickfees');
        if (qw) Array.prototype.forEach.call(qw.querySelectorAll('button'), function (b) { b.setAttribute('aria-pressed', b === el ? 'true' : 'false'); });
        updateFeePreview();
        return;
      }
      if (act === 'logout') {
        try { if (DB.sb) await DB.sb.auth.signOut(); } catch (err) {}
        S.profile = null; S.loginError = ''; S.detailPartnerId = null; S.sheet = null;
        render(); return;
      }
      if (act === 'disconnect-supa') {
        // 연결 해제 → 데모 모드로. config.js 기본 연결이 있으면 '체험(데모) 모드로 보기' 표시를 남겨 두어
        // 새로고침 후에도 데모로 열리게 합니다.
        try { localStorage.removeItem(LS.SUPA); } catch (err) {}
        if (globalSupaCfg()) { try { localStorage.setItem(LS.FORCE_DEMO, '1'); } catch (err) {} }
        location.reload(); return;
      }
      if (act === 'exit-demo' || act === 'exit-demo-top') {
        try { localStorage.removeItem(LS.FORCE_DEMO); } catch (err) {}
        // ?demo=1 로 열었던 주소라면 쿼리를 떼고 실전(로그인) 모드로 새로 엽니다.
        try {
          var dq = new URLSearchParams(location.search || '');
          if (dq.has('demo')) {
            dq.delete('demo');
            var ds = dq.toString();
            location.href = location.pathname + (ds ? '?' + ds : '') + (location.hash || ''); return;
          }
        } catch (err) {}
        location.reload(); return;
      }
      if (act === 'retry-boot') { S.ready = false; render(); boot(); return; }
    } catch (err) {
      console.error(err);
      toast('처리 중 오류: ' + (err && err.message ? err.message : err));
    }
  });

  document.addEventListener('submit', async function (e) {
    var form = e.target.closest ? e.target.closest('form[data-form]') : null;
    if (!form) return;
    e.preventDefault();
    var kind = form.getAttribute('data-form');
    try {
      if (kind === 'login') await submitLogin();
      else if (kind === 'rates') await submitRates();
      else if (kind === 'supa') await submitSupa();
      else if (kind === 'partner') await submitPartner(form);
      else if (kind === 'pmember') await submitPMember(form);
      else if (kind === 'member') await submitMember(form);
      else if (kind === 'booking') await submitBooking(form);
      else if (kind === 'roommember') await submitRoomMember(form);
      else if (kind === 'proom') await submitProom(form);
      else if (kind === 'pbooking') await submitPBooking(form);
      else if (kind === 'request') await submitRequest(form);
    } catch (err) {
      console.error(err);
      var el = document.getElementById('sheetErr') || document.getElementById('loginErr') || document.getElementById('supaErr');
      if (el) el.textContent = '오류: ' + (err && err.message ? err.message : err);
      else toast('오류: ' + (err && err.message ? err.message : err));
    }
  });

  document.addEventListener('input', function (e) {
    var t = e.target; if (!t) return;
    if (t.closest && t.closest('#rateForm')) updateRateExamples();
    if (t.id === 'f-fee') {
      updateFeePreview();
      var q = document.querySelector('.quickfees');
      var v = Number(String(t.value || '').replace(/[^0-9]/g, ''));
      if (q) Array.prototype.forEach.call(q.querySelectorAll('button'), function (b) { b.setAttribute('aria-pressed', Number(b.getAttribute('data-fee')) === v ? 'true' : 'false'); });
    }
    if (t.id === 'f-bamount') updateBookingPreview();
  });

  document.addEventListener('change', function (e) {
    var t = e.target; if (!t) return;
    if (t.id === 'roomDate') { if (t.value) { S.roomDate = t.value; render(); } return; }
    if (t.id === 'proomDate') { if (t.value) { S.proomDate = t.value; render(); } return; }
    if (t.id === 'f-bmember') { applyBookingMemberChoice(t.value || ''); return; }
    if (t.id === 'f-bstart' || t.id === 'f-bend') {
      var sEl = document.getElementById('f-bstart'), eEl = document.getElementById('f-bend');
      if (sEl && eEl && Number(eEl.value) <= Number(sEl.value)) eEl.value = String(Math.min(1380, Number(sEl.value) + 90));
      updateBookingPreview(); return;
    }
    if (t.id === 'f-pbstart' || t.id === 'f-pbend') {
      var psEl = document.getElementById('f-pbstart'), peEl = document.getElementById('f-pbend');
      if (psEl && peEl && Number(peEl.value) <= Number(psEl.value)) peEl.value = String(Math.min(1380, Number(psEl.value) + 60));
      return;
    }
    if (t.id === 'f-bpay' || t.id === 'f-bamount') updateBookingPreview();
  });

  window.addEventListener('unhandledrejection', function (e) { console.error('[JDrum-admin] unhandled', e.reason); });

  /* 시작 */
  boot();
})();

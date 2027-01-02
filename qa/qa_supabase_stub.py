#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Supabase 모드(실제 로그인 + RLS 형태 데이터) 검증 — 네트워크 없이 CDN 스크립트를 스텁으로 대체.

검증:
  · 로그인 화면 렌더 · 잘못된 비밀번호 오류
  · owner 로그인 → 요약 612,000원 · 설정(요금 기준·감사 로그 2건) · 제휴 강사 상세
  · sub_admin 로그인 → 요약/설정 없음 · 금액 없는 협력사 목록 · 입금 확인 요청 버튼
  · partner_admin 로그인 → 자기 곳만 · 32,000원 입금 완료
  · instructor_admin 로그인 → 제자 6명 · 정산 500,000/750,000 · 무료 포함 배지
  · 권한 없는 계정 → '관리자 권한이 없습니다' · 로그아웃
"""
import json, os, pathlib, re, sys, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path('/workspace/work/jdrum-admin-web')
PORT = 8768

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
class Srv(socketserver.TCPServer):
    allow_reuse_address = True
threading.Thread(target=lambda: Srv(('127.0.0.1', PORT), functools.partial(Quiet, directory=str(ROOT))).serve_forever(), daemon=True).start()

STUB = r"""
(function(){
  var __n = new Date();
  var __today = __n.getFullYear() + '-' + String(__n.getMonth()+1).padStart(2,'0') + '-' + String(__n.getDate()).padStart(2,'0');
  var DB = {
    partners: [
      { id:'p-club', name:'리듬 드럼동호회', type:'club', manager_name:'김하모', phone:'010-0000-0001', memo:'합주', active:true, created_at:'2027-01-01T01:00:00Z' },
      { id:'p-acad', name:'스틱 음악학원', type:'academy', manager_name:'박원장', phone:'010-0000-0002', memo:'', active:true, created_at:'2027-01-01T01:05:00Z' },
      { id:'p-inst', name:'원스틱 드럼레슨', type:'instructor', manager_name:'이스틱', phone:'010-0000-0003', memo:'', active:true, created_at:'2027-01-01T01:10:00Z' }
    ],
    partner_members: [],
    members: [
      { id:'m-p1', name:'개인회원 01', phone:'010-0000-0101', kind:'personal', status:'active', expires_at:null, note:'', created_at:'2027-01-01T01:00:00Z' },
      { id:'m-p2', name:'개인회원 02', phone:'010-0000-0102', kind:'personal', status:'active', expires_at:null, note:'', created_at:'2027-01-01T01:01:00Z' },
      { id:'m-p3', name:'개인회원 03', phone:'010-0000-0103', kind:'personal', status:'active', expires_at:null, note:'', created_at:'2027-01-01T01:02:00Z' },
      { id:'m-p4', name:'개인회원 04', phone:'010-0000-0104', kind:'personal', status:'active', expires_at:null, note:'', created_at:'2027-01-01T01:03:00Z' },
      { id:'m-l1', name:'레슨회원 01', phone:'010-0000-0201', kind:'lesson', status:'active', expires_at:null, note:'', created_at:'2027-01-01T01:04:00Z' },
      { id:'m-r1', name:'연습실회원 01', phone:'010-0000-0301', kind:'lesson', status:'active', expires_at:null, note:'4층 연습실 월회원', created_at:'2027-01-01T01:05:00Z', is_room_member:true, room_fee:100000, room_start_date:'2027-01-01', room_end_date:'2027-01-31' },
      { id:'m-r2', name:'연습실회원 02', phone:'010-0000-0302', kind:'lesson', status:'active', expires_at:null, note:'4층 연습실 월회원', created_at:'2027-01-01T01:06:00Z', is_room_member:true, room_fee:100000, room_start_date:'2027-01-01', room_end_date:'2027-01-31' },
      { id:'m-r3', name:'연습실회원 03', phone:'010-0000-0303', kind:'lesson', status:'active', expires_at:null, note:'4층 연습실 월회원', created_at:'2027-01-01T01:07:00Z', is_room_member:true, room_fee:100000, room_start_date:'2027-01-01', room_end_date:'2027-01-31' },
      { id:'m-r4', name:'연습실회원 04', phone:'010-0000-0304', kind:'lesson', status:'active', expires_at:null, note:'4층 연습실 월회원', created_at:'2027-01-01T01:08:00Z', is_room_member:true, room_fee:100000, room_start_date:'2027-01-01', room_end_date:'2027-01-31' },
      { id:'m-r5', name:'연습실회원 05', phone:'010-0000-0305', kind:'lesson', status:'active', expires_at:null, note:'4층 연습실 월회원', created_at:'2027-01-01T01:09:00Z', is_room_member:true, room_fee:100000, room_start_date:'2026-12-01', room_end_date:'2026-12-31' },
      { id:'m-r6', name:'연습실회원 06', phone:'010-0000-0306', kind:'lesson', status:'active', expires_at:null, note:'4층 연습실 월회원', created_at:'2027-01-01T01:10:00Z', is_room_member:true, room_fee:100000, room_start_date:'2027-01-01', room_end_date:'2027-01-31' }
    ],
    practice_room_payments: [
      { id:'prp-1', member_id:'m-r1', month:'2027-01', amount:100000, status:'paid', paid_at:'2027-01-01T03:00:00Z', confirmed_by:'테스트 메인' },
      { id:'prp-2', member_id:'m-r2', month:'2027-01', amount:100000, status:'paid', paid_at:'2027-01-01T03:00:00Z', confirmed_by:'테스트 메인' },
      { id:'prp-3', member_id:'m-r3', month:'2027-01', amount:100000, status:'paid', paid_at:'2027-01-01T03:00:00Z', confirmed_by:'테스트 메인' },
      { id:'prp-4', member_id:'m-r4', month:'2027-01', amount:100000, status:'paid', paid_at:'2027-01-01T03:00:00Z', confirmed_by:'테스트 메인' },
      { id:'prp-5', member_id:'m-r5', month:'2027-01', amount:100000, status:'unpaid', paid_at:null, confirmed_by:'' },
      { id:'prp-6', member_id:'m-r6', month:'2027-01', amount:100000, status:'unpaid', paid_at:null, confirmed_by:'' }
    ],
    practice_room_bookings: [
      { id:'prb-1', booking_date:__today, start_min:840, end_min:960, room:'r1', room_id:'hq-1', partner_id:null, member_id:'m-r5', booker_name:'연습실회원 05', phone:'010-0000-0305', amount:0, pay_status:'member', pay_method:'월회원', status:'reserved', memo:'', created_at:'2027-01-01T05:00:00Z' },
      { id:'prb-2', booking_date:__today, start_min:1080, end_min:1170, room:'r2', room_id:'hq-2', partner_id:null, member_id:null, booker_name:'시간제 손님', phone:'010-0000-0401', amount:20000, pay_status:'unpaid', pay_method:'', status:'reserved', memo:'현장 결제', created_at:'2027-01-01T05:05:00Z' }
    ],
    practice_rooms: [
      { id:'hq-1', partner_id:null, name:'1번 방 (드럼)', room_type:'개인', capacity:1, equipment_note:'드럼 세트', open_time:'09:00', close_time:'22:00', is_active:true, sort_order:1, created_at:'2027-01-01T00:00:00Z' },
      { id:'hq-2', partner_id:null, name:'2번 방 (드럼)', room_type:'개인', capacity:1, equipment_note:'드럼 세트', open_time:'09:00', close_time:'22:00', is_active:true, sort_order:2, created_at:'2027-01-01T00:00:00Z' },
      { id:'hq-3', partner_id:null, name:'3번 방 (드럼)', room_type:'개인', capacity:1, equipment_note:'드럼 세트', open_time:'09:00', close_time:'22:00', is_active:true, sort_order:3, created_at:'2027-01-01T00:00:00Z' },
      { id:'hq-pad', partner_id:null, name:'패드 연습실', room_type:'개인', capacity:2, equipment_note:'전자드럼 패드', open_time:'09:00', close_time:'22:00', is_active:true, sort_order:4, created_at:'2027-01-01T00:00:00Z' },
      { id:'hq-vocal', partner_id:null, name:'보컬·색소폰 연습실', room_type:'개인', capacity:2, equipment_note:'마이크·앰프', open_time:'09:00', close_time:'22:00', is_active:true, sort_order:5, created_at:'2027-01-01T00:00:00Z' },
      { id:'room-club-1', partner_id:'p-club', name:'합주실 A', room_type:'합주', capacity:6, equipment_note:'드럼 세트·앰프', open_time:'10:00', close_time:'22:00', is_active:true, sort_order:1, created_at:'2027-01-01T00:30:00Z' },
      { id:'room-inst-1', partner_id:'p-inst', name:'개인 레슨방', room_type:'레슨', capacity:1, equipment_note:'', open_time:'10:00', close_time:'22:00', is_active:true, sort_order:1, created_at:'2027-01-01T00:30:00Z' }
    ],
    pricing_config: [{ id:1, personal_monthly:7000, club_base:30000, club_limit:15, club_extra:2000, academy_base:50000, academy_limit:30, academy_extra:2000, instructor_base:100000, instructor_rent_cap:100000, bank_notice:'' }],
    payments: [
      { id:'pay-1', month:null, target_type:'partner', target_id:'p-club', billed_amount:32000, detail:{count:16,over:1,base:30000,incl:15,extra:2000}, status:'paid', confirmed_by:'테스트 메인', confirmed_at:'2027-01-01T03:00:00Z', requested_by:'', requested_at:null, created_at:'2027-01-01T02:00:00Z' },
      { id:'pay-2', month:null, target_type:'partner', target_id:'p-acad', billed_amount:52000, detail:{count:31,over:1,base:50000,incl:30,extra:2000}, status:'unpaid', confirmed_by:'', confirmed_at:null, requested_by:'', requested_at:null, created_at:'2027-01-01T02:00:00Z' },
      { id:'pay-3', month:null, target_type:'partner', target_id:'p-inst', billed_amount:500000, detail:{count:6,sum_fee:1250000,rent:500000,instructor_pay:750000,inst_base:100000,inst_rent_cap:100000,fee_groups:[{fee:150000,n:2},{fee:200000,n:2},{fee:250000,n:1},{fee:300000,n:1}]}, status:'pending_confirm', confirmed_by:'', confirmed_at:null, requested_by:'이스틱 강사', requested_at:'2027-01-01T04:00:00Z', created_at:'2027-01-01T02:00:00Z' },
      { id:'pay-4', month:null, target_type:'member', target_id:'m-p1', billed_amount:7000, detail:{kind:'personal'}, status:'paid', confirmed_by:'테스트 메인', confirmed_at:'2027-01-01T03:00:00Z', requested_by:'', requested_at:null, created_at:'2027-01-01T02:00:00Z' },
      { id:'pay-5', month:null, target_type:'member', target_id:'m-p2', billed_amount:7000, detail:{kind:'personal'}, status:'unpaid', confirmed_by:'', confirmed_at:null, requested_by:'', requested_at:null, created_at:'2027-01-01T02:00:00Z' },
      { id:'pay-6', month:null, target_type:'member', target_id:'m-p3', billed_amount:7000, detail:{kind:'personal'}, status:'unpaid', confirmed_by:'', confirmed_at:null, requested_by:'', requested_at:null, created_at:'2027-01-01T02:00:00Z' },
      { id:'pay-7', month:null, target_type:'member', target_id:'m-p4', billed_amount:7000, detail:{kind:'personal'}, status:'unpaid', confirmed_by:'', confirmed_at:null, requested_by:'', requested_at:null, created_at:'2027-01-01T02:00:00Z' }
    ],
    score_requests: [
      { id:'sr-1', title:'Hotel California', artist:'Eagles', youtube_url:'', requester_name:'리듬 드럼동호회', requester_type:'협력사', priority:'high', status:'waiting', note:'', created_at:'2026-12-30T01:00:00Z' },
      { id:'sr-2', title:'(테스트) 데모 곡', artist:'', youtube_url:'', requester_name:'테스트', requester_type:'개인', priority:'normal', status:'waiting', note:'', created_at:'2026-12-31T01:00:00Z' }
    ],
    audit_logs: [
      { id:'al-1', actor_name:'테스트 메인', actor_role:'owner', action:'update', target_table:'pricing_config', target_id:'1', before_json:{}, after_json:{}, created_at:'2027-01-01T02:00:00Z' },
      { id:'al-2', actor_name:'테스트 메인', actor_role:'owner', action:'insert', target_table:'partner_members', target_id:'x', before_json:null, after_json:{name:'제자 06'}, created_at:'2027-01-01T02:05:00Z' }
    ],
    profiles: [
      { id:'uid-owner', name:'테스트 메인', role:'owner', partner_id:null, active:true },
      { id:'uid-sub', name:'테스트 서브', role:'sub_admin', partner_id:null, active:true },
      { id:'uid-partner', name:'김하모 회장', role:'partner_admin', partner_id:'p-club', active:true },
      { id:'uid-inst', name:'이스틱 강사', role:'instructor_admin', partner_id:'p-inst', active:true },
      { id:'uid-member', name:'일반 회원', role:'member', partner_id:null, active:true }
    ]
  };
  for (var i = 1; i <= 16; i++) DB.partner_members.push({ id:'pm-c'+i, partner_id:'p-club', name:'동호회 회원 '+i, phone_last4:'000'+i, fee:0, status:'active', note:'', created_at:'2027-01-01T01:00:00Z' });
  DB.partner_members.push({ id:'pm-c17', partner_id:'p-club', name:'동호회 회원 17', phone_last4:'0017', fee:0, status:'paused', note:'', created_at:'2027-01-01T01:00:00Z' });
  for (var j = 1; j <= 31; j++) DB.partner_members.push({ id:'pm-a'+j, partner_id:'p-acad', name:'학원 수강생 '+j, phone_last4:'100'+j, fee:0, status:'active', note:'', created_at:'2027-01-01T01:00:00Z' });
  var fees = [150000,150000,200000,200000,250000,300000];
  fees.forEach(function(f, k){ DB.partner_members.push({ id:'pm-i'+(k+1), partner_id:'p-inst', name:'제자 0'+(k+1), phone_last4:'200'+(k+1), fee:f, status:'active', note:'', created_at:'2027-01-01T01:00:00Z' }); });

  var month = '2027-01';
  DB.payments.forEach(function(p){ p.month = month; });

  var state = { session: null, cb: null, rpcCalls: [], created: 0, failMode: (function(){ try { return localStorage.getItem('__stub_failMode'); } catch(e) { return null; } })() };
  function emailOf(s){ return s && s.user ? s.user.email : ''; }
  function profileOf(){ var e = emailOf(state.session); var uid = state.session && state.session.user ? state.session.user.id : null;
    for (var i=0;i<DB.profiles.length;i++) if (DB.profiles[i].id === uid) return DB.profiles[i]; return null; }
  function roleOf(){ var p = profileOf(); return p ? p.role : null; }
  function partnerOf(){ var p = profileOf(); return p ? p.partner_id : null; }

  function exec(q){
    var t = q.name, rows = DB[t] || [];
    if (state.failMode === 'PGRST205') return { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public." + t + "' in the schema cache" } };
    var roomTbl = (t === 'practice_room_bookings' || t === 'practice_room_payments' || t === 'practice_rooms');
    if (state.failMode === 'ROOM_MISSING' && roomTbl) return { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public." + t + "' in the schema cache" } };
    var role = roleOf(), partnerId = partnerOf();
    var STAFF = (role === 'owner' || role === 'sub_admin');
    var POWNER = (role === 'partner_admin' || role === 'instructor_admin');
    if (t === 'partners' && (role === 'partner_admin' || role === 'instructor_admin')) rows = rows.filter(function(x){ return x.id === partnerId; });
    if (t === 'partner_members' && (role === 'partner_admin' || role === 'instructor_admin')) rows = rows.filter(function(x){ return x.partner_id === partnerId; });
    if (t === 'members' && !STAFF) rows = [];
    if (t === 'members' && state.failMode === 'ROOM_MISSING') rows = rows.map(function(x){ var c = Object.assign({}, x); delete c.is_room_member; delete c.room_fee; delete c.room_start_date; delete c.room_end_date; return c; });
    if (t === 'practice_room_bookings' && !STAFF) rows = rows.filter(function(x){ return POWNER && x.partner_id === partnerId; });
    if (t === 'practice_rooms' && !STAFF) rows = rows.filter(function(x){ return POWNER && x.partner_id === partnerId; });
    if (t === 'practice_room_payments' && !STAFF) rows = [];
    if (t === 'payments' && (role === 'partner_admin' || role === 'instructor_admin')) rows = rows.filter(function(x){ return x.target_type === 'partner' && x.target_id === partnerId; });
    if (t === 'pricing_config' && role !== 'owner') rows = [];
    if (t === 'audit_logs' && role !== 'owner') rows = [];
    if (t === 'profiles') rows = rows.filter(function(x){ return x.id === (state.session && state.session.user ? state.session.user.id : null) || role === 'owner'; });

    if (q.op === 'select') {
      rows = rows.filter(function(r){ return q.filters.every(function(f){ return r[f[0]] === f[1]; }); });
      if (q.orderBy) rows = rows.slice().sort(function(a,b){ var c = String(a[q.orderBy]||'').localeCompare(String(b[q.orderBy]||'')); return q.asc ? c : -c; });
      if (q.limitN) rows = rows.slice(0, q.limitN);
      if (q.single) return { data: rows[0] || null, error: null };
      return { data: JSON.parse(JSON.stringify(rows)), error: null };
    }
    if (q.op === 'update') {
      if (t === 'practice_room_payments' && role !== 'owner') return { data: null, error: { code: '42501', message: 'permission denied for table practice_room_payments' } };
      if ((t === 'practice_room_bookings' || t === 'practice_rooms') && !STAFF) {
        var uHits = rows.filter(function(r){ return q.filters.every(function(f){ return r[f[0]] === f[1]; }); });
        if (!POWNER || uHits.length === 0 || uHits.some(function(r){ return (r.partner_id || null) !== partnerId; })) return { data: null, error: { code: '42501', message: 'permission denied for table ' + t } };
        uHits.forEach(function(r){ Object.assign(r, q.payload); });
        return { data: null, error: null };
      }
      var n = 0;
      rows.forEach(function(r){ if (q.filters.every(function(f){ return r[f[0]] === f[1]; })) { Object.assign(r, q.payload); n++; } });
      return { data: null, error: null };
    }
    if (q.op === 'insert') {
      if (t === 'practice_room_payments' && role !== 'owner') return { data: null, error: { code: '42501', message: 'permission denied for table practice_room_payments' } };
      if ((t === 'practice_room_bookings' || t === 'practice_rooms') && !STAFF) {
        var arrI = Array.isArray(q.payload) ? q.payload : [q.payload];
        if (t === 'practice_room_bookings' && !POWNER) return { data: null, error: { code: '42501', message: 'permission denied for table ' + t } };
        if (!POWNER || arrI.some(function(x){ return x.partner_id !== partnerId; })) return { data: null, error: { code: '42501', message: 'permission denied for table ' + t } };
      }
      var arr = Array.isArray(q.payload) ? q.payload : [q.payload];
      arr.forEach(function(x){ var row = Object.assign({ id: 'new-'+Math.random().toString(36).slice(2), created_at: new Date().toISOString() }, x); (DB[t] = DB[t] || []).push(row); });
      return { data: null, error: null };
    }
    if (q.op === 'upsert') {
      if (t === 'practice_room_payments' && role !== 'owner') return { data: null, error: { code: '42501', message: 'permission denied for table practice_room_payments' } };
      var keys = String(q.onConflict || '').split(',').filter(Boolean);
      var rowsT = DB[t] = DB[t] || [];
      var found = null;
      if (keys.length) rowsT.forEach(function(r){ if (!found && keys.every(function(k){ return r[k] === q.payload[k]; })) found = r; });
      if (found) Object.assign(found, q.payload);
      else rowsT.push(Object.assign({ id: 'new-'+Math.random().toString(36).slice(2), created_at: new Date().toISOString() }, q.payload));
      return { data: null, error: null };
    }
    if (q.op === 'delete') {
      if (t === 'practice_room_payments' && role !== 'owner') return { data: null, error: { code: '42501', message: 'permission denied for table practice_room_payments' } };
      if ((t === 'practice_room_bookings' || t === 'practice_rooms') && !STAFF) {
        var dHits = rows.filter(function(r){ return q.filters.every(function(f){ return r[f[0]] === f[1]; }); });
        if (!POWNER || dHits.length === 0 || dHits.some(function(r){ return (r.partner_id || null) !== partnerId; })) return { data: null, error: { code: '42501', message: 'permission denied for table ' + t } };
        var delIds = dHits.map(function(r){ return r.id; });
        DB[t] = (DB[t] || []).filter(function(r){ return delIds.indexOf(r.id) < 0; });
        return { data: null, error: null };
      }
      DB[t] = (DB[t] || []).filter(function(r){ return !q.filters.every(function(f){ return r[f[0]] === f[1]; }); });
      return { data: null, error: null };
    }
    return { data: null, error: null };
  }

  function from(name){
    var q = { name:name, op:'select', filters:[], orderBy:null, asc:true, limitN:null, payload:null, single:false };
    var api = {
      select: function(){ return api; },
      eq: function(col, val){ q.filters.push([col, val]); return api; },
      order: function(col, opt){ q.orderBy = col; q.asc = !!(opt && opt.ascending); return api; },
      limit: function(n){ q.limitN = n; return api; },
      maybeSingle: function(){ q.single = true; return api; },
      update: function(p){ q.op = 'update'; q.payload = p; return api; },
      insert: function(p){ q.op = 'insert'; q.payload = p; return api; },
      upsert: function(p, opts){ q.op = 'upsert'; q.payload = p; q.onConflict = (opts && opts.onConflict) || ''; return api; },
      delete: function(){ q.op = 'delete'; return api; },
      then: function(res, rej){ setTimeout(function(){ try { res(exec(q)); } catch(e){ rej(e); } }, 0); }
    };
    return api;
  }

  var AUTH = {
    getSession: function(){ return Promise.resolve({ data: { session: state.session } }); },
    signInWithPassword: function(cred){
      if (cred.password !== 'pass1234') return Promise.resolve({ data: null, error: { message: 'Invalid login credentials' } });
      var ids = { 'owner@test.kr':'uid-owner', 'sub@test.kr':'uid-sub', 'partner@test.kr':'uid-partner', 'inst@test.kr':'uid-inst', 'member@test.kr':'uid-member' };
      var uid = ids[cred.email];
      if (!uid) return Promise.resolve({ data: null, error: { message: 'Invalid login credentials' } });
      state.session = { user: { id: uid, email: cred.email } };
      return Promise.resolve({ data: { session: state.session }, error: null });
    },
    signOut: function(){ state.session = null; setTimeout(function(){ if (state.cb) state.cb('SIGNED_OUT', null); }, 0); return Promise.resolve({ error: null }); },
    onAuthStateChange: function(cb){ state.cb = cb; }
  };

  window.supabase = {
    createClient: function(url, key){
      state.created++;
      if (!/^https:\/\//.test(url) || !key) throw new Error('bad supabase config');
      return {
        from: from,
        auth: AUTH,
        rpc: function(name, args){ state.rpcCalls.push([name, args]); return Promise.resolve({ data: null, error: null }); }
      };
    }
  };
  window.__stubState = state;
  window.__stubDB = DB;
})();
"""

results = []
def rec(scn, step, ok, detail=''):
    results.append({'scenario': scn, 'step': step, 'pass': bool(ok), 'detail': str(detail)[:600]})
    print(('PASS ' if ok else 'FAIL ') + f'[{scn}] {step}' + (f' — {str(detail)[:300]}' if detail else ''), flush=True)

errors = []
reqs = []
with sync_playwright() as p:
    b = p.chromium.launch(env={**os.environ, 'LD_LIBRARY_PATH': '/workspace/.cache/sysroot/usr/lib/x86_64-linux-gnu'})
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, locale='ko-KR')
    pg = ctx.new_page()
    pg.on('console', lambda m: errors.append('console: ' + m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    pg.on('request', lambda r: reqs.append(r.url))
    pg.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=STUB))
    pg.route('**unpkg.com/**', lambda r: r.abort())

    URL = f'http://127.0.0.1:{PORT}/index.html'
    pg.goto(URL, wait_until='load')
    pg.evaluate("() => { localStorage.clear(); localStorage.setItem('jdrum_admin_supa', JSON.stringify({ url:'https://stub.supabase.co', anonKey:'sb_publishable_stub' })); }")
    pg.reload(wait_until='load')
    pg.wait_for_timeout(400)

    # 로그인 화면
    rec('S1-로그인화면', '이메일·비밀번호 로그인 폼 표시', pg.locator('#f-email').count() == 1 and pg.locator('#f-pass').count() == 1 and '이메일과 비밀번호로 로그인' in pg.inner_text('body'))
    rec('S1-로그인화면', '연결된 Supabase URL 표시', 'stub.supabase.co' in pg.inner_text('body'))
    # 잘못된 비밀번호
    pg.fill('#f-email', 'owner@test.kr'); pg.fill('#f-pass', 'wrong')
    pg.click('form[data-form="login"] button[type="submit"]')
    pg.wait_for_timeout(300)
    rec('S1-로그인화면', '잘못된 비밀번호 오류 메시지', '맞지 않습니다' in pg.inner_text('#loginErr'), pg.inner_text('#loginErr'))

    def login(email):
        pg.fill('#f-email', email); pg.fill('#f-pass', 'pass1234')
        pg.click('form[data-form="login"] button[type="submit"]')
        pg.wait_for_timeout(500)

    def logout():
        pg.click('[data-act="logout"]')
        pg.wait_for_timeout(400)

    # owner
    login('owner@test.kr')
    rec('S2-owner', 'owner 로그인 → 요약 1,212,000원(4층 연습실 600,000 포함)', '(데모)' not in pg.inner_text('body') and '1,212,000' in pg.inner_text('#summaryTotal'))
    rec('S2-owner', '헤더에 이메일·로그아웃', 'owner@test.kr' in pg.inner_text('header') and pg.locator('[data-act="logout"]').count() == 1)
    tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('S2-owner', 'owner 6탭(4층 연습실 포함)', tabs == ['summary', 'partners', 'members', 'room', 'requests', 'settings'], tabs)
    rec('S2-owner', '입금 완료 439,000원 / 미입금 773,000원', '439,000' in pg.inner_text('#summaryPaid') and '773,000' in pg.inner_text('#summaryUnpaid'), [pg.inner_text('#summaryPaid'), pg.inner_text('#summaryUnpaid')])
    pg.click('button.tab[data-tab="partners"]'); pg.wait_for_timeout(200)
    pg.click('.pcard[data-id="p-inst"]'); pg.wait_for_timeout(200)
    dt = pg.inner_text('#main')
    rec('S2-owner', '제휴 강사 상세 정산 500,000/750,000', '500,000원' in dt and '750,000원' in dt and 'JDrum 악보 이용료는 임대료에 무료 포함' in dt)
    pg.click('button.back'); pg.wait_for_timeout(150)
    pg.click('button.tab[data-tab="settings"]'); pg.wait_for_timeout(200)
    st = pg.inner_text('#main')
    rec('S2-owner', '설정: 요금 기준·감사 로그 2건·실시간 예시', pg.input_value('#r-inst-base') == '100000' and '최근 2건' in st and '요금 기준을 수정했습니다' in st and '50,000원' in pg.inner_text('#exWrap'))
    rec('S2-owner', 'jd_sync_payments RPC 호출됨', pg.evaluate("() => window.__stubState.rpcCalls.length > 0 && window.__stubState.rpcCalls[0][0] === 'jd_sync_payments'"), pg.evaluate("() => window.__stubState.rpcCalls"))
    logout()
    rec('S2-owner', '로그아웃 → 로그인 화면', pg.locator('#f-email').count() == 1)

    # sub_admin
    login('sub@test.kr')
    tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('S3-서브', 'sub_admin 4탭(요약·설정 없음 · 4층 연습실 포함)', tabs == ['partners', 'members', 'room', 'requests'], tabs)
    rec('S3-서브', '요약 카드 없음', pg.locator('#summaryHero').count() == 0)
    pt = pg.inner_text('#main')
    rec('S3-서브', '협력사 목록 금액 미노출', re.search(r'[\d,]+\s*원', pt) is None and '입금' not in pt, pt[:120].replace('\n', ' | '))
    pg.click('button.tab[data-tab="members"]'); pg.wait_for_timeout(200)
    rec('S3-서브', '개인회원 미입금 → 입금 확인 요청 버튼 · 확정 버튼 없음', pg.locator('[data-op="request"]').count() == 3 and pg.locator('[data-op="confirm"]').count() == 0)
    pg.locator('.mrow[data-mem="m-p2"] [data-op="request"]').click(); pg.wait_for_timeout(350)
    rec('S3-서브', '입금 확인 요청 후 상태 갱신(확인 요청)', '확인 요청' in pg.locator('.mrow[data-mem="m-p2"]').inner_text(), pg.locator('.mrow[data-mem="m-p2"]').inner_text().replace('\n', ' | '))
    logout()

    # partner_admin
    login('partner@test.kr')
    tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('S4-협력사', 'partner_admin 4탭(연습실·방 관리 포함)', tabs == ['our', 'bill', 'prooms', 'requests'], tabs)
    t = pg.inner_text('body')
    rec('S4-협력사', '자기 곳만(타사 미노출)', '리듬 드럼동호회' in t and '스틱 음악학원' not in t and '원스틱 드럼레슨' not in t)
    rec('S4-협력사', '우리 회원 17명 · 32,000원 입금 완료', pg.locator('.mrow[data-act="edit-pmember"]').count() == 17 and '32,000원' in pg.inner_text('#main') and '입금 완료' in pg.inner_text('#main'))
    pg.click('button.tab[data-tab="bill"]'); pg.wait_for_timeout(200)
    bt = pg.inner_text('#main')
    rec('S4-협력사', '이번 달 청구 32,000원(기본 30,000 + 초과 1명×2,000)', '32,000원' in bt and '30,000원' in bt and '2,000원' in bt, bt[:180].replace('\n', ' | '))
    logout()

    # instructor_admin
    login('inst@test.kr')
    tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('S5-제휴강사', 'instructor_admin 4탭(연습실·방 관리 포함)', tabs == ['our', 'bill', 'prooms', 'requests'], tabs)
    t = pg.inner_text('body')
    rec('S5-제휴강사', '자기 제자 6명·타사/요금 미노출', pg.locator('.mrow[data-act="edit-pmember"]').count() == 6 and '제자 06' in t and '리듬 드럼동호회' not in t and '요금 기준' not in t)
    rec('S5-제휴강사', '제자별 분배 문구(15만→임대 50,000/강사 100,000)', '임대 50,000원 / 강사 100,000원' in pg.inner_text('#main'))
    pg.click('button.tab[data-tab="bill"]'); pg.wait_for_timeout(200)
    bt = pg.inner_text('#main')
    rec('S5-제휴강사', '이번 달 정산 500,000원·강사료 750,000원·무료 포함 배지', '500,000원' in bt and '750,000원' in bt and 'JDrum 악보 이용료는 임대료에 무료 포함' in bt and '확인 요청' in bt, bt[:200].replace('\n', ' | '))
    rec('S5-제휴강사', '제자별 정산 참고 6명', pg.locator('#instMembersCard .mrow').count() == 6)
    pg.click('button.tab[data-tab="our"]'); pg.wait_for_timeout(200)
    pg.click('[data-act="add-pmember"]'); pg.wait_for_timeout(150)
    pg.click('.quickfees button[data-fee="250000"]'); pg.wait_for_timeout(80)
    pv = pg.inner_text('#feePreview')
    rec('S5-제휴강사', '제자 추가 미리보기 25만 → 임대 100,000원·강사료 150,000원', '임대료 100,000원' in pv and '강사료 150,000원' in pv, pv[:80])
    pg.click('.sheet [data-act="close-sheet"]'); pg.wait_for_timeout(100)
    logout()

    # 권한 없는 계정
    login('member@test.kr')
    rec('S6-권한없음', '관리자 권한 없음 안내', '관리자 권한이 없습니다' in pg.inner_text('body') and 'member@test.kr' in pg.inner_text('body'))
    pg.click('[data-act="logout"]'); pg.wait_for_timeout(300)
    rec('S6-권한없음', '로그아웃 → 로그인 화면', pg.locator('#f-email').count() == 1)

    # ── S7: DB 미초기화(PGRST205) → 친절한 'DB 초기화(schema.sql) 실행 필요' 안내 ──
    pg.evaluate("() => { localStorage.setItem('__stub_failMode', 'PGRST205'); }")
    pg.reload(wait_until='load'); pg.wait_for_timeout(400)
    t = pg.inner_text('body')
    rec('S7-DB미초기화', '로그인 화면에 DB 초기화(schema.sql) 실행 필요 안내', pg.locator('#dbNotReadyNote').count() == 1 and 'DB 초기화(schema.sql) 실행 필요' in t and pg.locator('#f-email').count() == 1, t[:220].replace('\n', ' | '))
    login('owner@test.kr')
    t = pg.inner_text('body')
    rec('S7-DB미초기화', '로그인 후에도 같은 안내(권한 없음 오해 없음)', pg.locator('#dbNotReadyNote').count() == 1 and '관리자 권한이 없습니다' not in t and pg.locator('#f-email').count() == 1, t[:220].replace('\n', ' | '))
    rec('S7-DB미초기화', 'DB 미초기화 시 jd_sync_payments 호출 안 함', pg.evaluate("() => window.__stubState.rpcCalls.length") == 0, pg.evaluate("() => window.__stubState.rpcCalls.length"))
    pg.evaluate("() => { localStorage.removeItem('__stub_failMode'); }")
    pg.reload(wait_until='load'); pg.wait_for_timeout(400)
    rec('S7-DB미초기화', '스키마 실행 후 새로고침 → 안내 사라진 로그인 화면', pg.locator('#dbNotReadyNote').count() == 0 and pg.locator('#f-email').count() == 1)
    login('owner@test.kr')
    rec('S7-DB미초기화', '스키마 실행 후 owner 로그인 → 요약 1,212,000원 복구', pg.locator('#dbNotReadyNote').count() == 0 and '1,212,000' in pg.inner_text('#summaryTotal'), pg.inner_text('body')[:140].replace('\n', ' | '))
    logout()

    # ── S8: 체험(데모) 모드 전환·복귀 (config.js 연결이 있어도) ──
    rec('S8-데모전환', '로그인 화면에 체험(데모) 둘러보기 버튼', pg.locator('[data-act="disconnect-supa"]').count() == 1 and '체험(데모) 모드로' in pg.inner_text('[data-act="disconnect-supa"]'), pg.inner_text('[data-act="disconnect-supa"]'))
    pg.click('[data-act="disconnect-supa"]')
    pg.wait_for_timeout(700)
    t = pg.inner_text('body')
    rec('S8-데모전환', '누르면 로그인 없이 데모 모드((데모) 배지·요약 1,212,000원)', '(데모)' in t and '체험(데모) 모드' in t and '1,212,000' in pg.inner_text('#summaryTotal'), t[:160].replace('\n', ' | '))
    rec('S8-데모전환', 'localStorage: 연결 해제 + 데모 표시 저장', pg.evaluate("() => localStorage.getItem('jdrum_admin_supa') === null && localStorage.getItem('jdrum_admin_demo_force') === '1'"))
    pg.click('button.tab[data-tab="settings"]'); pg.wait_for_timeout(200)
    sc = pg.inner_text('#supaCard')
    rec('S8-데모전환', '설정 카드: 실제 로그인 모드로 돌아가기 버튼·연결 정보 표시', pg.locator('[data-act="exit-demo"]').count() == 1 and 'nsmyphrgrxmpgsedvwvm.supabase.co' in pg.input_value('#f-supa-url') and pg.input_value('#f-supa-key').startswith('sb_publishable_'), [sc[:120].replace('\n', ' | '), pg.input_value('#f-supa-url')])
    # sb_secret_ 키 거부
    pg.fill('#f-supa-key', 'sb_secret_abcdef123456')
    pg.click('#supaForm button[type="submit"]'); pg.wait_for_timeout(150)
    rec('S8-데모전환', 'sb_secret_ 키 저장 거부', 'sb_secret_' in pg.inner_text('#supaErr'), pg.inner_text('#supaErr'))
    # 돌아가기 전에 스텁 연결을 넣어 두어 복귀 후 스텁 로그인 화면으로 오게 한다
    pg.evaluate("() => { localStorage.setItem('jdrum_admin_supa', JSON.stringify({ url:'https://stub.supabase.co', anonKey:'sb_publishable_stub' })); }")
    pg.click('[data-act="exit-demo"]'); pg.wait_for_timeout(700)
    rec('S8-데모전환', '돌아가기 → 스텁 로그인 화면 복귀', pg.locator('#f-email').count() == 1 and 'stub.supabase.co' in pg.inner_text('body') and pg.evaluate("() => localStorage.getItem('jdrum_admin_demo_force') === null"), pg.inner_text('body')[:140].replace('\n', ' | '))

    # ── S9: ?demo=1 바로가기 — 실전 연결·로그인 흔적이 있어도 DB 무접촉 데모 즉시 진입, ?demo=0·배너 버튼으로 복귀 ──
    # 사전 상태: 스텁 실전 로그인 + 로컬 연결 설정(LocalStorage) + 세션 토큰 흔적
    pg.goto(URL, wait_until='load'); pg.wait_for_timeout(300)
    pg.evaluate("() => { localStorage.setItem('jdrum_admin_supa', JSON.stringify({ url:'https://stub.supabase.co', anonKey:'sb_publishable_stub' })); localStorage.setItem('sb-stub-auth-token', '{\"access_token\":\"sentinel\"}'); }")
    pg.reload(wait_until='load'); pg.wait_for_timeout(400)
    login('owner@test.kr')
    rec('S9-데모바로가기', '사전 상태: 스텁 실전 로그인(요약 1,212,000원 · 배너 없음)', '1,212,000' in pg.inner_text('#summaryTotal') and pg.locator('#demoBar').count() == 0 and '(데모)' not in pg.inner_text('header'), pg.inner_text('header')[:120])
    reqs.clear()
    pg.goto(URL + '?demo=1', wait_until='load'); pg.wait_for_timeout(450)
    t = pg.inner_text('body')
    rec('S9-데모바로가기', '?demo=1 → 로그인 없이 즉시 데모((데모) 배지·요약 1,212,000원)', '(데모)' in pg.inner_text('header') and '체험(데모) 모드' in t and '1,212,000' in pg.inner_text('#summaryTotal'), t[:180].replace('\n', ' | '))
    rec('S9-데모바로가기', '데모 상단 배너 + 실제 로그인 모드로 돌아가기 버튼', pg.locator('#demoBar').count() == 1 and '실제 로그인 모드로 돌아가기' in pg.inner_text('#demoBar') and pg.locator('#demoBar [data-act="exit-demo-top"]').count() == 1, pg.inner_text('#demoBar') if pg.locator('#demoBar').count() else '')
    rec('S9-데모바로가기', '주소 정리(?demo 제거) + jdrum_admin_demo_force=1 저장', pg.url == URL and pg.evaluate("() => localStorage.getItem('jdrum_admin_demo_force') === '1'"), (pg.url, pg.evaluate("() => localStorage.getItem('jdrum_admin_demo_force')")))
    net = [u for u in reqs if 'jsdelivr' in u or 'unpkg' in u or 'supabase' in u]
    rec('S9-데모바로가기', '실전 DB 무접촉: Supabase CDN·REST 요청 0 · createClient 0회', len(net) == 0 and pg.evaluate("() => typeof window.supabase === 'undefined' && typeof window.__stubState === 'undefined'"), net)
    rec('S9-데모바로가기', '기존 저장 연결·세션 키는 지우지 않고 그대로 보존', pg.evaluate("() => !!localStorage.getItem('jdrum_admin_supa') && localStorage.getItem('sb-stub-auth-token') === '{\"access_token\":\"sentinel\"}'"))
    # 4개 역할 전환
    role_ok = []
    for r, label, tabs_exp in [('sub_admin', '서브', ['partners', 'members', 'room', 'requests']), ('partner_admin', '협력사', ['our', 'bill', 'prooms', 'requests']), ('instructor_admin', '제휴 강사', ['our', 'bill', 'prooms', 'requests']), ('owner', '메인', ['summary', 'partners', 'members', 'room', 'requests', 'settings'])]:
        pg.click('.role-btn'); pg.wait_for_timeout(120)
        if r == 'sub_admin': opt_count = pg.locator('.roleopt').count()
        pg.click(f'.roleopt[data-role="{r}"]'); pg.wait_for_timeout(200)
        tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
        role_ok.append(label in pg.inner_text('.role-btn') and tabs == tabs_exp and '(데모)' in pg.inner_text('header') and '요약' not in pg.inner_text('header'))
    rec('S9-데모바로가기', '데모에서 4역할(메인·서브·협력사 회장·제휴 강사) 원탭 전환', all(role_ok), role_ok)
    rec('S9-데모바로가기', '역할 선택 시트에 4개 역할 옵션', pg.locator('.roleopt').count() == 0 and opt_count == 4, opt_count)
    # ?demo=0 → 실전(스텁 로그인) 복귀
    pg.goto(URL + '?demo=0', wait_until='load'); pg.wait_for_timeout(450)
    rec('S9-데모바로가기', '?demo=0 → 실전 로그인 화면 복귀 · 배너·데모 배지 없음', pg.locator('#f-email').count() == 1 and pg.locator('#demoBar, .demo-pill').count() == 0 and '이메일과 비밀번호로 로그인' in pg.inner_text('body') and pg.evaluate("() => localStorage.getItem('jdrum_admin_demo_force') === null") and pg.url == URL, pg.inner_text('body')[:140].replace('\n', ' | '))
    # ?demo=1 다시 → 상단 배너 버튼으로 복귀
    pg.goto(URL + '?demo=1', wait_until='load'); pg.wait_for_timeout(450)
    rec('S9-데모바로가기', '?demo=1 재진입 → 데모 배지·배너', pg.locator('#demoBar').count() == 1 and '(데모)' in pg.inner_text('header'))
    pg.click('#demoBar [data-act="exit-demo-top"]'); pg.wait_for_timeout(700)
    rec('S9-데모바로가기', '배너 버튼 → 실전 로그인 화면 복귀(데모 표시 제거)', pg.locator('#f-email').count() == 1 and pg.locator('#demoBar').count() == 0 and pg.evaluate("() => localStorage.getItem('jdrum_admin_demo_force') === null") and 'stub.supabase.co' in pg.inner_text('body'), pg.inner_text('body')[:140].replace('\n', ' | '))

    # ── S10: 4층 연습실 — Supabase 모드(스텁): 납부 원탭 → 악보 권한·요약 연동, 예약 CRUD, 서브 권한, 마이그레이션 전 안내 ──
    login('owner@test.kr')
    tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('S10-연습실', 'owner 6탭(4층 연습실 포함)', tabs == ['summary', 'partners', 'members', 'room', 'requests', 'settings'], tabs)
    rec('S10-연습실', '요약 1,212,000원 · 입금 완료 439,000원 · 미입금 773,000원', '1,212,000' in pg.inner_text('#summaryTotal') and '439,000' in pg.inner_text('#summaryPaid') and '773,000' in pg.inner_text('#summaryUnpaid'), [pg.inner_text('#summaryTotal'), pg.inner_text('#summaryPaid'), pg.inner_text('#summaryUnpaid')])
    pg.click('button.tab[data-tab="room"]'); pg.wait_for_timeout(350)
    rec('S10-연습실', '월회원 6명 · 완납 4/미납 2 · 악보 권한 활성 4', pg.locator('.room-row').count() == 6 and pg.locator('.room-row[data-pay="paid"]').count() == 4 and pg.locator('.room-row[data-score="active"]').count() == 4)
    pg.locator('.room-row[data-room-member="m-r5"] [data-act="room-pay"]').click(); pg.wait_for_timeout(600)
    rec('S10-연습실', '납부 원탭(upsert) → 완납 · 악보 권한 활성 배지', pg.locator('.room-row[data-room-member="m-r5"]').get_attribute('data-pay') == 'paid' and pg.locator('.room-row[data-room-member="m-r5"]').get_attribute('data-score') == 'active')
    dbp = pg.evaluate("() => window.__stubDB.practice_room_payments.filter(p => p.member_id === 'm-r5' && p.month === '2027-01').map(p => p.status)")
    rec('S10-연습실', '스텁 DB 반영: practice_room_payments(m-r5, 2027-01)=paid', dbp == ['paid'], dbp)
    pg.click('button.tab[data-tab="summary"]'); pg.wait_for_timeout(350)
    rec('S10-연습실', '요약 즉시 연동: 입금 완료 539,000원 · 미입금 673,000원', '539,000' in pg.inner_text('#summaryPaid') and '673,000' in pg.inner_text('#summaryUnpaid'), [pg.inner_text('#summaryPaid'), pg.inner_text('#summaryUnpaid')])
    pg.click('button.tab[data-tab="room"]'); pg.wait_for_timeout(350)
    pg.locator('.room-row[data-room-member="m-r5"] [data-act="room-pay"]').click(); pg.wait_for_timeout(600)
    rec('S10-연습실', '미납으로 되돌리기 → unpaid · 악보 권한 중지', pg.locator('.room-row[data-room-member="m-r5"]').get_attribute('data-pay') == 'unpaid' and pg.locator('.room-row[data-room-member="m-r5"]').get_attribute('data-score') == 'off')
    rec('S10-예약', '오늘 예약 2건(스텁)', pg.locator('.brow2').count() == 2, pg.locator('.brow2').count())
    pg.click('[data-act="add-booking"]'); pg.wait_for_timeout(250)
    pg.select_option('#f-bmember', 'm-r2'); pg.wait_for_timeout(150)
    pg.select_option('#f-broom', 'r3'); pg.wait_for_timeout(80)
    pg.select_option('#f-bstart', '1200'); pg.wait_for_timeout(80)
    pg.select_option('#f-bend', '1290'); pg.wait_for_timeout(80)
    pg.fill('#f-bmemo', 'QA 스텁 예약')
    pg.click('form[data-form="booking"] button[type="submit"]'); pg.wait_for_timeout(700)
    rec('S10-예약', '예약 추가 → 3건 · 3번 방 행 · DB insert', pg.locator('.brow2').count() == 3 and pg.locator('.brow2[data-room="r3"]').count() == 1 and '연습실회원 02' in pg.locator('.brow2[data-room="r3"]').inner_text() and pg.evaluate("() => window.__stubDB.practice_room_bookings.length") == 3, pg.evaluate("() => window.__stubDB.practice_room_bookings.length"))
    pg.locator('.brow2[data-room="r3"] [data-act="edit-booking"]').click(); pg.wait_for_timeout(250)
    pg.select_option('#f-bstatus', 'completed'); pg.click('form[data-form="booking"] button[type="submit"]'); pg.wait_for_timeout(700)
    rec('S10-예약', '예약 수정 → 상태 이용완료(completed) DB update', pg.locator('.brow2[data-room="r3"]').get_attribute('data-status') == 'completed' and pg.evaluate("() => window.__stubDB.practice_room_bookings.filter(b => b.status === 'completed').length") == 1)
    pg.locator('.brow2[data-room="r3"] [data-act="edit-booking"]').click(); pg.wait_for_timeout(250)
    pg.click('[data-act="ask-delete-booking"]'); pg.wait_for_timeout(200)
    pg.click('[data-act="confirm-yes"]'); pg.wait_for_timeout(700)
    rec('S10-예약', '예약 삭제 → 2건 · DB delete', pg.locator('.brow2').count() == 2 and pg.locator('.brow2[data-room="r3"]').count() == 0 and pg.evaluate("() => window.__stubDB.practice_room_bookings.length") == 2)
    logout()

    # sub_admin — 4층 연습실: 금액 숨김 · 완납 체크 없음
    login('sub@test.kr')
    tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('S10-서브', 'sub_admin 4탭(4층 연습실 포함)', tabs == ['partners', 'members', 'room', 'requests'], tabs)
    pg.click('button.tab[data-tab="room"]'); pg.wait_for_timeout(350)
    rec('S10-서브', '서브: 월회원 6명 · 완납/미납 배지 · 완납 체크 버튼 없음 · 회원 금액 미노출', pg.locator('.room-row').count() == 6 and pg.locator('#roomMemberCard [data-act="room-pay"]').count() == 0 and re.search(r'[\d,]+\s*원', pg.inner_text('#roomMemberCard')) is None, pg.inner_text('#roomMemberCard').replace('\n', ' | ')[:160])
    logout()

    # partner_admin — 4층 연습실(본점) 탭 없음 · 대신 자기 협력사 '연습실·방 관리' 탭
    login('partner@test.kr')
    tabs = pg.eval_on_selector_all('button.tab', 'els => els.map(e => e.dataset.tab)')
    rec('S10-협력사', 'partner_admin: 본점 4층 탭 없음 · 연습실·방 관리 탭 있음', tabs == ['our', 'bill', 'prooms', 'requests'] and pg.locator('button.tab[data-tab="room"]').count() == 0 and pg.locator('button.tab[data-tab="prooms"]').count() == 1, tabs)
    pg.click('button.tab[data-tab="prooms"]'); pg.wait_for_timeout(350)
    ptxt = pg.inner_text('#main')
    rec('S11-협력사방', '협력사 연습실·방 관리: 자기 방 1개(합주실 A)만 · 본점·타사 방 비노출', pg.locator('.proom-item').count() == 1 and '합주실 A' in ptxt and '1번 방 (드럼)' not in ptxt and '개인 레슨방' not in ptxt, ptxt[:180].replace('\n', ' | '))
    pg.click('[data-act="add-proom"]'); pg.wait_for_timeout(250)
    pg.fill('#f-rmname', 'QA 스텁 방'); pg.click('#rmTypeSeg button[data-kind="레슨"]'); pg.fill('#f-rmcap', '3'); pg.fill('#f-rmequip', '스텁 장비')
    pg.click('form[data-form="proom"] button[type="submit"]'); pg.wait_for_timeout(600)
    rec('S11-협력사방', '방 추가 → 2개 · 스텁 DB practice_rooms 에 partner_id=p-club 로 insert', pg.locator('.proom-item').count() == 2 and 'QA 스텁 방' in pg.inner_text('#proomList') and pg.evaluate("() => window.__stubDB.practice_rooms.filter(r => r.name === 'QA 스텁 방' && r.partner_id === 'p-club' && r.room_type === '레슨' && r.capacity === 3).length") == 1, pg.evaluate("() => window.__stubDB.practice_rooms.filter(r => r.partner_id === 'p-club').map(r => r.name)"))
    pg.click('[data-act="add-pbooking"]'); pg.wait_for_timeout(250)
    opts = pg.eval_on_selector_all('#f-pbroom option', 'els => els.map(e => [e.value, e.textContent])')
    new_opt = [o for o in opts if 'QA 스텁 방' in o[1]]
    rec('S11-협력사방', '예약 시트 방 선택지 = 자기 방 2개(합주실 A · QA 스텁 방) · 비활성 방 없음', len(opts) == 2 and any('합주실 A' in o[1] for o in opts) and len(new_opt) == 1, opts)
    if new_opt:
        pg.select_option('#f-pbroom', new_opt[0][0])
    pg.select_option('#f-pbstart', '600'); pg.select_option('#f-pbend', '660')
    pg.fill('#f-pbname', '스텁 연습생')
    pg.click('form[data-form="pbooking"] button[type="submit"]'); pg.wait_for_timeout(600)
    rec('S11-협력사방', '연습생 예약 등록 → 1건 · DB insert(partner_id=p-club · room_id=new)', pg.locator('.pbrow').count() == 1 and '스텁 연습생' in pg.inner_text('#proomBookingList') and pg.evaluate("() => window.__stubDB.practice_room_bookings.filter(b => b.partner_id === 'p-club' && b.booker_name === '스텁 연습생' && b.room_id === b.room).length") == 1, pg.locator('.pbrow').count())
    rec('S11-격리', '본점 예약(스텁 DB)에는 영향 없음 — HQ 예약 여전히 partner_id null 2건', pg.evaluate("() => window.__stubDB.practice_room_bookings.filter(b => b.partner_id === null).length") == 2)
    logout()
    # instructor_admin — 자기 방(개인 레슨방)만 · p-club 이 만든 'QA 스텁 방' 비노출
    login('inst@test.kr')
    pg.click('button.tab[data-tab="prooms"]'); pg.wait_for_timeout(350)
    itxt = pg.inner_text('#main')
    rec('S11-격리', 'instructor_admin: 자기 방 1개(개인 레슨방)만 · 타 협력사 방·예약 비노출', pg.locator('.proom-item').count() == 1 and '개인 레슨방' in itxt and 'QA 스텁 방' not in itxt and '합주실 A' not in itxt and '스텁 연습생' not in itxt, itxt[:180].replace('\n', ' | '))
    logout()

    # ROOM_MISSING — migration_practice_room.sql 실행 전: 앱 전체는 정상 + 연습실 탭에만 실행 안내
    pg.evaluate("() => { localStorage.setItem('__stub_failMode', 'ROOM_MISSING'); }")
    pg.reload(wait_until='load'); pg.wait_for_timeout(400)
    login('owner@test.kr')
    rec('S10-미적용', '마이그레이션 전: 앱 정상(요약 612,000원 · DB 초기화 안내 없음)', pg.locator('#dbNotReadyNote').count() == 0 and '612,000' in pg.inner_text('#summaryTotal'), pg.inner_text('#summaryTotal'))
    pg.click('button.tab[data-tab="room"]'); pg.wait_for_timeout(350)
    rt = pg.inner_text('#main')
    rec('S10-미적용', '연습실 탭에 migration_practice_room.sql 실행 필요 안내', pg.locator('#roomMissingNote').count() == 1 and 'migration_practice_room.sql' in rt and '실행 필요' in rt and pg.locator('.room-row').count() == 0, rt[:160].replace('\n', ' | '))
    logout()
    pg.evaluate("() => { localStorage.removeItem('__stub_failMode'); }")
    pg.reload(wait_until='load'); pg.wait_for_timeout(400)
    rec('S10-미적용', '마이그레이션 실행 후 새로고침 → 안내 사라진 로그인 화면', pg.locator('#f-email').count() == 1)

    rec('S9-콘솔', '콘솔 에러 0 · pageerror 0', len(errors) == 0, errors)
    b.close()

fails = [r for r in results if not r['pass']]
print(f"\n=== TOTAL {len(results)} · PASS {len(results)-len(fails)} · FAIL {len(fails)} ===")
if fails:
    for f in fails: print('FAILED:', f['scenario'], f['step'], f['detail'])
(ROOT / 'qa' / 'qa_supabase_stub_results.json').write_text(json.dumps({'total': len(results), 'fail': len(fails), 'results': results}, ensure_ascii=False, indent=2), encoding='utf-8')
sys.exit(1 if fails else 0)

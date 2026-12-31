#!/usr/bin/env node
/** 연가·병가 합산 날짜 계산 기능을 docs/index.html 에 추가한다. */
const fs = require('fs');
const path = require('path');
const target = path.join(__dirname, '..', 'docs', 'index.html');
let s = fs.readFileSync(target, 'utf8');
const must = (c, m) => { if (!c) { console.error('✗ ' + m); process.exit(1); } console.log('✓ ' + m); };

/* ───────── 1) 공휴일 엔진 + 연가·병가 계산 (계산 로직 섹션 2 앞에 삽입) ───────── */
const ENGINE = String.raw`
/* ==========================================================================
   1-2. 관공서 공휴일 — 「관공서의 공휴일에 관한 규정」 §2·§3
   --------------------------------------------------------------------------
   연가·병가는 '근무일'만 차감되므로(복무규정 §22) 공휴일 달력이 필요하다.
   · 고정 공휴일 + 음력 공휴일(설·추석·부처님오신날) + 대체공휴일을 규칙으로 계산한다.
   · 대체공휴일 §3 — 설·추석 연휴는 '다른 공휴일(일요일 포함)'과 겹칠 때,
     어린이날은 '토요일 또는 다른 공휴일'과 겹칠 때,
     3·1절·부처님오신날·광복절·개천절·한글날·기독탄신일은 '토요일 또는 일요일'과 겹칠 때
     그 다음 첫 번째 비공휴일을 대체공휴일로 한다. 1월 1일·현충일은 대상이 아니다.
   · 제헌절(7/17)은 2026년부터 다시 공휴일이다.
   ※ 대체공휴일은 매년 관보로 확정되므로, 계산기는 적용한 공휴일 목록을 화면에 펼쳐 보여준다.
   ========================================================================== */
const LUNAR_HOLIDAY = {   // 음력 환산값(복수 출처 일치). 2029년 이후는 관보 재확인 권장
  2025: { seol: '2025-01-29', chuseok: '2025-10-06', buddha: '2025-05-05' },
  2026: { seol: '2026-02-17', chuseok: '2026-09-25', buddha: '2026-05-24' },
  2027: { seol: '2027-02-07', chuseok: '2027-09-15', buddha: '2027-05-13' },
  2028: { seol: '2028-01-27', chuseok: '2028-10-03', buddha: '2028-05-02' },
  2029: { seol: '2029-02-13', chuseok: '2029-09-22', buddha: '2029-05-20' },
  2030: { seol: '2030-02-03', chuseok: '2030-09-12', buddha: '2030-05-09' },
  2031: { seol: '2031-01-23', chuseok: '2031-10-01', buddha: '2031-05-28' },
  2032: { seol: '2032-02-11', chuseok: '2032-09-19', buddha: '2032-05-16' },
};
const HOLIDAY_YEARS = Object.keys(LUNAR_HOLIDAY).map(Number);

const _holCache = {};
function holidaysOf(year) {
  if (_holCache[year]) return _holCache[year];
  const L = LUNAR_HOLIDAY[year];
  const map = new Map();                       // ISO -> 이름
  const put = (d, name) => { const k = toISO(d); if (!map.has(k)) map.set(k, name); };

  put(new Date(year, 0, 1), '신정');
  put(new Date(year, 2, 1), '3·1절');
  put(new Date(year, 4, 5), '어린이날');
  put(new Date(year, 5, 6), '현충일');
  if (year >= 2026) put(new Date(year, 6, 17), '제헌절');
  put(new Date(year, 7, 15), '광복절');
  put(new Date(year, 9, 3), '개천절');
  put(new Date(year, 9, 9), '한글날');
  put(new Date(year, 11, 25), '기독탄신일');
  if (L) {
    const seol = parse(L.seol), chu = parse(L.chuseok);
    put(addDays(seol, -1), '설날 연휴'); put(seol, '설날'); put(addDays(seol, 1), '설날 연휴');
    put(addDays(chu, -1), '추석 연휴');  put(chu, '추석');  put(addDays(chu, 1), '추석 연휴');
    put(parse(L.buddha), '부처님오신날');
  }

  /* 대체공휴일 — 원래 공휴일 집합을 기준으로 판정한 뒤 추가한다 */
  const base = new Set(map.keys());
  const isBase = (d) => base.has(toISO(d));
  const isSun = (d) => d.getDay() === 0;
  const isSat = (d) => d.getDay() === 6;
  const nextFree = (d) => {       // 다음 첫 번째 비공휴일(일요일·기존 공휴일·이미 추가된 대체공휴일 제외)
    let x = addDays(d, 1);
    while (isSun(x) || map.has(toISO(x))) x = addDays(x, 1);
    return x;
  };
  const addSub = (d, name) => put(nextFree(d), name + ' 대체공휴일');

  if (L) {
    // §3① 설·추석 연휴가 다른 공휴일(일요일 포함)과 겹치면 겹친 날 수만큼
    for (const [key, label] of [['seol', '설날'], ['chuseok', '추석']]) {
      const c = parse(L[key]);
      const run = [addDays(c, -1), c, addDays(c, 1)];
      const overlap = run.filter(d => isSun(d)).length;
      for (let i = 0; i < overlap; i++) addSub(run[2], label);
    }
    // §3 부처님오신날 — 토·일과 겹치면
    const b = parse(L.buddha);
    if (isSat(b) || isSun(b)) addSub(b, '부처님오신날');
  }
  // §3② 어린이날 — 토요일 또는 다른 공휴일과 겹치면
  const kid = new Date(year, 4, 5);
  if (isSat(kid) || isSun(kid) || [...base].filter(k => k === toISO(kid)).length > 1) addSub(kid, '어린이날');
  else if (isBase(kid) && map.get(toISO(kid)) !== '어린이날') addSub(kid, '어린이날');
  // §3 국경일·기독탄신일 — 토·일과 겹치면
  for (const [m, d, name] of [[2, 1, '3·1절'], [7, 15, '광복절'], [9, 3, '개천절'], [9, 9, '한글날'], [11, 25, '기독탄신일']]) {
    const x = new Date(year, m, d);
    if (isSat(x) || isSun(x)) addSub(x, name);
  }

  _holCache[year] = map;
  return map;
}
const holidayName = (d) => holidaysOf(d.getFullYear()).get(toISO(d)) || null;
const isHoliday = (d) => holidaysOf(d.getFullYear()).has(toISO(d));
const isWeekend = (d) => d.getDay() === 0 || d.getDay() === 6;
/** 휴가 일수에 산입하지 않는 날(복무규정 §22 본문) */
const isNonCount = (d) => isWeekend(d) || isHoliday(d);

/* ==========================================================================
   1-3. 연가·병가 — 「국가공무원 복무규정」 §15·§17·§18·§22 / 「근로기준법」 §60
   ========================================================================== */

// §15① 재직기간별 연가 일수 (공무원)
const ANNUAL_LEAVE_TABLE = [
  [1 / 12, 11], [1, 15], [3, 16], [4, 17], [5, 20], [6, 21],
];
function annualLeaveDays(serviceYears) {
  let d = 0;
  for (const [from, days] of ANNUAL_LEAVE_TABLE) if (serviceYears >= from) d = days;
  return d;
}
// 근로기준법 §60①④ 연차 일수 (회사원) — 1년 이상 15일, 3년 이상부터 2년마다 1일 가산, 25일 한도
function annualLeaveDaysPrivate(serviceYears) {
  if (serviceYears < 1) return 0;                       // §60② 월 개근 시 1일씩(별도)
  return Math.min(25, 15 + Math.max(0, Math.floor((Math.floor(serviceYears) - 1) / 2)));
}

/* 연가·병가 예산 계산
   §18① 일반병가 연 60일 / §18② 공무상 병가 연 180일
   §18③ 병가가 연간 6일을 초과하면 진단서 필요
   §17⑤ 진단서 없는 병가 중 연간 6일 초과분은 '연가 일수에서 뺀다'
   §22   휴가 기간 중 토요일·공휴일은 산입하지 않는다.
         다만 같은 연도 병가 합계가 30일 이상이면 산입한다. */
function leaveBudget(input) {
  const pub = input.regime === 'public';
  const sickCap = pub ? (input.sickOfficial ? 180 : 60) : 0;
  const sickUsedTotal = input.sickUsed + input.sickPlan;
  const sickOver = Math.max(0, sickCap ? sickUsedTotal - sickCap : 0);

  // 진단서가 없으면 6일 초과 병가가 연가에서 깎인다
  const deductFromAnnual = (pub && !input.sickCert && !input.sickOfficial)
    ? Math.max(0, sickUsedTotal - 6) - Math.max(0, input.sickUsed - 6)
    : 0;
  const annualUsable = Math.max(0, input.annualLeft - deductFromAnnual);
  const annualPlan = Math.min(input.annualPlan, annualUsable);

  // 병가 30일 이상이면 토·일·공휴일까지 일수에 산입 (§22 단서)
  const sickCountsAllDays = pub && sickUsedTotal >= 30;

  return { pub, sickCap, sickUsedTotal, sickOver, deductFromAnnual,
           annualUsable, annualPlan, sickPlan: input.sickPlan,
           sickCountsAllDays,
           needCert: pub && sickUsedTotal > 6 && !input.sickCert,
           totalDays: annualPlan + input.sickPlan };
}

/* 시작일부터 '휴가 일수 n일'을 소진했을 때의 달력 구간.
   countAllDays=false 면 토·일·공휴일은 일수에 산입하지 않고 건너뛴다(그 날도 쉰다). */
function leaveSpan(start, n, countAllDays) {
  if (n <= 0) return { days: [], end: null, skipped: [], calendarDays: 0 };
  const days = [], skipped = [];
  let d = new Date(start), left = n, guard = 0;
  while (left > 0 && guard++ < 2000) {
    if (!countAllDays && isNonCount(d)) skipped.push({ date: new Date(d), name: holidayName(d) || '주말' });
    else { days.push(new Date(d)); left--; }
    if (left > 0) d = addDays(d, 1);
  }
  return { days, end: d, skipped, calendarDays: diffDays(start, d) + 1 };
}

/* 연가·병가를 붙여 쓴 구간 전체 (연가 → 병가 순서로 이어 붙인다) */
function combinedLeavePlan(input, startFrom) {
  const b = leaveBudget(input);
  if (b.totalDays <= 0) return { ...b, blocks: [], start: null, end: null, calendarDays: 0 };
  const blocks = [];
  let cursor = new Date(startFrom);
  // 주말·공휴일로 시작하면 다음 근무일부터 센다
  if (!b.sickCountsAllDays) while (isNonCount(cursor)) cursor = addDays(cursor, 1);

  if (b.annualPlan > 0) {
    const sp = leaveSpan(cursor, b.annualPlan, false);
    blocks.push({ kind: '연가', days: b.annualPlan, start: sp.days[0], end: sp.end, skipped: sp.skipped });
    cursor = addDays(sp.end, 1);
  }
  if (b.sickPlan > 0) {
    if (!b.sickCountsAllDays) while (isNonCount(cursor)) cursor = addDays(cursor, 1);
    const sp = leaveSpan(cursor, b.sickPlan, b.sickCountsAllDays);
    blocks.push({ kind: b.sickOfficial ? '공무상 병가' : '병가', days: b.sickPlan,
                  start: sp.days[0], end: sp.end, skipped: sp.skipped });
    cursor = addDays(sp.end, 1);
  }
  const start = blocks[0].start, end = blocks[blocks.length - 1].end;
  return { ...b, blocks, start, end, calendarDays: diffDays(start, end) + 1, nextWorkday: cursor };
}
`;
must(s.includes('   2. 출산휴가 — 복무규정'), '삽입 지점(섹션 2) 확인');
s = s.replace('/* ==========================================================================\n   2. 출산휴가 — 복무규정',
  ENGINE + '\n/* ==========================================================================\n   2. 출산휴가 — 복무규정');

/* ───────── 2) 입력 UI ───────── */
const UI = `
      <fieldset>
        <legend>연가 · 병가 붙여쓰기</legend>
        <div class="row2">
          <label class="f"><span>남은 연가(일)</span>
            <input type="number" id="annualLeft" min="0" max="60" step="0.5" value="0"></label>
          <label class="f"><span>이 중 쓸 연가(일)</span>
            <input type="number" id="annualPlan" min="0" max="60" step="0.5" value="0"></label>
        </div>
        <div class="row2" id="sickBox">
          <label class="f"><span>올해 쓴 병가(일)</span>
            <input type="number" id="sickUsed" min="0" max="180" step="1" value="0"></label>
          <label class="f"><span>쓸 병가(일)</span>
            <input type="number" id="sickPlan" min="0" max="180" step="1" value="0"></label>
        </div>
        <div class="chk" id="certBox"><input type="checkbox" id="sickCert">
          <label for="sickCert">병가에 <b>의사 진단서</b> 첨부 <span class="muted">(연 6일 초과 시 필수 · 없으면 초과분이 연가에서 차감)</span></label></div>
        <div class="chk" id="officialBox"><input type="checkbox" id="sickOfficial">
          <label for="sickOfficial">공무상 질병·부상 병가 <span class="muted">(연 180일 한도)</span></label></div>
        <label class="f"><span>붙일 위치</span>
          <select id="leavePlace">
            <option value="before">출산휴가 <b>앞</b>에</option>
            <option value="between" selected>출산휴가 뒤 ~ 육아휴직 앞</option>
            <option value="after">육아휴직 복직 후</option>
          </select></label>
        <div class="derived" id="leaveInfo2">연가·병가 일수를 넣으면 달력 날짜로 환산합니다.</div>
      </fieldset>
`;
must(s.includes('      <fieldset>\n        <legend>특례</legend>'), '특례 fieldset 앞 삽입 지점 확인');
s = s.replace('      <fieldset>\n        <legend>특례</legend>', UI + '\n      <fieldset>\n        <legend>특례</legend>');

/* ───────── 3) readInput 확장 ───────── */
must(s.includes("    secondTaker: $('secondTaker').checked,\n  };"), 'readInput 확장 지점 확인');
s = s.replace("    secondTaker: $('secondTaker').checked,\n  };",
`    secondTaker: $('secondTaker').checked,
    annualLeft: Math.max(0, Number($('annualLeft').value) || 0),
    annualPlan: Math.max(0, Number($('annualPlan').value) || 0),
    sickUsed: Math.max(0, Number($('sickUsed').value) || 0),
    sickPlan: Math.max(0, Number($('sickPlan').value) || 0),
    sickCert: $('sickCert').checked,
    sickOfficial: $('sickOfficial').checked,
    leavePlace: $('leavePlace').value,
  };`);

/* ───────── 4) 육아휴직 자동 시작일을 연가·병가 뒤로 미루기 ───────── */
const OLDNAT = `  const natural = addDays(ml.end, 1);`;
must(s.includes(OLDNAT), '자동 시작일 계산 지점 확인');
s = s.replace(OLDNAT,
`  // 출산휴가 뒤에 연가·병가를 붙이면 육아휴직 시작일이 그만큼 밀린다
  const pre = (input.leavePlace === 'between')
    ? combinedLeavePlan(input, addDays(ml.end, 1)) : null;
  const natural = (pre && pre.end) ? addDays(pre.end, 1) : addDays(ml.end, 1);`);

/* refreshDerived 쪽도 같은 규칙으로 */
const OLDRD = `  const S = $('leaveStart').value ? parse($('leaveStart').value) : addDays(ml.end, 1);
  const blocks = makeBlocks(input, S);`;
must(s.includes(OLDRD), 'refreshDerived 시작일 지점 확인');
s = s.replace(OLDRD,
`  const pre0 = (input.leavePlace === 'between') ? combinedLeavePlan(input, addDays(ml.end, 1)) : null;
  const autoStart = (pre0 && pre0.end) ? addDays(pre0.end, 1) : addDays(ml.end, 1);
  $('leaveInfo2').innerHTML = pre0 && pre0.blocks.length
    ? pre0.blocks.map(b => \`\${b.kind} <b>\${fmtDate(b.start)} ~ \${fmtDate(b.end)}</b> (\${b.days}일)\`).join('<br>')
      + \`<br>→ 육아휴직 시작이 <b>\${diffDays(addDays(ml.end, 1), autoStart)}일</b> 밀립니다\`
    : '연가·병가 일수를 넣으면 달력 날짜로 환산합니다.';
  const S = $('leaveStart').value ? parse($('leaveStart').value) : autoStart;
  const blocks = makeBlocks(input, S);`);

/* ───────── 5) 결과 카드 ───────── */
const CARD = fs.readFileSync(path.join(__dirname, '_card.jsfrag'), 'utf8');

must(s.includes('/* ---- 다자녀 분할 분석 + 수식 ---- */'), '카드 함수 삽입 지점 확인');
s = s.replace('/* ---- 다자녀 분할 분석 + 수식 ---- */', CARD + '\n/* ---- 다자녀 분할 분석 + 수식 ---- */');

/* ───────── 6) 렌더 호출 + 모드별 표시 ───────── */
must(s.includes("  if (input.childCount > 1 && r.blocks.length > 1) h += renderSplitAnalysis(input, r);"), '렌더 호출 지점 확인');
s = s.replace("  if (input.childCount > 1 && r.blocks.length > 1) h += renderSplitAnalysis(input, r);",
  "  if (input.childCount > 1 && r.blocks.length > 1) h += renderSplitAnalysis(input, r);\n  h += renderLeaveBudget(input, ml, S, r.returnDate);");

must(s.includes("  $('payPickBox').classList.toggle('hidden', !pub);"), 'syncUI 지점 확인');
s = s.replace("  $('payPickBox').classList.toggle('hidden', !pub);",
`  $('payPickBox').classList.toggle('hidden', !pub);
  $('sickBox').classList.toggle('hidden', !pub);        // 회사원 병가는 법정 제도가 아니다
  $('certBox').classList.toggle('hidden', !pub);
  $('officialBox').classList.toggle('hidden', !pub);`);

/* ───────── 7) 이벤트 ───────── */
must(s.includes("'singleParent','disabledChild','spouseLeave','spouseMonths','secondTaker','leaveStart']"), '이벤트 배열 확인');
s = s.replace("'singleParent','disabledChild','spouseLeave','spouseMonths','secondTaker','leaveStart']",
  "'singleParent','disabledChild','spouseLeave','spouseMonths','secondTaker','leaveStart',\n 'annualLeft','annualPlan','sickUsed','sickPlan','sickCert','sickOfficial','leavePlace']");

fs.writeFileSync(target, s, 'utf8');
new Function(s.match(/<script>([\s\S]*)<\/script>/)[1]);
console.log('\n✓ 구문 검사 통과 — docs/index.html ' + (s.length / 1024).toFixed(1) + ' KB');

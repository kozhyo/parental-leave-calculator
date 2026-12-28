#!/usr/bin/env node
/**
 * 확인 필요 항목 조사 결과를 docs/index.html 에 반영한다.
 *   #1  2026년 봉급표 내장 (인사혁신처 공표표를 직접 파싱한 값)
 *   #9  설날·추석 2029~2032 추가
 *   #15 출산휴가 90일 초과 연장분은 무급 (고용노동부 행정해석)
 *   #19 출산전후휴가 급여 상한을 연도별 표로 전환
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const target = path.join(root, 'docs', 'index.html');
let s = fs.readFileSync(target, 'utf8');
const before = s.length;
const must = (cond, msg) => { if (!cond) { console.error('✗ ' + msg); process.exit(1); } console.log('✓ ' + msg); };

/* ---------- #1 봉급표 ---------- */
const pay = JSON.parse(fs.readFileSync(path.join(root, '_research', 'paytable-compact.json'), 'utf8'));
const payConst =
`// [#1 해결] 2026년 직종별 공무원 봉급표 — 인사혁신처 공표표(mpm.go.kr/mpm/info/resultPay/bizSalary/2026/)를
//   직접 파싱한 값. {직종: {계급: [1호봉, 2호봉, ...]}} 형태이며 0은 해당 호봉 없음.
//   교차검증: 9급 1호봉 2,133,000원 = 2025년 2,060,100원 × 1.035(2026년 인상률 3.5%)
//   ※ 요약 도구가 열을 밀려 읽는 사고가 있었으므로 colspan/rowspan 을 펼쳐 직접 파싱했다.
//      (_research/parse_paytable.js · _research/paytable-2026.json)
const PAY_TABLE = ${JSON.stringify(pay)};
const PAY_TABLE_YEAR = 2026;

`;
must(!s.includes('const PAY_TABLE'), '봉급표 미주입 상태 확인');
s = s.replace('// 명절(지급기준일).', payConst + '// 명절(지급기준일).');

/* ---------- #9 명절 날짜 ---------- */
const oldHol = /const HOLIDAYS = \{[\s\S]*?\n\};/;
must(oldHol.test(s), 'HOLIDAYS 상수 발견');
s = s.replace(oldHol,
`const HOLIDAYS = {
  2025: { seol: '2025-01-29', chuseok: '2025-10-06', verified: true  },
  2026: { seol: '2026-02-17', chuseok: '2026-09-25', verified: true  },
  2027: { seol: '2027-02-07', chuseok: '2027-09-15', verified: true  },
  2028: { seol: '2028-01-27', chuseok: '2028-10-03', verified: true  },
  // [#9] 2029년 이후는 음력 환산값(복수 출처 일치). 관보 공휴일 지정으로 재확인 권장.
  2029: { seol: '2029-02-13', chuseok: '2029-09-22', verified: false },
  2030: { seol: '2030-02-03', chuseok: '2030-09-12', verified: false },
  2031: { seol: '2031-01-23', chuseok: '2031-10-01', verified: false },
  2032: { seol: '2032-02-11', chuseok: '2032-09-19', verified: false },
};`);

/* ---------- #19 출산전후휴가 급여 상한 연도별 ---------- */
must(s.includes("const MATERNITY_CAP_MONTH = 2200000;"), '출산휴가 상한 상수 발견');
s = s.replace(/const MATERNITY_CAP_MONTH = 2200000;.*$/m,
`// [#19] 출산전후휴가 급여 월 상한 — 고용노동부고시(매년 12월 확정)
//   2026: 제2025-124호(시행 2026.1.1.) 월 220만원 · 90일 기준 660만원
//   2027: 225만원은 예산 설명자료 기준 '잠정'. 고시 확정 시 갱신할 것.
const MATERNITY_CAP_BY_YEAR = { 2025: 2100000, 2026: 2200000, 2027: 2250000 };
const MATERNITY_CAP_PROVISIONAL = { 2027: true };
function maternityCapFor(year) {
  const years = Object.keys(MATERNITY_CAP_BY_YEAR).map(Number).sort((a, b) => a - b);
  const y = Math.min(Math.max(year, years[0]), years[years.length - 1]);
  return { cap: MATERNITY_CAP_BY_YEAR[y], provisional: !!MATERNITY_CAP_PROVISIONAL[y], appliedYear: y };
}`);

/* ---------- #15 출산휴가 90일 초과 연장분은 무급 ---------- */
const oldMat = /function maternityPay\(input, ml\) \{[\s\S]*?\n\}/;
must(oldMat.test(s), 'maternityPay 함수 발견');
s = s.replace(oldMat,
`function maternityPay(input, ml) {
  if (input.regime !== 'private') return null;
  const total = ml.totalDays;
  /* [#15] 고용노동부 행정해석 — 출산이 예정일보다 늦어 산후 보장일수가 모자라면
     휴가를 연장해 산후 45일(다태아 60일)을 의무 보장해야 하지만,
     "90일을 초과하는 기간은 무급으로 처리하여도 법 위반이 아니다".
     따라서 급여는 법정일수(90/100/120일)까지만 계산한다. */
  const paidPeriod = Math.min(total, ml.spec.total);
  const unpaidExtra = total - paidPeriod;
  const paid = Math.min(ml.spec.paidDays, paidPeriod);   // 사업주 유급 의무 구간(§74④)
  const { cap, provisional, appliedYear } = maternityCapFor(ml.start.getFullYear());
  const daily = input.basePay / 30;
  const capDaily = cap / 30;
  const benefit = Math.min(daily, capDaily) * paidPeriod;
  const employerTopUp = Math.max(0, daily - capDaily) * paid;
  return { total, paidPeriod, unpaidExtra, paid, unpaid: paidPeriod - paid,
           benefit, employerTopUp, totalPay: benefit + employerTopUp,
           capped: daily > capDaily, cap, capProvisional: provisional, capYear: appliedYear };
}`);

/* 렌더 쪽 상한 표기도 연도별 값으로 */
s = s.replace(/월 상한 \$\{fmtMan\(MATERNITY_CAP_MONTH\)\}\(고용노동부고시\)/,
  '월 상한 ${fmtMan(mp.cap)}(${mp.capYear}년 고용노동부고시${mp.capProvisional ? " · 잠정" : ""})');
s = s.replace(/출산전후휴가 급여 \(월 상한 220만원\)/, '출산전후휴가 급여(고용노동부고시 월 상한)');
s = s.replace(/<b>2026년 월 \$\{fmtMan\(MATERNITY_CAP_MONTH\)\}<\/b>\(고용노동부고시\)을 적용했습니다\. 2027년 이후 고시 금액은 확인이 필요합니다\(확인 필요 #19\)\./,
  '연도별 고시액을 적용합니다(2026년 월 220만원 · 2027년 225만원은 <b>잠정</b>). 고시 확정 시 <code>MATERNITY_CAP_BY_YEAR</code> 를 갱신하세요.');

must(!/MATERNITY_CAP_MONTH/.test(s), '옛 상한 상수 참조 제거');

fs.writeFileSync(target, s, 'utf8');
console.log(`\ndocs/index.html  ${(before / 1024).toFixed(1)} KB → ${(s.length / 1024).toFixed(1)} KB`);

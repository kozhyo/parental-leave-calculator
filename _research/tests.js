// 계산 엔진 검증 — node _research/run_tests.js
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  OK   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  -> ' + extra : '')); }
}
function eq(name, got, want) { ok(name, got === want, `got ${got}, want ${want}`); }
function near(name, got, want, tol) { ok(name, Math.abs(got - want) <= (tol || 1), `got ${got}, want ${want}`); }

const base = {
  regime: 'public', eligible: true,
  expectedBirth: parse('2027-05-01'), actualBirth: null, birthType: 'single',
  preDays: 45, childCount: 1, childMonths: [12], months: 12, gapDays: 0,
  childOrder: 1, basePay: 3000000, serviceYears: 8,
  singleParent: false, disabledChild: false, spouseLeave: false, spouseMonths: 0,
  secondTaker: false,
  regCount: 0, regAmount: 0, holAmount: 0, bonusRule: 'onDuty',
};
const mk = (o) => { const i = { ...base, ...o }; i.months = i.childMonths.reduce((a, b) => a + b, 0); return i; };
const run = (i, start) => compute(i, makeBlocks(i, parse(start)));

console.log('\n[1] 출산휴가 — 국가공무원 복무규정 §20②');
{
  const ml = maternityLeave(base);
  eq('총 90일', ml.totalDays, 90);
  eq('시작일 = 예정일-45', toISO(ml.start), '2027-03-17');
  eq('출산 후 45일(출산일 포함)', ml.postDays, 45);
  ok('연장 없음', ml.extended === false);
  const m2 = maternityLeave(mk({ birthType: 'multi', preDays: 60 }));
  eq('다태아 총 120일', m2.totalDays, 120);
  eq('다태아 출산 후 60일', m2.postDays, 60);
  const m3 = maternityLeave(mk({ birthType: 'preterm', preDays: 55 }));
  eq('미숙아 총 100일', m3.totalDays, 100);
  const m4 = maternityLeave(mk({ actualBirth: parse('2027-05-11') }));
  ok('늦은 출산 -> 연장', m4.extended === true);
  eq('늦은 출산 -> 출산 후 45일 보장', m4.postDays, 45);
  const m5 = maternityLeave(mk({ actualBirth: parse('2027-04-21') }));
  eq('빠른 출산 -> 총 90일 유지', m5.totalDays, 90);
  eq('빠른 출산 -> 출산 후 55일', m5.postDays, 55);
}

console.log('\n[2] 월지급액 — 수당규정 §11의3');
{
  const B = 3000000;
  eq('1개월째 250만', monthlyAllowance(1, B, base).pay, 2500000);
  eq('4개월째 200만', monthlyAllowance(4, B, base).pay, 2000000);
  eq('7개월째 160만', monthlyAllowance(7, B, base).pay, 1600000);
  eq('저봉급 1개월째 전액', monthlyAllowance(1, 1800000, base).pay, 1800000);
  eq('저봉급 7개월째 80%', monthlyAllowance(7, 1800000, base).pay, 1440000);
  eq('하한 70만원', monthlyAllowance(7, 800000, base).pay, 700000);
  const sec = mk({ secondTaker: true, spouseLeave: true, spouseMonths: 3 });
  const caps = [2500000, 2500000, 3000000, 3500000, 4000000, 4500000];
  caps.forEach((c, i) => eq(`부모특례 ${i + 1}개월째 ${c / 10000}만`, monthlyAllowance(i + 1, 5000000, sec).pay, c));
  const sp = mk({ singleParent: true });
  eq('한부모 3개월째 300만', monthlyAllowance(3, 5000000, sp).pay, 3000000);
  eq('한부모 4개월째 200만', monthlyAllowance(4, 5000000, sp).pay, 2000000);
}

console.log('\n[3] 지급 한도 — §11의3⑥⑦');
{
  eq('기본 12개월', capMonths(base, 12), 12);
  eq('한부모 18개월', capMonths(mk({ singleParent: true }), 12), 18);
  eq('중증장애 자녀 18개월', capMonths(mk({ disabledChild: true }), 12), 18);
  eq('배우자 2개월 -> 12개월', capMonths(mk({ spouseLeave: true, spouseMonths: 2 }), 12), 12);
  eq('부모 각각 3개월+ -> 18개월', capMonths(mk({ spouseLeave: true, spouseMonths: 3 }), 12), 18);
  eq('내 휴직 2개월 -> 12개월', capMonths(mk({ spouseLeave: true, spouseMonths: 6 }), 2), 12);
}

console.log('\n[4] 정근수당 지급률 / 가산금 — 별표 2');
{
  eq('1년차 10%', jeongeunRate(1), 0.10);
  eq('3년차 20%', jeongeunRate(3), 0.20);
  eq('5년차 25%', jeongeunRate(5), 0.25);
  eq('10년차 50%', jeongeunRate(10), 0.50);
  eq('가산금 4년차', jeongeunBonusMonthly(4), 30000);
  eq('가산금 8년차', jeongeunBonusMonthly(8), 50000);
  eq('가산금 12년차', jeongeunBonusMonthly(12), 60000);
  eq('가산금 18년차', jeongeunBonusMonthly(18), 80000);
  eq('가산금 22년차(+1만)', jeongeunBonusMonthly(22), 110000);
  eq('가산금 26년차(+3만)', jeongeunBonusMonthly(26), 130000);
}

console.log('\n[5] 업무지침 예시 재현');
{
  // 2024.6.1.~2026.5.31. 첫째 자녀 24개월 휴직, 2026.6.1. 복직
  const i1 = mk({ childMonths: [24], childOrder: 1, serviceYears: 10 });
  const r1 = run(i1, '2024-06-01');
  eq('휴직 종료 2026-05-31', toISO(r1.E), '2026-05-31');
  const j1 = r1.events.find(e => e.name === '정근수당' && toISO(e.date) === '2026-07-01');
  eq('첫째 자녀 -> 실근무 1개월', j1.months, 1);
  near('첫째 자녀 -> 1/6 지급', j1.amount, 3000000 * 0.5 / 6);
  // 셋째 이후면 전 기간 산입 -> 전액
  const r2 = run(mk({ childMonths: [24], childOrder: 3, serviceYears: 10 }), '2024-06-01');
  const j2 = r2.events.find(e => e.name === '정근수당' && toISO(e.date) === '2026-07-01');
  eq('셋째 이후 -> 실근무 6개월', j2.months, 6);
  near('셋째 이후 -> 전액', j2.amount, 3000000 * 0.5);
  // 기준일에 휴직 중이면 0원
  const j3 = r1.events.find(e => e.name === '정근수당' && toISO(e.date) === '2025-01-01');
  eq('기준일 휴직 중 -> 0원', j3.amount, 0);
}

console.log('\n[6] 단일 자녀 타임라인 정합성');
{
  const want = 2500000 * 3 + 2000000 * 3 + 1600000 * 6;
  const r = run(mk({ childMonths: [12] }), '2027-01-01');
  near('12개월 총액', r.totalAllowance, want);
  eq('복직일', toISO(r.returnDate), '2028-01-01');
  eq('무급 0개월', r.unpaidMonths, 0);
  // 월 중 시작이어도 총액 동일해야 함 (세그먼트 단위 확정)
  const r2 = run(mk({ childMonths: [12] }), '2027-03-17');
  near('월중 시작 총액 동일', r2.totalAllowance, want);
  // 한도 초과분 무급
  const r3 = run(mk({ childMonths: [18] }), '2027-01-01');
  eq('18개월 중 6개월 무급', r3.unpaidMonths, 6);
  near('18개월이어도 수당 12개월분', r3.totalAllowance, want);
  // 가산금·명절휴가비 손실
  near('가산금 12개월 손실', r.bonusLost, 50000 * 12, 100);
  const holLost = r.events.filter(e => e.name.startsWith('명절휴가비')).reduce((a,e)=>a+(e.full-e.amount),0);
  near('명절휴가비 2회 손실', holLost, 3000000 * 0.6 * 2);
}

console.log('\n[7] 쌍둥이 — 자녀별로 개월째가 리셋되는지');
{
  const B = 3000000;
  const twin = mk({ childCount: 2, childMonths: [6, 6], gapDays: 1 });
  const r = run(twin, '2027-01-01');

  // 자녀별 개월째가 1..6으로 각각 매겨져야 함
  const c0 = r.segs.filter(s => s.child === 0).map(s => s.m);
  const c1 = r.segs.filter(s => s.child === 1).map(s => s.m);
  eq('자녀1 개월째 1~6', c0.join(','), '1,2,3,4,5,6');
  eq('자녀2 개월째 1~6 (리셋)', c1.join(','), '1,2,3,4,5,6');

  // 6+6 총액 = (3*250 + 3*200) * 2
  const wantSplit = (2500000 * 3 + 2000000 * 3) * 2;
  near('쌍둥이 6+6 총액', r.totalAllowance, wantSplit);

  // 한 자녀 12개월 총액
  const wantSingle = 2500000 * 3 + 2000000 * 3 + 1600000 * 6;
  const rs = run(mk({ childMonths: [12] }), '2027-01-01');
  near('단일 자녀 12개월 총액', rs.totalAllowance, wantSingle);

  // 차액 = 390만원
  near('분할 이득 390만원', r.totalAllowance - rs.totalAllowance, 3900000);

  // 복직 간격이 블록 사이에 들어갔는지
  eq('블록 2개', r.blocks.length, 2);
  eq('자녀1 종료', toISO(r.blocks[0].end), '2027-06-30');
  eq('자녀2 시작(복직 1일 후)', toISO(r.blocks[1].start), '2027-07-02');

  // 세쌍둥이 4+4+4
  const tri = mk({ childCount: 3, childMonths: [4, 4, 4], gapDays: 1 });
  const rt = run(tri, '2027-01-01');
  near('세쌍둥이 4+4+4 총액', rt.totalAllowance, (2500000 * 3 + 2000000) * 3);
}

console.log('\n[8] 분할 이득 일반식 검증');
{
  // 이득 = Σ_{m=1..M} [P(m) − P(m+M)]
  for (const [B, M] of [[3000000, 6], [1800000, 6], [3000000, 4], [5000000, 3]]) {
    const i = mk({ basePay: B, childCount: 2, childMonths: [M, M], gapDays: 1 });
    const s = mk({ basePay: B, childMonths: [2 * M] });
    const gain = run(i, '2027-01-01').totalAllowance - run(s, '2027-01-01').totalAllowance;
    let formula = 0;
    for (let m = 1; m <= M; m++) {
      formula += monthlyAllowance(m, B, i).pay - monthlyAllowance(m + M, B, i).pay;
    }
    near(`B=${B / 10000}만 M=${M}: 이득 = Σ[P(m)-P(m+M)]`, gain, formula, 2);
    ok(`B=${B / 10000}만 M=${M}: 이득 >= 0`, gain >= -1, String(gain));
  }
}

console.log('\n[9] 부모 특례에서는 분할이 불리할 수 있는지 (P가 증가 구간)');
{
  // 부모 특례 상한: 250,250,300,350,400,450 -> m에 대해 증가 => 몰아쓰기가 유리
  const o = { basePay: 5000000, spouseLeave: true, spouseMonths: 3, secondTaker: true };
  const split = run(mk({ ...o, childCount: 2, childMonths: [3, 3], gapDays: 1 }), '2027-01-01');
  const whole = run(mk({ ...o, childMonths: [6] }), '2027-01-01');
  ok('부모특례 3+3 < 6개월 몰아쓰기',
     split.totalAllowance < whole.totalAllowance,
     `${Math.round(split.totalAllowance)} vs ${Math.round(whole.totalAllowance)}`);
}

console.log('\n[10] 최적 배분 탐색 (A: 수당 총액 기준)');
{
  const i = mk({ childCount: 2, childMonths: [12, 0], gapDays: 1, serviceYears: 10 });
  const plan = optimizePlan(i, parse('2027-03-17'));
  eq('총 개월 보존', plan.bestAlloc.alloc.reduce((a, b) => a + b, 0), 12);
  eq('최적 배분이 균등(6+6)', plan.bestAlloc.alloc.join('+'), '6+6');
  ok('전수 탐색 수행', plan.exhaustive === true);
  near('배분 이득 = 390만원', plan.allocGain, 3900000, 2);
  console.log('       현재 ' + plan.current.alloc.join('+') +
    '  수당 ' + Math.round(plan.current.allowance).toLocaleString());
  console.log('       최적배분 ' + plan.bestAlloc.alloc.join('+') +
    '  수당 ' + Math.round(plan.bestAlloc.allowance).toLocaleString() +
    '  (+' + Math.round(plan.allocGain).toLocaleString() + ')');
  console.log('       시작일 ' + toISO(plan.bestStart.start) +
    '  상여금개선 +' + Math.round(plan.startGain).toLocaleString() +
    '  | 추가전략 +' + Math.round(plan.extraGain).toLocaleString());

  // 부모 특례: 상한이 올라가는 구조라 '몰아쓰기'가 유리해야 함
  const i2 = mk({ childCount: 2, childMonths: [3, 3], gapDays: 1, basePay: 5000000,
                  spouseLeave: true, spouseMonths: 3, secondTaker: true, serviceYears: 10 });
  const p2 = optimizePlan(i2, parse('2027-03-17'));
  eq('부모특례 -> 몰아쓰기(6+0)', p2.bestAlloc.alloc.join('+'), '6+0');
  ok('부모특례 P(m) 증가 구간 감지', payCurveShape(i2).increasing === true);
  ok('일반 사례 P(m) 비증가', payCurveShape(i).increasing === false);

  // 단일 자녀면 배분 선택지가 하나
  const i3 = mk({ childCount: 1, childMonths: [12], serviceYears: 10 });
  const p3 = optimizePlan(i3, parse('2027-03-17'));
  eq('단일 자녀 배분 1개', p3.byAlloc.length, 1);
  eq('단일 자녀 배분 이득 0', Math.round(p3.allocGain), 0);
  ok('단일 자녀 수당 총액 불변(시작일 무관)',
     Math.abs(p3.bestStart.allowance - p3.bestAlloc.allowance) < 2);
}

console.log('\n[11] 세쌍둥이 배분');
{
  const i = mk({ childCount: 3, childMonths: [12, 0, 0], gapDays: 1, serviceYears: 10 });
  const plan = optimizePlan(i, parse('2027-03-17'));
  eq('세쌍둥이 12개월 최적 배분', plan.bestAlloc.alloc.join('+'), '4+4+4');
  console.log('       최적 ' + plan.bestAlloc.alloc.join('+') +
    '  수당 ' + Math.round(plan.bestAlloc.allowance).toLocaleString() +
    '  (12+0+0 대비 +' + Math.round(plan.allocGain).toLocaleString() + ')');
}

console.log('\n[12] 회사원 — 고용보험법 시행령 §95');
{
  const P = (o) => mk({ regime: 'private', ...o });
  const B = 3000000;
  const p = P({});
  // 일반 급여는 공무원과 금액 구조가 같다
  eq('회사원 1개월째 250만', monthlyAllowance(1, B, p).pay, 2500000);
  eq('회사원 4개월째 200만', monthlyAllowance(4, B, p).pay, 2000000);
  eq('회사원 7개월째 160만', monthlyAllowance(7, B, p).pay, 1600000);
  eq('회사원 하한 70만원', monthlyAllowance(7, 800000, p).pay, 700000);
  const rPub = run(mk({ childMonths: [12] }), '2027-01-01');
  const rPri = run(P({ childMonths: [12] }), '2027-01-01');
  near('일반 급여 총액은 두 제도가 동일', rPri.totalAllowance, rPub.totalAllowance, 2);

  // 피보험 단위기간 미충족 -> 급여 0
  const rNo = run(P({ childMonths: [12], eligible: false }), '2027-01-01');
  eq('180일 미충족 -> 급여 0원', Math.round(rNo.totalAllowance), 0);
  eq('180일 미충족 -> 전 기간 무급', rNo.unpaidMonths, 12);

  // 법정 상여금 없음: 입력이 없으면 상여금 이벤트도 없음
  eq('회사원 기본 상여금 이벤트 0건', rPri.events.length, 0);
  ok('공무원은 법정 상여금 이벤트 존재', rPub.events.length > 0, String(rPub.events.length));

  // 육아휴직 전 기간이 근속기간에 포함 -> 실근무 간주 한도 없음
  eq('회사원 실근무 간주 한도 = 무제한', accrualLimitMonths(P({}), 24), Infinity);
  eq('공무원 첫째 자녀 한도 = 12개월', accrualLimitMonths(mk({ childOrder: 1 }), 24), 12);
}

console.log('\n[13] 부모 특례 사다리 — 제도 간 차이');
{
  const B = 5000000;
  // 내 6개월 + 배우자 3개월
  const pub = mk({ childMonths: [6], spouseLeave: true, spouseMonths: 3, secondTaker: true });
  const pri = mk({ regime: 'private', childMonths: [6], spouseLeave: true, spouseMonths: 3, secondTaker: true });

  // 공무원: 배우자 기간과 무관하게 개월째로 사다리 적용 (§11의3②1가)
  eq('공무원 3개월째 300만', monthlyAllowance(3, B, pub, 6).pay, 3000000);
  eq('공무원 4개월째 350만', monthlyAllowance(4, B, pub, 6).pay, 3500000);
  eq('공무원 6개월째 450만', monthlyAllowance(6, B, pub, 6).pay, 4500000);

  // 회사원: 사다리 길이 = min(6, 3) = 3 -> 4개월째부터 일반 급여(상한 200만)
  eq('회사원 2개월째 250만', monthlyAllowance(2, B, pri, 6).pay, 2500000);
  eq('회사원 3개월째 300만 (사다리 끝)', monthlyAllowance(3, B, pri, 6).pay, 3000000);
  eq('회사원 4개월째 200만 (일반으로 복귀)', monthlyAllowance(4, B, pri, 6).pay, 2000000);
  eq('회사원 7개월째 160만', monthlyAllowance(7, B, pri, 6).pay, 1600000);

  // 고용노동부 답변: "母 6개월 + 父 3개월 : 각각 최대 월 300만원"
  let maxPri = 0;
  for (let m = 1; m <= 6; m++) maxPri = Math.max(maxPri, monthlyAllowance(m, B, pri, 6).pay);
  eq('회사원 최대 월지급액 300만원', maxPri, 3000000);

  // 부모 모두 6개월이면 두 제도가 같아진다
  const pub6 = mk({ childMonths: [6], spouseLeave: true, spouseMonths: 6, secondTaker: true });
  const pri6 = mk({ regime: 'private', childMonths: [6], spouseLeave: true, spouseMonths: 6, secondTaker: true });
  for (let m = 1; m <= 6; m++) {
    eq(`부모 6+6 ${m}개월째 일치`,
       monthlyAllowance(m, B, pri6, 6).pay, monthlyAllowance(m, B, pub6, 6).pay);
  }
}

console.log('\n[14] 회사원 상여금 — 회사 규정 반영');
{
  const mkP = (o) => mk({ regime: 'private', childMonths: [12],
    regCount: 2, regAmount: 1500000, holAmount: 1000000, ...o });

  // 지급일 현재 재직자만 -> 휴직 중 지급일은 전부 미지급
  const rOn = run(mkP({ bonusRule: 'onDuty' }), '2027-01-01');
  const during = rOn.events.filter(e => e.date >= rOn.S && e.date <= rOn.E);
  ok('재직자 조건: 휴직 중 상여금 전부 0원',
     during.length > 0 && during.every(e => e.amount === 0), String(during.length));

  // 전액 지급 규정 -> 휴직 중에도 전액
  const rFull = run(mkP({ bonusRule: 'full' }), '2027-01-01');
  const duringF = rFull.events.filter(e => e.date >= rFull.S && e.date <= rFull.E);
  ok('전액 규정: 휴직 중에도 전액', duringF.every(e => e.amount === e.full));
  eq('전액 규정이면 상여금 손실 0', Math.round(rFull.eventLost), 0);

  // 비례 지급: 휴직 중 지급분은 0, '대상기간이 휴직에 걸친' 복직 후 지급분은 부분 지급.
  // 복직 후 상여금까지 깎이므로 총손실이 재직자 조건보다 클 수도 있다.
  const rPro = run(mkP({ bonusRule: 'prorate' }), '2027-01-01');
  ok('비례 규정: 손실 > 0', rPro.eventLost > 0, String(Math.round(rPro.eventLost)));
  // 휴직 중 지급분은 모두 감액되고, 대상기간이 '전부' 휴직인 건은 0원이 된다.
  // (휴직 시작 직후 지급분은 대상기간에 휴직 전 근무가 섞여 있어 부분 지급)
  const inLeave = rPro.events.filter(e => e.date >= rPro.S && e.date <= rPro.E);
  ok('비례 규정: 휴직 중 지급분은 모두 감액', inLeave.length > 0 && inLeave.every(e => e.amount < e.full - 1));
  ok('비례 규정: 대상기간 전부 휴직이면 0원', inLeave.some(e => e.amount < 1),
     inLeave.map(e => `${toISO(e.date)}:${Math.round(e.amount)}`).join(' '));
  const partial = rPro.events.find(e => e.date > rPro.E && e.amount > 0 && e.amount < e.full - 1);
  ok('비례 규정: 복직 후 지급분은 부분 지급', !!partial,
     partial ? `${toISO(partial.date)} ${Math.round(partial.amount)}/${partial.full}` : '없음');
  // 재직자 조건에서는 복직 후 지급분이 전액
  const afterOn = rOn.events.filter(e => e.date > rOn.E);
  ok('재직자 조건: 복직 후 지급분은 전액',
     afterOn.length > 0 && afterOn.every(e => e.amount === e.full));
}

console.log('\n[15] 출산전후휴가 급여 (회사원)');
{
  // 통상임금이 상한보다 높은 경우 -> 상한 적용 + 유급 구간 차액은 사업주
  const hi = mk({ regime: 'private', basePay: 4000000 });
  const mp = maternityPay(hi, maternityLeave(hi));
  eq('90일 기준', mp.total, 90);
  eq('유급 의무 60일', mp.paid, 60);
  ok('상한 적용됨', mp.capped === true);
  const cap = maternityCapFor(maternityLeave(hi).start.getFullYear()).cap;
  eq('적용 상한 = 2027년 고시(잠정)', cap, 2250000);
  near('고용보험 급여 = 상한/30 × 90일', mp.benefit, (cap / 30) * 90, 1);
  near('사업주 차액 = (통상임금-상한)/30 × 60일',
       mp.employerTopUp, ((4000000 - cap) / 30) * 60, 1);

  // 통상임금이 상한보다 낮으면 차액 없음
  const lo = mk({ regime: 'private', basePay: 1800000 });
  const mp2 = maternityPay(lo, maternityLeave(lo));
  ok('상한 미적용', mp2.capped === false);
  eq('차액 없음', Math.round(mp2.employerTopUp), 0);
  near('급여 = 통상임금/30 × 90일', mp2.benefit, (1800000 / 30) * 90, 1);

  // 공무원은 출산휴가 급여를 따로 계산하지 않는다(봉급 전액)
  eq('공무원은 null', maternityPay(mk({}), maternityLeave(mk({}))), null);

  // 다태아는 120일 / 유급 75일
  const tw = mk({ regime: 'private', birthType: 'multi', preDays: 60 });
  const mp3 = maternityPay(tw, maternityLeave(tw));
  eq('다태아 120일', mp3.total, 120);
  eq('다태아 유급 75일', mp3.paid, 75);
}

console.log('\n[16] 확인 필요 조사 결과 반영 검증');
{
  // #1 봉급표 — 인사혁신처 공표표 파싱값
  ok('#1 봉급표 내장', typeof PAY_TABLE === 'object' && Object.keys(PAY_TABLE).length >= 10,
     String(Object.keys(PAY_TABLE || {}).length) + '개 직종');
  eq('#1 일반직 9급 1호봉', PAY_TABLE['일반직']['9급·1등급'][0], 2133000);
  eq('#1 일반직 6급 1호봉', PAY_TABLE['일반직']['6급·4등급'][0], 2389500);
  eq('#1 일반직 7급 1호봉', PAY_TABLE['일반직']['7급·3등급'][0], 2317100);
  eq('#1 교원 1호봉', PAY_TABLE['교원(유초중고)']['봉급'][0], 2041500);
  eq('#1 교원 40호봉', PAY_TABLE['교원(유초중고)']['봉급'][39], 6205700);
  ok('#1 지도직 포함', !!PAY_TABLE['지도직'] && !!PAY_TABLE['지도직']['지도관']);
  // 2025년 9급 1호봉 2,060,100 × 1.035(2026년 인상률 3.5%) ≈ 2,133,000
  near('#1 인상률 3.5% 교차검증', PAY_TABLE['일반직']['9급·1등급'][0], 2060100 * 1.035, 1500);

  // #9 명절 날짜 2029~2032
  for (const y of [2029, 2030, 2031, 2032]) ok(`#9 ${y}년 명절 등록`, !!HOLIDAYS[y]);
  eq('#9 2029년 설날', HOLIDAYS[2029].seol, '2029-02-13');
  eq('#9 2032년 추석', HOLIDAYS[2032].chuseok, '2032-09-19');
  ok('#9 2029년 이후는 미검증 표시', HOLIDAYS[2029].verified === false);

  // #19 연도별 출산휴가 급여 상한
  eq('#19 2026년 상한 220만', maternityCapFor(2026).cap, 2200000);
  eq('#19 2027년 상한 225만(잠정)', maternityCapFor(2027).cap, 2250000);
  ok('#19 2027년 잠정 표시', maternityCapFor(2027).provisional === true);
  ok('#19 2026년은 확정', maternityCapFor(2026).provisional === false);
  eq('#19 범위 밖 연도는 최근값으로 클램프', maternityCapFor(2035).cap, 2250000);

  // #15 출산이 늦어 연장된 기간은 무급 (고용노동부 행정해석)
  const late = mk({ regime: 'private', basePay: 1800000,
                    expectedBirth: parse('2027-05-01'), actualBirth: parse('2027-05-11') });
  const mlLate = maternityLeave(late), mpLate = maternityPay(late, mlLate);
  eq('#15 총 휴가일수 100일(연장)', mpLate.total, 100);
  eq('#15 급여 대상은 법정 90일까지', mpLate.paidPeriod, 90);
  eq('#15 초과 10일은 무급', mpLate.unpaidExtra, 10);
  near('#15 급여 = 통상임금/30 × 90일 (연장분 제외)', mpLate.benefit, (1800000 / 30) * 90, 1);
  // 제때 출산하면 연장도 무급분도 없다
  const onTime = mk({ regime: 'private', basePay: 1800000 });
  const mpOn = maternityPay(onTime, maternityLeave(onTime));
  eq('#15 정상 출산이면 무급 초과분 0', mpOn.unpaidExtra, 0);
}

console.log(`\n=== ${pass} passed, ${fail} failed ===`);
process.exit(fail ? 1 : 0);

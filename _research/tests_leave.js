// 연가·병가 / 공휴일 엔진 검증 — tests.js 뒤에 이어 붙여 실행된다
console.log('\n[17] 공휴일 엔진 — 관공서의 공휴일에 관한 규정 §2·§3');
{
  const H = (iso) => holidayName(parse(iso));
  // 고정 공휴일
  eq('신정', H('2027-01-01'), '신정');
  eq('3·1절', H('2027-03-01'), '3·1절');
  eq('어린이날', H('2027-05-05'), '어린이날');
  eq('현충일', H('2027-06-06'), '현충일');
  eq('제헌절(2026년 부활)', H('2027-07-17'), '제헌절');
  ok('2025년에는 제헌절 없음', H('2025-07-17') === null);
  eq('광복절', H('2027-08-15'), '광복절');
  eq('개천절', H('2027-10-03'), '개천절');
  eq('한글날', H('2027-10-09'), '한글날');
  eq('기독탄신일', H('2027-12-25'), '기독탄신일');

  // 음력 공휴일 + 연휴
  eq('2027 설날', H('2027-02-07'), '설날');
  eq('2027 설날 전날', H('2027-02-06'), '설날 연휴');
  eq('2027 설날 다음날', H('2027-02-08'), '설날 연휴');
  eq('2027 추석', H('2027-09-15'), '추석');
  eq('2027 부처님오신날', H('2027-05-13'), '부처님오신날');

  // 대체공휴일 — 2027-02-07(설날)은 일요일 → 연휴 뒤 첫 비공휴일(2/9 화)이 대체공휴일
  eq('2027 설날이 일요일', parse('2027-02-07').getDay(), 0);
  ok('2027 설날 대체공휴일 존재', /설날 대체공휴일/.test(H('2027-02-09') || ''), H('2027-02-09'));
  // 2027-08-15(광복절)은 일요일 → 8/16 월요일이 대체공휴일
  eq('2027 광복절이 일요일', parse('2027-08-15').getDay(), 0);
  ok('2027 광복절 대체공휴일', /광복절 대체공휴일/.test(H('2027-08-16') || ''), H('2027-08-16'));
  // 2027-10-09(한글날)은 토요일 → 10/11 월요일
  eq('2027 한글날이 토요일', parse('2027-10-09').getDay(), 6);
  ok('2027 한글날 대체공휴일', /한글날 대체공휴일/.test(H('2027-10-11') || ''), H('2027-10-11'));
  // 신정·현충일은 대체 대상이 아니다
  ok('신정은 대체 없음', ![...holidaysOf(2028).values()].some(v => v.startsWith('신정 대체')));
  ok('현충일은 대체 없음', ![...holidaysOf(2027).values()].some(v => v.startsWith('현충일 대체')));

  // 평일은 공휴일이 아니다
  ok('평범한 평일', H('2027-03-10') === null);
  ok('주말 판정', isWeekend(parse('2027-03-13')) && isWeekend(parse('2027-03-14')));
  ok('토·일·공휴일은 휴가 일수 미산입 대상', isNonCount(parse('2027-03-01')) && isNonCount(parse('2027-03-13')));
}

console.log('\n[18] 연가·병가 일수 → 달력 날짜 환산 (복무규정 §22)');
{
  const L = (o) => mk({
    annualLeft: 0, annualPlan: 0, sickUsed: 0, sickPlan: 0,
    sickCert: false, sickOfficial: false, leavePlace: 'between', ...o });

  // 연가 5일을 월요일부터 → 그 주 금요일에 끝난다
  const mon = parse('2027-03-08');
  eq('2027-03-08은 월요일', mon.getDay(), 1);
  const sp = leaveSpan(mon, 5, false);
  eq('연가 5일 → 3/12(금) 종료', toISO(sp.end), '2027-03-12');
  eq('달력 5일', sp.calendarDays, 5);

  // 연가 10일을 월요일부터 → 주말 2일을 건너뛰어 2주 뒤 금요일
  const sp2 = leaveSpan(mon, 10, false);
  eq('연가 10일 → 3/19(금) 종료', toISO(sp2.end), '2027-03-19');
  eq('달력 12일(주말 2일 포함)', sp2.calendarDays, 12);
  eq('건너뛴 날 2일', sp2.skipped.length, 2);

  // 공휴일이 끼면 그만큼 더 밀린다 — 2/22(월)부터 10일이면 3·1절(월)을 넘어간다
  const feb22 = parse('2027-02-22');
  eq('2027-02-22는 월요일', feb22.getDay(), 1);
  eq('2027-03-01은 월요일', parse('2027-03-01').getDay(), 1);
  const sp3 = leaveSpan(feb22, 10, false);
  ok('3·1절을 건너뛴다', sp3.skipped.some(x => x.name === '3·1절'), JSON.stringify(sp3.skipped.map(x => x.name)));
  // 근무일: 2/22~26(5) + 3/2~5(4) + 3/8(1) = 10 → 3/8 종료
  eq('연가 10일 → 3/8(월) 종료', toISO(sp3.end), '2027-03-08');
  eq('건너뛴 날 5일(주말 4 + 3·1절 1)', sp3.skipped.length, 5);
  // 5일만 쓰면 3·1절 전에 끝난다
  eq('연가 5일 → 2/26(금) 종료', toISO(leaveSpan(feb22, 5, false).end), '2027-02-26');

  // countAllDays=true 면 토·일·공휴일도 센다
  const sp4 = leaveSpan(mon, 10, true);
  eq('전부 산입 시 10일 = 달력 10일', sp4.calendarDays, 10);
  eq('전부 산입 시 3/17 종료', toISO(sp4.end), '2027-03-17');
}

console.log('\n[19] 병가 규정 — §17⑤ 연가 차감 · §18 한도 · §22 단서');
{
  const L = (o) => mk({
    annualLeft: 20, annualPlan: 0, sickUsed: 0, sickPlan: 0,
    sickCert: false, sickOfficial: false, leavePlace: 'between', ...o });

  // 진단서 없이 병가 10일 → 6일 초과분 4일이 연가에서 차감
  const b1 = leaveBudget(L({ sickPlan: 10, annualPlan: 20 }));
  eq('연가 차감 4일', b1.deductFromAnnual, 4);
  eq('쓸 수 있는 연가 16일', b1.annualUsable, 16);
  ok('진단서 필요 경고', b1.needCert === true);

  // 진단서가 있으면 차감하지 않는다
  const b2 = leaveBudget(L({ sickPlan: 10, annualPlan: 20, sickCert: true }));
  eq('진단서 있으면 차감 0', b2.deductFromAnnual, 0);
  eq('연가 20일 그대로', b2.annualUsable, 20);
  ok('진단서 경고 없음', b2.needCert === false);

  // 6일 이하면 차감 없음
  eq('병가 6일은 차감 0', leaveBudget(L({ sickPlan: 6 })).deductFromAnnual, 0);
  eq('병가 7일은 차감 1', leaveBudget(L({ sickPlan: 7 })).deductFromAnnual, 1);

  // 이미 쓴 병가가 6일을 넘겼으면 추가분 전체가 차감
  eq('기존 8일 + 추가 5일 → 추가분 5일 전부 차감',
     leaveBudget(L({ sickUsed: 8, sickPlan: 5 })).deductFromAnnual, 5);

  // 한도: 일반 60일 / 공무상 180일
  eq('일반병가 한도 60일', leaveBudget(L({ sickPlan: 10 })).sickCap, 60);
  eq('공무상 병가 한도 180일', leaveBudget(L({ sickPlan: 10, sickOfficial: true })).sickCap, 180);
  eq('한도 초과 5일', leaveBudget(L({ sickUsed: 55, sickPlan: 10 })).sickOver, 5);
  eq('한도 내면 초과 0', leaveBudget(L({ sickUsed: 40, sickPlan: 10 })).sickOver, 0);
  // 공무상 병가는 연가에서 차감하지 않는다(§17⑤는 §18①만 대상)
  eq('공무상 병가는 연가 차감 없음',
     leaveBudget(L({ sickPlan: 30, sickOfficial: true })).deductFromAnnual, 0);

  // §22 단서 — 같은 연도 병가 30일 이상이면 토·일·공휴일 산입
  ok('병가 29일은 미산입', leaveBudget(L({ sickPlan: 29, sickCert: true })).sickCountsAllDays === false);
  ok('병가 30일은 산입', leaveBudget(L({ sickPlan: 30, sickCert: true })).sickCountsAllDays === true);
  ok('기존 20 + 추가 10 = 30일도 산입',
     leaveBudget(L({ sickUsed: 20, sickPlan: 10, sickCert: true })).sickCountsAllDays === true);

  // 회사원은 병가가 법정 제도가 아니다
  const p = leaveBudget(mk({ regime: 'private', annualLeft: 15, annualPlan: 15,
    sickUsed: 0, sickPlan: 0, sickCert: false, sickOfficial: false, leavePlace: 'between' }));
  eq('회사원 병가 한도 0', p.sickCap, 0);
  eq('회사원 연가 차감 없음', p.deductFromAnnual, 0);
}

console.log('\n[20] 연가+병가 합산 구간 / 육아휴직 시작일 연기');
{
  const L = (o) => mk({
    annualLeft: 21, annualPlan: 21, sickUsed: 0, sickPlan: 0,
    sickCert: false, sickOfficial: false, leavePlace: 'between', ...o });

  // 연가 21일 + 병가 10일(진단서 있음)을 출산휴가 뒤에 붙인다
  const i = L({ sickPlan: 10, sickCert: true });
  const ml = maternityLeave(i);
  eq('출산휴가 종료 2027-06-14', toISO(ml.end), '2027-06-14');
  const plan = combinedLeavePlan(i, addDays(ml.end, 1));
  eq('블록 2개(연가·병가)', plan.blocks.length, 2);
  eq('차감 합계 31일', plan.totalDays, 31);
  ok('달력 일수가 차감 일수보다 큼', plan.calendarDays > plan.totalDays,
     `달력 ${plan.calendarDays}일 / 차감 ${plan.totalDays}일`);
  eq('연가 21일', plan.blocks[0].days, 21);
  eq('병가 10일', plan.blocks[1].days, 10);
  ok('병가가 연가 뒤에 이어짐', plan.blocks[1].start > plan.blocks[0].end);
  console.log(`       연가 ${toISO(plan.blocks[0].start)}~${toISO(plan.blocks[0].end)}`
    + ` · 병가 ${toISO(plan.blocks[1].start)}~${toISO(plan.blocks[1].end)}`
    + ` → 달력 ${plan.calendarDays}일`);

  // 병가 30일 이상이면 병가 구간은 달력=차감
  const i2 = L({ annualPlan: 0, sickPlan: 30, sickCert: true });
  const p2 = combinedLeavePlan(i2, addDays(maternityLeave(i2).end, 1));
  eq('병가 30일 구간은 달력 30일', p2.calendarDays, 30);

  // 연가만 쓰면 블록 1개
  const p3 = combinedLeavePlan(L({ annualPlan: 5 }), parse('2027-03-08'));
  eq('블록 1개', p3.blocks.length, 1);
  eq('연가 5일 → 3/12 종료', toISO(p3.blocks[0].end), '2027-03-12');

  // 아무것도 안 쓰면 빈 계획
  eq('0일이면 블록 없음', combinedLeavePlan(L({ annualPlan: 0 }), parse('2027-03-08')).blocks.length, 0);
}

console.log('\n[21] 연가 일수 테이블');
{
  // 공무원 §15①
  eq('6개월차 11일', annualLeaveDays(0.5), 11);
  eq('1년차 15일', annualLeaveDays(1), 15);
  eq('2년차 15일', annualLeaveDays(2), 15);
  eq('3년차 16일', annualLeaveDays(3), 16);
  eq('4년차 17일', annualLeaveDays(4), 17);
  eq('5년차 20일', annualLeaveDays(5), 20);
  eq('6년차 21일', annualLeaveDays(6), 21);
  eq('20년차도 21일', annualLeaveDays(20), 21);
  // 회사원 근로기준법 §60①④
  eq('1년 미만 0일(월 개근 별도)', annualLeaveDaysPrivate(0.5), 0);
  eq('1년차 15일', annualLeaveDaysPrivate(1), 15);
  eq('3년차 16일', annualLeaveDaysPrivate(3), 16);
  eq('5년차 17일', annualLeaveDaysPrivate(5), 17);
  eq('21년차 25일 한도', annualLeaveDaysPrivate(21), 25);
  eq('30년차도 25일', annualLeaveDaysPrivate(30), 25);
}

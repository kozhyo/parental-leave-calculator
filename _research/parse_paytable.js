#!/usr/bin/env node
/**
 * 인사혁신처 "직종별 공무원 봉급표" 페이지 HTML → 구조화 JSON
 *   node _research/parse_paytable.js <in.html> <out.json>
 *
 * WebFetch 요약기가 열(계급) 정렬을 틀리게 읽은 적이 있어, 표를 직접 파싱한다.
 * colspan/rowspan 을 펼쳐 행렬을 복원한 뒤 '호봉 × 계급' 으로 재구성한다.
 */
const fs = require('fs');

const dec = (s) => s
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/<br\s*\/?>/gi, ' ');
const strip = (s) => dec(s).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

/** <table> 한 개를 2차원 배열로 (colspan/rowspan 펼침) */
function parseTable(tableHtml) {
  const rows = [...tableHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map(m => m[1]);
  const grid = [];
  const pending = {};           // col -> {text, left}
  rows.forEach((rowHtml, r) => {
    grid[r] = grid[r] || [];
    let c = 0;
    const put = (text) => {
      while (grid[r][c] !== undefined) c++;
      grid[r][c] = text;
    };
    // 이전 행에서 rowspan 으로 내려온 칸 먼저 채운다
    for (const col of Object.keys(pending).map(Number).sort((a, b) => a - b)) {
      if (pending[col].left > 0) { grid[r][col] = pending[col].text; pending[col].left--; }
      if (pending[col].left <= 0) delete pending[col];
    }
    for (const cell of rowHtml.matchAll(/<t[dh]([^>]*)>([\s\S]*?)<\/t[dh]>/gi)) {
      const attrs = cell[1], text = strip(cell[2]);
      const cs = Number((attrs.match(/colspan\s*=\s*"?(\d+)/i) || [])[1] || 1);
      const rs = Number((attrs.match(/rowspan\s*=\s*"?(\d+)/i) || [])[1] || 1);
      for (let i = 0; i < cs; i++) {
        while (grid[r][c] !== undefined) c++;
        grid[r][c] = text;
        if (rs > 1) pending[c] = { text, left: rs - 1 };
        c++;
      }
    }
  });
  return grid.map(r => Array.from(r, v => v === undefined ? '' : v));
}

const src = fs.readFileSync(process.argv[2], 'utf8');
const tables = [...src.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/gi)].map(m => m[0]);

const out = {};
for (const t of tables) {
  const grid = parseTable(t);
  if (grid.length < 3) continue;
  // 표 제목: caption 또는 summary
  const cap = (t.match(/<caption[^>]*>([\s\S]*?)<\/caption>/i) || [])[1];
  const summary = (t.match(/summary\s*=\s*"([^"]*)"/i) || [])[1];
  const title = strip(cap || summary || '');

  /* '호봉' 열 찾기.
     - 헤더에 공백이 섞여 있다("계 급 호 봉") → 공백 제거 후 비교
     - 교원 봉급표처럼 (호봉|봉급) 쌍이 좌우로 두 번 반복되는 표가 있다
       → 호봉 열을 전부 찾아 각각 "그 다음 호봉 열 직전"까지를 값 열로 묶는다 */
  const header = grid[0];
  const norm = (s) => String(s || '').replace(/\s+/g, '');
  const stepCols = header.map((h, i) => norm(h).includes('호봉') ? i : -1).filter(i => i >= 0);
  if (!stepCols.length) continue;

  const groups = stepCols.map((sc, gi) => {
    const end = (gi + 1 < stepCols.length) ? stepCols[gi + 1] : header.length;
    return { stepCol: sc, valueCols: header.map((h, i) => ({ i, name: norm(h) }))
      .filter(c => c.i > sc && c.i < end && c.name) };
  }).filter(g => g.valueCols.length);
  if (!groups.length) continue;

  // 쌍이 반복되는 표는 값 열 이름이 같으므로(예: '봉급') 하나로 합친다
  const colNames = [...new Set(groups.flatMap(g => g.valueCols.map(c => c.name)))];
  const byStep = new Map();
  for (let r = 1; r < grid.length; r++) {
    for (const g of groups) {
      // 호봉 칸은 "1" 또는 "1 호봉" 두 가지 형태로 온다
      const sm = String(grid[r][g.stepCol] || '').match(/^\s*(\d+)\s*(?:호\s*봉)?\s*$/);
      if (!sm) continue;
      const step = Number(sm[1]);
      const rec = byStep.get(step) || { step };
      for (const c of g.valueCols) {
        const v = (grid[r][c.i] || '').replace(/[,\s]/g, '');
        if (/^\d+$/.test(v)) rec[c.name] = Number(v);
      }
      byStep.set(step, rec);
    }
  }
  const rowsOut = [...byStep.values()].sort((a, b) => a.step - b.step);
  if (rowsOut.length) out[title || `표${Object.keys(out).length + 1}`] = { columns: colNames, rows: rowsOut };
}

fs.writeFileSync(process.argv[3], JSON.stringify(out, null, 2), 'utf8');
console.log(`표 ${Object.keys(out).length}개 추출`);
for (const [k, v] of Object.entries(out)) {
  console.log(`  · ${k.slice(0, 50)} — ${v.rows.length}행 × [${v.columns.join(', ')}]`);
}

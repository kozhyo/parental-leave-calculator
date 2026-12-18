// 기획안.md -> 기획안.html 변환기 (의존성 없음)
// 지원: h1~h4, 표(GFM), 코드블록, 인용, 목록, 굵게, 인라인코드, 링크, 구분선
const fs = require('fs');
const path = require('path');

const src = process.argv[2];
const out = process.argv[3];
const md = fs.readFileSync(src, 'utf8').replace(/\r\n/g, '\n');

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function inline(s) {
  let t = esc(s);
  t = t.replace(/`([^`]+)`/g, (_, c) => `<code>${c}</code>`);
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, a, b) => `<a href="${b}" target="_blank" rel="noopener">${a}</a>`);
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/(?<!\w)_([^_]+)_(?!\w)/g, '<em>$1</em>');
  t = t.replace(/<br>/g, '<br>');
  return t;
}

const lines = md.split('\n');
const html = [];
let i = 0;

function isTableSep(l) {
  return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
}
function splitRow(l) {
  let s = l.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|')) s = s.slice(0, -1);
  return s.split('|').map((c) => c.trim());
}

while (i < lines.length) {
  const line = lines[i];

  // 코드블록
  if (/^```/.test(line)) {
    const lang = line.replace(/^```/, '').trim();
    const buf = [];
    i++;
    while (i < lines.length && !/^```/.test(lines[i])) { buf.push(lines[i]); i++; }
    i++;
    html.push(`<pre class="code"${lang ? ` data-lang="${esc(lang)}"` : ''}><code>${esc(buf.join('\n'))}</code></pre>`);
    continue;
  }

  // 구분선
  if (/^---+\s*$/.test(line)) { html.push('<hr>'); i++; continue; }

  // 제목
  const h = line.match(/^(#{1,6})\s+(.*)$/);
  if (h) {
    const lv = h[1].length;
    const text = inline(h[2]);
    const id = h[2].replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase();
    html.push(`<h${lv} id="${id}">${text}</h${lv}>`);
    i++;
    continue;
  }

  // 표
  if (/\|/.test(line) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
    const head = splitRow(line);
    i += 2;
    const rows = [];
    while (i < lines.length && /\|/.test(lines[i]) && lines[i].trim() !== '') {
      rows.push(splitRow(lines[i]));
      i++;
    }
    html.push('<div class="tablewrap"><table>');
    html.push('<thead><tr>' + head.map((c) => `<th>${inline(c)}</th>`).join('') + '</tr></thead>');
    html.push('<tbody>' + rows.map((r) => '<tr>' + r.map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') + '</tbody>');
    html.push('</table></div>');
    continue;
  }

  // 인용
  if (/^>\s?/.test(line)) {
    const buf = [];
    while (i < lines.length && (/^>\s?/.test(lines[i]) || (buf.length && lines[i].trim() === '' && /^>\s?/.test(lines[i + 1] || '')))) {
      buf.push(lines[i].replace(/^>\s?/, ''));
      i++;
    }
    const inner = buf.join('\n').split(/\n{2,}/).map((p) => `<p>${inline(p.replace(/\n/g, ' '))}</p>`).join('');
    html.push(`<blockquote>${inner}</blockquote>`);
    continue;
  }

  // 목록 (중첩 1단계까지)
  if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
    const ordered = /^\s*\d+\.\s+/.test(line);
    const items = [];
    while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) {
      const indent = lines[i].match(/^(\s*)/)[1].length;
      const content = lines[i].replace(/^\s*([-*]|\d+\.)\s+/, '');
      items.push({ indent, content });
      i++;
    }
    const base = Math.min(...items.map((it) => it.indent));
    let res = `<${ordered ? 'ol' : 'ul'}>`;
    let open = false;
    for (const it of items) {
      if (it.indent > base) {
        if (!open) { res += '<ul>'; open = true; }
        res += `<li>${inline(it.content)}</li>`;
      } else {
        if (open) { res += '</ul>'; open = false; }
        res += `<li>${inline(it.content)}</li>`;
      }
    }
    if (open) res += '</ul>';
    res += `</${ordered ? 'ol' : 'ul'}>`;
    html.push(res);
    continue;
  }

  // 빈 줄
  if (line.trim() === '') { i++; continue; }

  // 문단
  const buf = [line];
  i++;
  while (i < lines.length && lines[i].trim() !== '' && !/^(#{1,6}\s|```|>|---+\s*$|\s*([-*]|\d+\.)\s)/.test(lines[i]) && !(/\|/.test(lines[i]) && isTableSep(lines[i + 1] || ''))) {
    buf.push(lines[i]);
    i++;
  }
  html.push(`<p>${inline(buf.join(' '))}</p>`);
}

// 목차 생성
const toc = [];
const hRe = /<h([23]) id="([^"]+)">([\s\S]*?)<\/h[23]>/g;
let m;
const joined = html.join('\n');
while ((m = hRe.exec(joined)) !== null) {
  toc.push({ lv: Number(m[1]), id: m[2], text: m[3].replace(/<[^>]+>/g, '') });
}
const tocHtml = toc.map((t) => `<a class="lv${t.lv}" href="#${t.id}">${t.text}</a>`).join('');

const doc = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>기획·조사 문서 — 육아휴직 급여·상여금 계산기</title>
<meta name="description" content="육아휴직 급여·상여금 계산기의 법령 근거, 계산 로직, 확인 필요 항목과 출처를 모두 공개한 기획·조사 문서.">
<meta name="robots" content="noindex,nofollow">
<meta name="theme-color" content="#1f5fa8" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#14171a" media="(prefers-color-scheme: dark)">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<style>
  :root {
    --bg: #f7f8fa; --panel: #ffffff; --ink: #1c2024; --muted: #5b6672;
    --line: #e3e7ec; --accent: #1f5fa8; --accent-soft: #eaf1fa;
    --warn-bg: #fff8e6; --warn-line: #e8c96a; --code-bg: #f4f6f8;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #14171a; --panel: #1b1f23; --ink: #e6e9ec; --muted: #9aa4af;
      --line: #2b3238; --accent: #74aaf0; --accent-soft: #1d2a3a;
      --warn-bg: #2b2415; --warn-line: #7a6525; --code-bg: #15191c;
    }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; background: var(--bg); color: var(--ink);
    font-family: "Pretendard", -apple-system, BlinkMacSystemFont, "Segoe UI", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif;
    line-height: 1.75; font-size: 15px;
  }
  .layout { display: grid; grid-template-columns: 268px minmax(0, 1fr); gap: 28px; max-width: 1340px; margin: 0 auto; padding: 28px 24px 96px; }
  nav.toc { position: sticky; top: 24px; align-self: start; max-height: calc(100vh - 48px); overflow: auto; background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 16px 14px; }
  nav.toc strong { display: block; font-size: 12px; letter-spacing: .08em; color: var(--muted); text-transform: uppercase; margin-bottom: 10px; }
  nav.toc a { display: block; color: var(--muted); text-decoration: none; padding: 4px 8px; border-radius: 6px; font-size: 13px; line-height: 1.5; }
  nav.toc a:hover { background: var(--accent-soft); color: var(--accent); }
  nav.toc a.lv3 { padding-left: 20px; font-size: 12.5px; }
  a.back { display: block; background: var(--accent); color: #fff; text-decoration: none;
    text-align: center; padding: 9px 12px; border-radius: 8px; font-size: 13px;
    font-weight: 600; margin-bottom: 14px; }
  a.back:hover { filter: brightness(1.08); }
  main { background: var(--panel); border: 1px solid var(--line); border-radius: 14px; padding: 36px 40px 56px; min-width: 0; }
  h1 { font-size: 27px; line-height: 1.35; margin: 0 0 20px; letter-spacing: -.01em; }
  h2 { font-size: 21px; margin: 46px 0 14px; padding-top: 14px; border-top: 2px solid var(--line); letter-spacing: -.01em; }
  h3 { font-size: 17px; margin: 30px 0 10px; color: var(--accent); }
  h4 { font-size: 15px; margin: 22px 0 8px; }
  p { margin: 10px 0; }
  hr { border: 0; border-top: 1px solid var(--line); margin: 32px 0; }
  a { color: var(--accent); }
  ul, ol { margin: 10px 0; padding-left: 22px; }
  li { margin: 5px 0; }
  li > ul { margin: 4px 0; }
  blockquote { margin: 14px 0; padding: 12px 16px; background: var(--warn-bg); border-left: 4px solid var(--warn-line); border-radius: 0 8px 8px 0; }
  blockquote p { margin: 6px 0; }
  code { background: var(--code-bg); border: 1px solid var(--line); border-radius: 4px; padding: 1px 5px; font-size: 12.5px; font-family: "Cascadia Mono", Consolas, "D2Coding", monospace; }
  pre.code { background: var(--code-bg); border: 1px solid var(--line); border-radius: 10px; padding: 16px 18px; overflow-x: auto; margin: 14px 0; }
  pre.code code { background: none; border: 0; padding: 0; font-size: 12.5px; line-height: 1.65; white-space: pre; }
  pre.code[data-lang]::before { content: attr(data-lang); display: block; font-size: 10.5px; letter-spacing: .1em; text-transform: uppercase; color: var(--muted); margin-bottom: 8px; }
  .tablewrap { overflow-x: auto; margin: 16px 0; border: 1px solid var(--line); border-radius: 10px; }
  table { border-collapse: collapse; width: 100%; font-size: 13.5px; }
  th, td { border-bottom: 1px solid var(--line); padding: 9px 12px; text-align: left; vertical-align: top; }
  th { background: var(--accent-soft); color: var(--accent); font-weight: 600; white-space: nowrap; }
  tbody tr:last-child td { border-bottom: 0; }
  tbody tr:hover { background: var(--accent-soft); }
  td strong { color: inherit; }
  @media (max-width: 1000px) {
    .layout { grid-template-columns: 1fr; padding: 16px 12px 64px; }
    nav.toc { position: static; max-height: none; }
    main { padding: 24px 18px 40px; }
  }
</style>
</head>
<body>
<div class="layout">
  <nav class="toc"><a class="back" href="./">← 계산기로 돌아가기</a><strong>목차</strong>${tocHtml}</nav>
  <main>
${joined}
  </main>
</div>
</body>
</html>
`;

fs.writeFileSync(out, doc, 'utf8');
console.log('written:', out, Buffer.byteLength(doc, 'utf8'), 'bytes /', toc.length, 'toc entries');

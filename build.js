#!/usr/bin/env node
/**
 * 배포 번들 빌드
 *   node build.js            빌드만
 *   node build.js --check    빌드 + 검증(테스트, 외부 의존성, 깨진 링크)
 *
 * 산출물은 전부 docs/ 아래에 놓인다. 정적 호스팅이면 어디든 docs/를 그대로 올리면 된다.
 *   - docs/index.html  계산기 (직접 편집하는 원본)
 *   - docs/plan.html   기획·조사 문서 (기획안.md 에서 생성)
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = __dirname;
const docs = path.join(root, 'docs');
const rel = (p) => path.relative(root, p).replace(/\\/g, '/');

let failed = 0;
const ok   = (m) => console.log('  ✓ ' + m);
const bad  = (m) => { failed++; console.log('  ✗ ' + m); };

/* ---------- 1. 기획안.md -> docs/plan.html ---------- */
console.log('\n[1] 문서 생성');
execFileSync(process.execPath,
  [path.join(root, '_research', 'md2html.js'),
   path.join(root, '기획안.md'),
   path.join(docs, 'plan.html')],
  { stdio: 'inherit', cwd: root });

/* ---------- 2. 필수 파일 ---------- */
console.log('\n[2] 번들 확인');
const required = ['index.html', 'plan.html', 'favicon.svg', 'robots.txt', '404.html'];
for (const f of required) {
  const p = path.join(docs, f);
  if (fs.existsSync(p)) ok(`${f}  ${(fs.statSync(p).size / 1024).toFixed(1)} KB`);
  else bad(`${f} 없음`);
}

/* ---------- 3. 외부 의존성 ---------- */
console.log('\n[3] 외부 의존성 (오프라인 동작 보장)');
for (const f of ['index.html', 'plan.html', '404.html']) {
  const p = path.join(docs, f);
  if (!fs.existsSync(p)) continue;
  const html = fs.readFileSync(p, 'utf8');
  // 주석과 본문 링크(<a href>)는 제외하고, 실제로 로드되는 리소스만 본다
  const stripped = html.replace(/<!--[\s\S]*?-->/g, '');
  const loaders = [...stripped.matchAll(/<(?:link|script|img|iframe|source)\b[^>]*\b(?:src|href)\s*=\s*"([^"]+)"/gi)]
    .map(m => m[1]);
  const external = loaders.filter(u => /^(https?:)?\/\//.test(u));
  const importUrl = /@import|url\(\s*(?:https?:)?\/\//i.test(stripped);
  if (external.length === 0 && !importUrl) ok(`${f} — 외부 리소스 0건`);
  else bad(`${f} — 외부 리소스: ${external.join(', ') || 'CSS @import/url()'}`);
}

/* ---------- 4. 내부 링크 ---------- */
console.log('\n[4] 내부 링크 / 앵커');
const anchors = {};
for (const f of ['index.html', 'plan.html']) {
  const p = path.join(docs, f);
  if (!fs.existsSync(p)) continue;
  anchors[f] = new Set([...fs.readFileSync(p, 'utf8').matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
}
for (const f of ['index.html', 'plan.html']) {
  const p = path.join(docs, f);
  if (!fs.existsSync(p)) continue;
  const html = fs.readFileSync(p, 'utf8');
  for (const m of html.matchAll(/<a\b[^>]*href="([^"]+)"/g)) {
    const href = m[1];
    if (/^(https?:|mailto:|#|\.\/?$)/.test(href) && !href.startsWith('#')) continue;
    const [file, hash] = href.split('#');
    const target = file ? file : f;
    if (file && !fs.existsSync(path.join(docs, file))) { bad(`${f}: 대상 파일 없음 → ${href}`); continue; }
    if (hash && anchors[target] && !anchors[target].has(decodeURIComponent(hash))) {
      bad(`${f}: 앵커 없음 → ${href}`); continue;
    }
    ok(`${f}: ${href}`);
  }
}

/* ---------- 5. 검색 노출 설정 일관성 ----------
   robots.txt 와 각 페이지의 <meta name="robots"> 가 어긋나면
   "비노출인 줄 알았는데 색인됨" 같은 사고가 난다. 둘을 함께 검사한다. */
console.log('\n[5] 검색 노출 설정');
{
  const txt = fs.readFileSync(path.join(docs, 'robots.txt'), 'utf8');
  const robotsBlocks = /^\s*Disallow:\s*\/\s*$/mi.test(txt);
  const pages = ['index.html', 'plan.html', '404.html'].filter(f => fs.existsSync(path.join(docs, f)));
  const metas = pages.map(f => {
    const m = fs.readFileSync(path.join(docs, f), 'utf8')
      .match(/<meta\s+name="robots"\s+content="([^"]*)"/i);
    return { f, noindex: !!m && /noindex/i.test(m[1]), raw: m ? m[1] : '(없음)' };
  });
  const allNoindex = metas.every(m => m.noindex);
  const noneNoindex = metas.every(m => !m.noindex);

  if (robotsBlocks && allNoindex) {
    ok(`검색 비노출 — robots.txt Disallow + 전 페이지 noindex`);
    console.log('       공개하려면: robots.txt 를 Allow 로, 각 페이지 meta robots 를 index,follow 로 함께 변경');
  } else if (!robotsBlocks && noneNoindex) {
    ok('전체 공개 — robots.txt Allow + noindex 없음');
  } else {
    bad(`설정 불일치 — robots.txt ${robotsBlocks ? 'Disallow' : 'Allow'} / ` +
        metas.map(m => `${m.f}:${m.raw}`).join(', '));
  }
}

/* ---------- 6. 계산 엔진 테스트 ---------- */
if (process.argv.includes('--check')) {
  console.log('\n[6] 계산 엔진 테스트');
  try {
    const out = execFileSync(process.execPath, [path.join(root, '_research', 'run_tests.js')],
      { cwd: root, encoding: 'utf8' });
    const last = out.trim().split('\n').pop();
    if (/0 failed/.test(last)) ok(last.replace(/=/g, '').trim());
    else bad(last);
  } catch (e) {
    bad('테스트 실패\n' + (e.stdout || e.message).split('\n').filter(l => /FAIL|failed/.test(l)).join('\n'));
  }
}

/* ---------- 결과 ---------- */
const total = fs.readdirSync(docs).reduce((a, f) => a + fs.statSync(path.join(docs, f)).size, 0);
console.log(`\n번들: ${rel(docs)}/  (${(total / 1024).toFixed(0)} KB, ${fs.readdirSync(docs).length}개 파일)`);
if (failed) { console.error(`\n실패 ${failed}건 — 배포 중단\n`); process.exit(1); }
console.log('\n배포 준비 완료. docs/ 를 정적 호스팅에 올리면 됩니다.\n');

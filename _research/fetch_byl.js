#!/usr/bin/env node
/**
 * 국가법령정보센터 별표/서식 검색 → PDF 내려받기 → Ghostscript 로 텍스트 추출
 *   node _research/fetch_byl.js "<검색어>" [원하는_법령명_일부]
 * 짝수 flSeq 가 PDF, 홀수가 HWP 인 경향이 있어 둘 다 시도한다.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const https = require('https');

const TMP = path.join(require('os').tmpdir(), 'byl');
fs.mkdirSync(TMP, { recursive: true });

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36';

function get(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': UA, 'Referer': 'https://www.law.go.kr/' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return get(res.headers.location).then(resolve, reject);
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
    }).on('error', reject);
  });
}

function gsText(pdfPath) {
  const out = pdfPath + '.txt';
  try {
    execFileSync('gswin64c', ['-q', '-dNOPAUSE', '-dBATCH', '-sDEVICE=txtwrite',
      '-dTextFormat=3', '-sOutputFile=' + out, pdfPath], { stdio: 'pipe' });
    return fs.readFileSync(out, 'utf8');
  } catch { return null; }
}

(async () => {
  const query = process.argv[2];
  const want = process.argv[3] || '';
  if (!query) { console.error('검색어를 입력하세요'); process.exit(1); }

  const searchUrl = 'https://www.law.go.kr/LSW/lsBylSc.do?menuId=1&subMenuId=18&tabMenuId=85&query='
    + encodeURIComponent(query);
  const html = (await get(searchUrl)).toString('utf8');
  const seqs = [...new Set([...html.matchAll(/flSeq=(\d+)/g)].map(m => m[1]))];
  console.log(`검색어 "${query}" → flSeq ${seqs.length}건`);

  for (const seq of seqs) {
    const url = `https://www.law.go.kr/LSW/flDownload.do?gubun=&flSeq=${seq}&bylClsCd=110201`;
    const buf = await get(url);
    const isPdf = buf.slice(0, 4).toString() === '%PDF';
    if (!isPdf) { console.log(`  ${seq}: PDF 아님(${(buf.length / 1024).toFixed(0)}KB, HWP 추정)`); continue; }
    const p = path.join(TMP, `${seq}.pdf`);
    fs.writeFileSync(p, buf);
    const txt = gsText(p);
    const title = txt ? txt.split('\n').slice(0, 3).map(s => s.trim()).filter(Boolean).join(' | ') : '(추출 실패)';
    const hit = want && title.includes(want);
    console.log(`  ${seq}: ${hit ? '★ ' : ''}${title.slice(0, 120)}`);
    if (hit) console.log(`      → ${p}\n      → ${p}.txt`);
  }
})();

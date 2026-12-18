// HTML -> 텍스트 (법령 미러 페이지에서 조문만 뽑아내기 위한 용도)
//   node _research/html2txt.js <in.html> <out.txt>
const fs = require('fs');
const [, , inp, outp] = process.argv;
let s = fs.readFileSync(inp, 'utf8');
s = s.replace(/<script[\s\S]*?<\/script>/g, '')
     .replace(/<style[\s\S]*?<\/style>/g, '')
     .replace(/<[^>]+>/g, '\n');
s = s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
     .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
s = s.replace(/[ \t]+\n/g, '\n').replace(/(\n\s*){2,}/g, '\n').trim();
fs.writeFileSync(outp, s, 'utf8');
console.log(outp, s.length, 'chars');

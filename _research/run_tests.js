// docs/index.html 의 계산 엔진을 추출해 tests.js 를 실행한다.
//   node _research/run_tests.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'docs', 'index.html'), 'utf8');

// <script> 안에서 섹션 0 ~ 7(순수 계산 로직)까지만 잘라낸다. 8번부터는 DOM 의존.
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const cut = script.indexOf('8. 입력 읽기');
const engine = script.slice(0, script.lastIndexOf('/* ==', cut));
const tests = fs.readFileSync(path.join(__dirname, 'tests.js'), 'utf8');

const out = path.join(__dirname, '_combined.js');
fs.writeFileSync(out, engine + '\n' + tests, 'utf8');
require(out);

// docs/index.html 의 계산 엔진을 추출해 tests*.js 를 실행한다.
//   node _research/run_tests.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'docs', 'index.html'), 'utf8');

// <script> 안에서 섹션 0 ~ 7(순수 계산 로직)까지만 잘라낸다. 8번부터는 DOM 의존.
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const cut = script.indexOf('8. 입력 읽기');
const engine = script.slice(0, script.lastIndexOf('/* ==', cut));

// tests.js 의 마지막 합계 출력부를 떼고, tests_leave.js 를 이어 붙인 뒤 다시 합계를 붙인다
const main = fs.readFileSync(path.join(__dirname, 'tests.js'), 'utf8')
  .replace(/\nconsole\.log\(`\\n=== \$\{pass\}[\s\S]*$/, '\n');
const extra = fs.readFileSync(path.join(__dirname, 'tests_leave.js'), 'utf8');
const tail = '\nconsole.log(`\\n=== ${pass} passed, ${fail} failed ===`);\nprocess.exit(fail ? 1 : 0);\n';

const out = path.join(__dirname, '_combined.js');
fs.writeFileSync(out, engine + '\n' + main + '\n' + extra + tail, 'utf8');
require(out);

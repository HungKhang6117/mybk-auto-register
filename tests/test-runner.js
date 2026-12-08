import { MyBKAdapter } from '../content/adapters/mybk-adapter.js';
import { ENGINE_TESTS, runEngineTestSuite } from './engine-test-suite.js';

const el = {
  runAllTestsBtn: document.getElementById('runAllTestsBtn'),
  statTotal: document.getElementById('statTotal'),
  statPass: document.getElementById('statPass'),
  statFail: document.getElementById('statFail'),
  statDuration: document.getElementById('statDuration'),
  statAdapterStatus: document.getElementById('statAdapterStatus'),
  runnerStateText: document.getElementById('runnerStateText'),
  testList: document.getElementById('testList'),
};

const rowRefs = new Map();

function renderInitialRows() {
  el.statTotal.textContent = String(ENGINE_TESTS.length);
  el.statPass.textContent = '0';
  el.statFail.textContent = '0';
  el.statDuration.textContent = '0 ms';
  el.statAdapterStatus.textContent = !MyBKAdapter.isImplemented
    ? 'Chưa tích hợp (false)'
    : (MyBKAdapter.supportsVerifiedDelete ? 'v1.0.0 Sẵn sàng đầy đủ' : 'Đã tích hợp · Khóa xóa');

  el.testList.textContent = '';
  rowRefs.clear();

  const fragment = document.createDocumentFragment();
  ENGINE_TESTS.forEach((t) => {
    const row = document.createElement('div');
    row.className = 'test-row status-idle';

    const top = document.createElement('div');
    top.className = 'test-row-top';

    const name = document.createElement('span');
    name.className = 'test-name';
    name.textContent = t.name;

    const right = document.createElement('div');
    right.className = 'test-right';

    const time = document.createElement('span');
    time.className = 'test-time';
    time.textContent = '--';

    const pill = document.createElement('span');
    pill.className = 'test-pill pill-idle';
    pill.textContent = 'CHỜ';

    right.appendChild(time);
    right.appendChild(pill);
    top.appendChild(name);
    top.appendChild(right);

    const errBox = document.createElement('div');
    errBox.className = 'test-error';
    errBox.hidden = true;

    row.appendChild(top);
    row.appendChild(errBox);
    fragment.appendChild(row);

    rowRefs.set(t.id, { row, time, pill, errBox });
  });

  el.testList.appendChild(fragment);
}

async function handleRunAllTests() {
  el.runAllTestsBtn.disabled = true;
  el.runnerStateText.textContent = `Đang chạy ${ENGINE_TESTS.length} bài kiểm thử...`;
  renderInitialRows();

  let passCount = 0;
  let failCount = 0;

  const summary = await runEngineTestSuite({
    onTestStart: (test) => {
      const ref = rowRefs.get(test.id);
      if (!ref) return;
      ref.row.className = 'test-row status-running';
      ref.pill.className = 'test-pill pill-running';
      ref.pill.textContent = 'ĐANG CHẠY';
    },
    onTestResult: (result) => {
      const ref = rowRefs.get(result.id);
      if (!ref) return;
      ref.time.textContent = `${result.durationMs} ms`;
      if (result.ok) {
        passCount += 1;
        ref.row.className = 'test-row status-pass';
        ref.pill.className = 'test-pill pill-pass';
        ref.pill.textContent = 'PASS';
        ref.errBox.hidden = true;
        ref.errBox.textContent = '';
      } else {
        failCount += 1;
        ref.row.className = 'test-row status-fail';
        ref.pill.className = 'test-pill pill-fail';
        ref.pill.textContent = 'FAIL';
        ref.errBox.hidden = false;
        ref.errBox.textContent = result.error || 'Lỗi không xác định';
      }
      el.statPass.textContent = String(passCount);
      el.statFail.textContent = String(failCount);
    },
  });

  el.statDuration.textContent = `${summary.durationMs} ms`;
  el.runnerStateText.textContent = summary.failed === 0
    ? `Hoàn tất: ${summary.passed}/${summary.total} PASS (${summary.durationMs} ms)`
    : `Hoàn tất có lỗi: ${summary.passed} PASS, ${summary.failed} FAIL (${summary.durationMs} ms)`;
  el.runAllTestsBtn.disabled = false;
}

document.addEventListener('DOMContentLoaded', () => {
  renderInitialRows();
  el.runAllTestsBtn.addEventListener('click', () => {
    handleRunAllTests().catch((err) => {
      console.error('[MyBK Test Runner] Lỗi không mong muốn:', err);
      el.runnerStateText.textContent = `Lỗi trình chạy test: ${err?.message ?? String(err)}`;
      el.runAllTestsBtn.disabled = false;
    });
  });
});

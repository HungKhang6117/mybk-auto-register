import { runEngineTestSuite } from './engine-test-suite.js';

/**
 * Entrypoint chạy bộ 15 unit/integration test của RegistrationEngine bằng Node.js thuần.
 * Lệnh chạy: `node tests/engine.test.mjs`
 */
async function main() {
  console.log('=== MyBK Auto Register v1.0.0 – RegistrationEngine Unit Tests (15 bài) ===\n');

  const summary = await runEngineTestSuite({
    onTestResult: (item) => {
      if (item.ok) {
        console.log(`[PASS] ${item.name} (${item.durationMs}ms)`);
      } else {
        console.error(`[FAIL] ${item.name} (${item.durationMs}ms)`);
        console.error(`       ${item.error}`);
      }
    },
  });

  console.log(
    `\nTổng kết: ${summary.passed}/${summary.total} PASS, ${summary.failed} FAIL (${summary.durationMs}ms).`,
  );

  if (summary.failed > 0) {
    process.exitCode = 1;
  }
}

main();

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addStep,
  computeEstimatedDurationSec,
  createDefaultConfig,
  generateAllRepoFiles,
  generateAutomationJson,
  generateGithubWorkflowYaml,
  generatePythonAuditScript,
  removeStep,
  reorderSteps,
  validateConfig,
} from './workflowGenerator';
import { buildZipArchive, crc32 } from './zipBuilder';

test('default config is valid and targets lera-quelin/Myautoapk-cliq', () => {
  const config = createDefaultConfig();
  assert.equal(config.repoOwner, 'lera-quelin');
  assert.equal(config.repoName, 'Myautoapk-cliq');
  assert.equal(config.includeVideosTab, false);
  assert.equal(config.auditLoopCount, 1000000);
  assert.deepEqual(validateConfig(config), []);
});

test('validateConfig catches invalid package name, empty steps, and out-of-bounds coordinates', () => {
  const config = createDefaultConfig();
  config.packageName = 'invalidpackage';
  config.cronExpression = '0 8 *';
  config.steps = [
    {
      id: 'bad-coords',
      type: 'tap_coords',
      label: 'Bad tap',
      x: 5000,
      y: 100,
      inAuditLoop: true,
    },
  ];
  const issues = validateConfig(config);
  assert.equal(issues.length, 3);
  assert.ok(issues.some((i) => i.field === 'packageName'));
  assert.ok(issues.some((i) => i.field === 'cronExpression'));
  assert.ok(issues.some((i) => i.field === 'step:bad-coords'));
});

test('step mutations (add, reorder, remove) update steps cleanly', () => {
  const config = createDefaultConfig();
  const initialCount = config.steps.length;

  const withAdded = addStep(config.steps, 'tap_text', { targetText: 'Approuver' });
  assert.equal(withAdded.length, initialCount + 1);
  assert.equal(withAdded[withAdded.length - 1].targetText, 'Approuver');

  const reordered = reorderSteps(withAdded, 0, 1);
  assert.equal(reordered[0].id, config.steps[1].id);
  assert.equal(reordered[1].id, config.steps[0].id);

  const removed = removeStep(reordered, reordered[0].id);
  assert.equal(removed.length, initialCount);
});

test('generateGithubWorkflowYaml includes emulator runner, schedule, discover mode, and APK source', () => {
  const config = createDefaultConfig();
  const yaml = generateGithubWorkflowYaml(config);
  assert.ok(yaml.includes('runs-on: ubuntu-22.04'));
  assert.ok(yaml.includes('reactivecircus/android-emulator-runner@v2'));
  assert.ok(yaml.includes('emulator-boot-timeout: 600'));
  assert.ok(yaml.includes('sudo chmod 666 /dev/kvm'));
  assert.ok(yaml.includes("cron: '0 8 * * *'"));
  assert.ok(yaml.includes('app.apk'));
  assert.ok(yaml.includes('discover'));
  assert.ok(yaml.includes('patch_extract_native_libs.py'));
  assert.ok(yaml.includes('adb install -r -g --abi arm64-v8a app-patched.apk'));
  assert.ok(yaml.includes('AFREE_EMAIL: ${{ secrets.AFREE_EMAIL }}'));
  assert.ok(yaml.includes('AFREE_PASSWORD: ${{ secrets.AFREE_PASSWORD }}'));
  assert.ok(yaml.includes('actions: write'));
  assert.ok(yaml.includes('timeout-minutes: 55'));
  assert.ok(yaml.includes('auto_restart:'));
  assert.ok(yaml.includes('default: "1000000"'));
  assert.ok(yaml.includes('--max-runtime-sec 2460'));
  assert.ok(yaml.includes('needs_restart.flag'));
  assert.ok(yaml.includes('apk-audit-bot.yml/dispatches'));

  config.apkSourceMode = 'secret_url';
  const secretYaml = generateGithubWorkflowYaml(config);
  assert.ok(secretYaml.includes('secrets.APK_DOWNLOAD_URL'));

  const files = generateAllRepoFiles(config);
  assert.ok(files.some((f) => f.path === 'automation/record_actions.py'));
});

test('generateAutomationJson and generatePythonAuditScript include EULA, Shorts Refresh (Retry), and auto-restart', () => {
  const config = createDefaultConfig();
  const jsonStr = generateAutomationJson(config);
  const parsed = JSON.parse(jsonStr);
  assert.equal(parsed.package_name, config.packageName);
  assert.equal(parsed.audit_loop_count, 1000000);
  assert.equal(parsed.setup_steps.length, 4);
  assert.equal(parsed.loop_steps.length, 4);
  assert.equal(parsed.videos_loop_steps, undefined);
  assert.equal(parsed.setup_steps[2].type, 'login_afree');
  assert.equal(parsed.setup_steps[2].email_secret_name, 'AFREE_EMAIL');
  assert.equal(parsed.setup_steps[3].target_text, 'Shorts');
  assert.equal(parsed.loop_steps[0].type, 'like_unliked');
  assert.equal(parsed.loop_steps[0].resource_id, 'short-like');
  assert.equal(parsed.loop_steps[2].type, 'tap_text');
  assert.equal(parsed.loop_steps[2].target_text, 'Retry');
  assert.equal(parsed.loop_steps[2].x, 985);
  assert.equal(parsed.loop_steps[2].y, 198);
  assert.equal(parsed.loop_steps[3].type, 'wait');

  const py = generatePythonAuditScript(config);
  assert.ok(py.includes('import uiautomator2 as u2'));
  assert.ok(py.includes('lera-quelin/Myautoapk-cliq'));
  assert.ok(py.includes('def discover_ui'));
  assert.ok(py.includes('def resolve_apk_identity'));
  assert.ok(py.includes('def solve_math_captcha'));
  assert.ok(py.includes('def accept_terms_if_present'));
  assert.ok(py.includes('def is_orange_like_rgb'));
  assert.ok(py.includes('def is_like_button_orange'));
  assert.ok(py.includes('def perform_like_if_unliked'));
  assert.ok(py.includes('def perform_login'));
  assert.ok(py.includes('def tap_text_with_fallback'));
  assert.ok(py.includes('def write_restart_flag'));
  assert.ok(py.includes('max-runtime-sec'));
  assert.ok(py.includes('needs_restart.flag'));
  assert.ok(!py.includes('videos_loop_steps'));
  const codeWithoutDocstrings = py.replace(/"""[\s\S]*?"""/g, '');
  assert.ok(!/\beval\s*\(/.test(codeWithoutDocstrings));
});

test('validateConfig rejects malformed GitHub secret names on login_afree', () => {
  const config = createDefaultConfig();
  const loginStep = config.steps.find((s) => s.type === 'login_afree');
  assert.ok(loginStep);
  loginStep.emailSecretName = 'bad-secret name!';
  const issues = validateConfig(config);
  assert.ok(issues.some((i) => i.field === `step:${loginStep.id}`));
});

test('computeEstimatedDurationSec scales with loop count', () => {
  const config = createDefaultConfig();
  config.auditLoopCount = 10;
  const d10 = computeEstimatedDurationSec(config);
  config.auditLoopCount = 20;
  const d20 = computeEstimatedDurationSec(config);
  assert.ok(d20 > d10);
});

test('buildZipArchive produces valid PK header and central directory', () => {
  const config = createDefaultConfig();
  const files = generateAllRepoFiles(config);
  const zip = buildZipArchive(files.map((f) => ({ path: f.path, content: f.content })));

  // Starts with PK\x03\x04
  assert.equal(zip[0], 0x50);
  assert.equal(zip[1], 0x4b);
  assert.equal(zip[2], 0x03);
  assert.equal(zip[3], 0x04);
  // Contains End of Central Directory signature near the end (22 bytes from end)
  const eocdOffset = zip.length - 22;
  assert.equal(zip[eocdOffset], 0x50);
  assert.equal(zip[eocdOffset + 1], 0x4b);
  assert.equal(zip[eocdOffset + 2], 0x05);
  assert.equal(zip[eocdOffset + 3], 0x06);

  // Known CRC32 check for "123456789" -> 0xCBF43926
  const check = crc32(new TextEncoder().encode('123456789'));
  assert.equal(check, 0xcbf43926);
});

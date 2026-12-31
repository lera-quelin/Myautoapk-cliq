import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_VERIFIED_RUNS,
  aggregateMetrics,
  buildCsvExport,
  clicksToStars,
  clicksToUsdt,
  computeNewLikeRatePct,
  computeTargetEstimate,
  filterLogLines,
  mergeGitHubRuns,
  parseAuditLogText,
  starsToUsdt,
} from './metrics';

test('conversion math follows 0.1 star per click and 1000 stars = 1 USDT', () => {
  assert.equal(clicksToStars(1), 0.1);
  assert.equal(clicksToStars(176), 17.6);
  assert.equal(starsToUsdt(1000), 1);
  assert.equal(clicksToUsdt(10000), 1);
  assert.equal(clicksToUsdt(176), 0.0176);
  assert.equal(clicksToStars(-5), 0);
});

test('aggregateMetrics computes verified totals from seeded runs', () => {
  const agg = aggregateMetrics(INITIAL_VERIFIED_RUNS);
  assert.equal(agg.totalConfirmed, 176);
  assert.equal(agg.totalAlreadyLiked, 688);
  assert.equal(agg.totalUnconfirmed, 0);
  assert.equal(agg.totalStars, 17.6);
  assert.equal(agg.totalUsdt, 0.0176);
  assert.equal(agg.confirmationRatePct, 100);
  // Excludes cancelled run #1 (0 confirmed, 0 already liked) from active-rate denominator
  assert.equal(agg.clicksPerHour, 65.9);
});

test('computeNewLikeRatePct handles empty and populated runs', () => {
  assert.equal(computeNewLikeRatePct({ likedConfirmed: 0, alreadyLiked: 0 }), 0);
  assert.equal(computeNewLikeRatePct({ likedConfirmed: 96, alreadyLiked: 136 }), 41.4);
  assert.equal(computeNewLikeRatePct({ likedConfirmed: 6, alreadyLiked: 0 }), 100);
});

test('parseAuditLogText parses Shorts and Feed Videos logs accurately', () => {
  const videosLog = `
[12:00:03] [video_001] Videos : ouvrir carte
[12:00:27] [video_001] J'aime Videos confirmé (ovale orange=39%).
[12:00:28] [video_001] Preuve enregistrée : artifacts/audit_video_001_1798718427.png
[12:01:21] [video_002] J'aime Videos confirmé (ovale orange=69%).
[12:01:22] [video_002] Preuve enregistrée : artifacts/audit_video_002_1798718481.png
[12:02:10] [video_003] Déjà liké (ovale orange=72%, source=visual_orange) — aucun clic.
[12:03:03] [video_004] Clic J'aime envoyé (orange mesuré=0%).
`;
  const parsed = parseAuditLogText(videosLog);
  assert.equal(parsed.workflow, 'videos');
  assert.equal(parsed.likedConfirmed, 2);
  assert.equal(parsed.alreadyLiked, 1);
  assert.equal(parsed.likedUnconfirmed, 1);
  assert.equal(parsed.processed, 4);
  assert.equal(parsed.proofCaptures, 2);
  assert.equal(parsed.avgOrangePct, 54);
  assert.equal(parsed.activeBotSec, 180);
  assert.equal(parsed.stars, 0.2);
  assert.equal(parsed.usdt, 0.0002);

  const shortsLog = `
2026-12-31T10:56:19.000Z [10:56:19] [short_006] J'aime confirmé (cœur orange=73%).
2026-12-31T10:58:08.000Z [10:58:08] [short_015] J'aime confirmé (cœur orange=75%).
2026-12-31T10:59:19.000Z [10:59:19] [short_016] Déjà liké (cœur orange=74%) — aucun clic.
`;
  const sParsed = parseAuditLogText(shortsLog);
  assert.equal(sParsed.workflow, 'shorts');
  assert.equal(sParsed.likedConfirmed, 2);
  assert.equal(sParsed.alreadyLiked, 1);
  assert.equal(sParsed.activeBotSec, 180);
  assert.equal(sParsed.avgOrangePct, 74);
});

test('computeTargetEstimate calculates remaining clicks and ETA', () => {
  const est = computeTargetEstimate(1, 176, 100);
  assert.equal(est.requiredStars, 1000);
  assert.equal(est.requiredClicks, 10000);
  assert.equal(est.remainingClicks, 9824);
  assert.equal(est.progressPct, 1.76);
  assert.ok(est.etaHours !== null && Math.abs(est.etaHours - 98.24) < 0.01);

  const done = computeTargetEstimate(0.01, 200, 100);
  assert.equal(done.remainingClicks, 0);
  assert.equal(done.etaHours, 0);
  assert.equal(done.progressPct, 100);
});

test('mergeGitHubRuns preserves verified log metrics while adding live runs', () => {
  const merged = mergeGitHubRuns(INITIAL_VERIFIED_RUNS, [
    {
      id: 52951211482,
      run_number: 37,
      name: 'Daily APK Shorts Videos Audit',
      status: 'completed',
      conclusion: 'success',
      created_at: '2026-12-31T10:51:00Z',
      updated_at: '2026-12-31T11:34:57Z',
      html_url: 'https://github.com/lera-quelin/Myautoapk-cliq/actions/runs/52951211482',
    },
    {
      id: 52969999999,
      run_number: 40,
      name: 'Daily APK Video Audit',
      status: 'in_progress',
      conclusion: null,
      created_at: '2026-12-31T12:18:00Z',
      updated_at: '2026-12-31T12:20:00Z',
      html_url: 'https://github.com/lera-quelin/Myautoapk-cliq/actions/runs/52969999999',
    },
    {
      id: 52960154974,
      run_number: 2,
      name: 'Daily APK Feed Videos Audit',
      status: 'in_progress',
      conclusion: null,
      created_at: '2026-12-31T11:56:15Z',
      updated_at: '2026-12-31T12:04:00Z',
      html_url: 'https://github.com/lera-quelin/Myautoapk-cliq/actions/runs/52960154974',
    },
  ]);

  const run37 = merged.find((r) => r.id === '52951211482');
  assert.equal(run37?.likedConfirmed, 22);
  assert.equal(run37?.source, 'verified_log');

  const legacyRun = merged.find((r) => r.id === '52969999999');
  assert.equal(legacyRun?.workflow, 'shorts');
  assert.equal(legacyRun?.source, 'github_live');

  const run2 = merged.find((r) => r.id === '52960154974');
  assert.equal(run2?.status, 'in_progress');
  assert.equal(run2?.workflow, 'videos');
  assert.equal(run2?.source, 'github_live');
});

test('buildCsvExport produces valid CSV rows', () => {
  const csv = buildCsvExport(INITIAL_VERIFIED_RUNS);
  const lines = csv.trim().split('\n');
  assert.equal(lines.length, INITIAL_VERIFIED_RUNS.length + 1);
  assert.match(lines[0], /clics_confirmes,deja_likes/);
  assert.match(lines[1], /52957312697,shorts,38,success/);
});

test('filterLogLines filters by category and search query', () => {
  const sample = [
    "[12:00:01] [short_001] J'aime confirmé (cœur orange=74%).",
    "[12:00:10] [video_002] J'aime Videos confirmé (ovale orange=68%).",
    '[12:00:20] [short_002] Déjà liké (cœur orange=72%) — aucun clic.',
    '[12:00:30] ALERTE : Timeout écran',
    '[12:00:40] [profil] Stars détectées (profile_stars_start) : 124.5',
  ];
  assert.equal(filterLogLines(sample, 'all').length, 5);
  assert.equal(filterLogLines(sample, 'confirmed').length, 2);
  assert.equal(filterLogLines(sample, 'already').length, 1);
  assert.equal(filterLogLines(sample, 'errors').length, 1);
  assert.equal(filterLogLines(sample, 'profile').length, 1);
  assert.equal(filterLogLines(sample, 'confirmed', 'ovale').length, 1);
  assert.equal(filterLogLines(sample, 'all', '124.5').length, 1);
});

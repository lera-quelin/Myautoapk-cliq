import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_VERIFIED_RUNS,
  aggregateByDate,
  aggregateByTimeSlot,
  aggregateMetrics,
  buildCsvExport,
  buildDivergingHistogramData,
  clicksToStars,
  clicksToUsdt,
  computeGoalBreakdown,
  computeNewLikeRatePct,
  computeTargetEstimate,
  filterLogLines,
  formatRunSlotWindow,
  getDateKey,
  getHourOfDay,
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

test('aggregateByDate and aggregateByTimeSlot group confirmed likes accurately by date and slot', () => {
  const sampleRuns = [
    ...INITIAL_VERIFIED_RUNS,
    {
      id: '999001',
      runNumber: 79,
      workflow: 'shorts' as const,
      name: 'Daily APK Shorts Videos Audit',
      status: 'success' as const,
      startedAt: '2027-01-01T04:29:14Z',
      completedAt: '2027-01-01T05:10:27Z',
      durationSec: 2473,
      activeBotSec: 2400,
      likedConfirmed: 18,
      alreadyLiked: 177,
      likedUnconfirmed: 0,
      processed: 195,
      proofCaptures: 195,
      errors: 0,
      avgOrangePct: 74,
      url: 'https://github.com/lera-quelin/Myautoapk-cliq/actions/runs/999001',
      source: 'live_telemetry' as const,
    },
    {
      id: '999002',
      runNumber: 24,
      workflow: 'videos' as const,
      name: 'Daily APK Feed Videos Audit',
      status: 'success' as const,
      startedAt: '2027-01-01T04:07:05Z',
      completedAt: '2027-01-01T04:48:23Z',
      durationSec: 2478,
      activeBotSec: 2400,
      likedConfirmed: 3,
      alreadyLiked: 114,
      likedUnconfirmed: 0,
      processed: 117,
      proofCaptures: 117,
      errors: 0,
      avgOrangePct: 58,
      url: 'https://github.com/lera-quelin/Myautoapk-cliq/actions/runs/999002',
      source: 'live_telemetry' as const,
    },
  ];

  assert.equal(getDateKey('2027-01-01T04:29:14Z', 'UTC'), '2027-01-01');
  assert.equal(getHourOfDay('2027-01-01T04:29:14Z', 'UTC'), 4);
  assert.equal(
    formatRunSlotWindow(
      {
        startedAt: '2027-01-01T04:29:14Z',
        completedAt: '2027-01-01T05:10:27Z',
        activeBotSec: 2400,
        status: 'success',
      },
      'UTC'
    ),
    '04:29 - 05:10'
  );

  const byDate = aggregateByDate(sampleRuns, 'UTC');
  assert.equal(byDate.length, 2);
  assert.equal(byDate[0].dateKey, '2027-01-01');
  assert.equal(byDate[0].likedConfirmed, 21);
  assert.equal(byDate[0].shortsConfirmed, 18);
  assert.equal(byDate[0].videosConfirmed, 3);
  assert.equal(byDate[0].stars, 2.1);
  assert.equal(byDate[0].usdt, 0.0021);
  assert.equal(byDate[1].dateKey, '2026-12-31');
  assert.equal(byDate[1].likedConfirmed, 176);

  const slots1h = aggregateByTimeSlot(sampleRuns, 1, 'UTC');
  assert.equal(slots1h.length, 24);
  assert.equal(slots1h[4].label, '04h-05h');
  assert.equal(slots1h[4].likedConfirmed, 21);
  assert.equal(slots1h[4].shortsConfirmed, 18);
  assert.equal(slots1h[4].videosConfirmed, 3);
  assert.equal(slots1h[4].runCount, 2);

  assert.equal(slots1h[10].label, '10h-11h');
  assert.equal(slots1h[10].likedConfirmed, 62); // #36 (40) + #37 (22)

  const slots2h = aggregateByTimeSlot(sampleRuns, 2, 'UTC');
  assert.equal(slots2h.length, 12);
  assert.equal(slots2h[5].label, '10h-12h');
  assert.equal(slots2h[5].likedConfirmed, 80); // #36 (40) + #37 (22) + #38 (18) + #1 (0)
});

test('buildDivergingHistogramData returns positive confirmed and negative already-liked values by run and by slot', () => {
  const byRun = buildDivergingHistogramData(INITIAL_VERIFIED_RUNS, 'by_run', { maxRuns: 10 });
  // Excludes cancelled run #1 with 0/0, keeps 4 measured runs in chronological order (#35 -> #38)
  assert.equal(byRun.length, 4);
  assert.equal(byRun[0].label, '#35');
  assert.equal(byRun[0].positive, 96);
  assert.equal(byRun[0].negative, 136);
  assert.equal(byRun[3].label, '#38');
  assert.equal(byRun[3].positive, 18);
  assert.equal(byRun[3].negative, 227);

  const bySlot1h = buildDivergingHistogramData(INITIAL_VERIFIED_RUNS, 'by_slot', {
    slotHours: 1,
    timeZone: 'UTC',
  });
  assert.equal(bySlot1h.length, 3);
  assert.equal(bySlot1h[0].label, '09h');
  assert.equal(bySlot1h[0].positive, 96);
  assert.equal(bySlot1h[0].negative, 136);
  assert.equal(bySlot1h[1].label, '10h');
  assert.equal(bySlot1h[1].positive, 62);
  assert.equal(bySlot1h[1].negative, 325);
  assert.equal(bySlot1h[2].label, '11h');
  assert.equal(bySlot1h[2].positive, 18);
  assert.equal(bySlot1h[2].negative, 227);
});

test('computeGoalBreakdown derives daily target from 50 USDT monthly goal and tracks progress', () => {
  const sampleRuns = [
    {
      ...INITIAL_VERIFIED_RUNS[0],
      id: 'dec-run',
      startedAt: '2026-12-31T10:00:00Z',
      likedConfirmed: 500,
    },
    {
      ...INITIAL_VERIFIED_RUNS[0],
      id: 'jan-run-1',
      startedAt: '2027-01-01T08:00:00Z',
      likedConfirmed: 151,
    },
  ];
  const res = computeGoalBreakdown(sampleRuns, 50, new Date('2027-01-01T12:00:00Z'), 'UTC');
  assert.equal(res.monthKey, '2027-01');
  assert.equal(res.daysInMonth, 31);
  assert.equal(res.dayOfMonth, 1);
  assert.equal(res.daysRemainingInMonth, 31);
  assert.equal(res.monthlyTargetUsdt, 50);
  assert.equal(res.monthlyRequiredClicks, 500000);
  assert.equal(Number(res.dailyTargetUsdt.toFixed(4)), Number((50 / 31).toFixed(4)));
  assert.equal(res.monthEarnedClicks, 151); // excludes December run
  assert.equal(res.todayEarnedClicks, 151);
  assert.equal(res.todayEarnedUsdt, 0.0151);
  assert.equal(res.monthPaceStatus, 'behind');
  assert.equal(res.todayPaceStatus, 'behind');

  // Achieving goal on a 30-day month
  const bigRuns = [
    {
      ...INITIAL_VERIFIED_RUNS[0],
      id: 'apr-run',
      startedAt: '2027-04-10T08:00:00Z',
      likedConfirmed: 20000,
    },
  ];
  const apr = computeGoalBreakdown(bigRuns, 60, new Date('2027-04-10T12:00:00Z'), 'UTC');
  assert.equal(apr.daysInMonth, 30);
  assert.equal(apr.dailyTargetUsdt, 2);
  assert.equal(apr.todayEarnedUsdt, 2);
  assert.equal(apr.todayPaceStatus, 'achieved');
  assert.equal(apr.monthEarnedUsdt, 2);
});


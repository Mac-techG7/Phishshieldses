import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLast7DaysSeries,
  formatCompactCount,
  safePercent,
  scaleBarPercent,
} from './stats';

test('safePercent handles zero denominators and clamps to 0-100', () => {
  assert.equal(safePercent(0, 0), 0);
  assert.equal(safePercent(5, 0), 0);
  assert.equal(safePercent(3, 4), 75);
  assert.equal(safePercent(15, 10), 100);
  assert.equal(safePercent(-2, 10), 0);
});

test('scaleBarPercent returns min baseline for zero and scales proportionally', () => {
  assert.equal(scaleBarPercent(0, 10, 6), 6);
  assert.equal(scaleBarPercent(0, 0, 0), 0);
  assert.equal(scaleBarPercent(5, 20, 4), 25);
  assert.equal(scaleBarPercent(20, 20, 4), 100);
});

test('buildLast7DaysSeries produces exactly 7 consecutive UTC buckets with accurate totals', () => {
  const now = new Date('2026-12-08T14:30:00Z');
  const series = buildLast7DaysSeries({
    now,
    userDates: ['2026-12-08T08:00:00Z', '2026-12-06T12:00:00Z', '2026-11-20T00:00:00Z'],
    lessonDates: ['2026-12-08T09:15:00Z', '2026-12-08T10:00:00Z'],
    practiceDates: ['2026-12-02T23:59:00Z', '2026-12-01T23:59:00Z'],
  });

  assert.equal(series.length, 7);
  assert.equal(series[0].dateKey, '2026-12-02');
  assert.equal(series[0].practiceEvents, 1);
  assert.equal(series[0].total, 1);

  assert.equal(series[4].dateKey, '2026-12-06');
  assert.equal(series[4].newUsers, 1);

  assert.equal(series[6].dateKey, '2026-12-08');
  assert.equal(series[6].label, 'Today');
  assert.equal(series[6].newUsers, 1);
  assert.equal(series[6].lessonsDone, 2);
  assert.equal(series[6].total, 3);
});

test('formatCompactCount formats small, thousand, and million numbers cleanly', () => {
  assert.equal(formatCompactCount(0), '0');
  assert.equal(formatCompactCount(42), '42');
  assert.equal(formatCompactCount(1250), '1,250');
  assert.equal(formatCompactCount(12500), '12.5K');
  assert.equal(formatCompactCount(2_000_000), '2M');
});

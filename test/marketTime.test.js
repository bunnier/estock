const assert = require('node:assert/strict');
const test = require('node:test');

const {
  isHKStockOpen,
  isMarketOpenForSymbol,
  isAnyMarketOpenForSymbols,
  getMarketStatusForSymbol,
} = require('../out/utils/marketTime');

const noHoliday = {
  isHoliday: async () => false,
};

const hkHolidayOnly = {
  isHoliday: async (market) => market === 'hk',
};

test('keeps China and Hong Kong market states independent', async () => {
  const date = new Date('2026-07-01T02:00:00.000Z');

  assert.equal(await isMarketOpenForSymbol('sh601318', date, hkHolidayOnly), true);
  assert.equal(await isMarketOpenForSymbol('hk00700', date, hkHolidayOnly), false);
});

test('ends Hong Kong half-day trading after the noon auction and delayed refresh', async () => {
  const statusAt = (time) => getMarketStatusForSymbol('hk00700', new Date(`2027-02-05T${time}:00+08:00`));

  assert.equal(await statusAt('08:59'), 'closed');
  assert.equal(await statusAt('09:00'), 'open');
  assert.equal(await statusAt('12:10'), 'open');
  assert.equal(await statusAt('12:11'), 'settling');
  assert.equal(await statusAt('12:25'), 'settling');
  assert.equal(await statusAt('12:26'), 'closed');
  assert.equal(await statusAt('13:00'), 'closed');
  assert.equal(await statusAt('16:15'), 'closed');
});

test('uses the Hong Kong half-day schedule on both year-end eves', async () => {
  const christmasEve = new Date('2027-12-24T13:00:00+08:00');
  const newYearsEve = new Date('2027-12-31T13:00:00+08:00');
  const regularDay = new Date('2027-12-30T13:00:00+08:00');

  assert.equal(await isHKStockOpen(christmasEve), false);
  assert.equal(await isAnyMarketOpenForSymbols(['hk00700'], newYearsEve), false);
  assert.equal(await isMarketOpenForSymbol('sh601318', christmasEve), true);
  assert.equal(await isHKStockOpen(regularDay), true);
});

test('uses market timezone instead of local timezone', async () => {
  const date = new Date('2026-07-02T01:30:00.000Z');

  assert.equal(await isMarketOpenForSymbol('sh601318', date, noHoliday), true);
  assert.equal(await isMarketOpenForSymbol('hk00700', date, noHoliday), true);
});

test('reports any market open only from the supplied symbols', async () => {
  const date = new Date('2026-07-01T06:00:00.000Z');

  assert.equal(await isAnyMarketOpenForSymbols(['hk00700'], date, hkHolidayOnly), false);
  assert.equal(await isAnyMarketOpenForSymbols(['sh601318', 'hk00700'], date, hkHolidayOnly), true);
});

test('reports post-session settling windows for delayed quote refresh', async () => {
  assert.equal(
    await getMarketStatusForSymbol('sh601318', new Date('2026-07-02T03:34:00.000Z'), noHoliday),
    'settling',
  );
  assert.equal(
    await getMarketStatusForSymbol('sh601318', new Date('2026-07-02T03:36:00.000Z'), noHoliday),
    'closed',
  );
  assert.equal(
    await getMarketStatusForSymbol('sh601318', new Date('2026-07-02T07:04:00.000Z'), noHoliday),
    'settling',
  );
  assert.equal(
    await getMarketStatusForSymbol('sh601318', new Date('2026-07-02T07:06:00.000Z'), noHoliday),
    'closed',
  );
  assert.equal(
    await getMarketStatusForSymbol('hk00700', new Date('2026-07-02T04:14:00.000Z'), noHoliday),
    'settling',
  );
  assert.equal(
    await getMarketStatusForSymbol('hk00700', new Date('2026-07-02T04:16:00.000Z'), noHoliday),
    'closed',
  );
  assert.equal(
    await getMarketStatusForSymbol('hk00700', new Date('2026-07-02T08:24:00.000Z'), noHoliday),
    'settling',
  );
  assert.equal(
    await getMarketStatusForSymbol('hk00700', new Date('2026-07-02T08:26:00.000Z'), noHoliday),
    'closed',
  );
});

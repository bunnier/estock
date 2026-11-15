const assert = require('node:assert/strict');
const test = require('node:test');
const httpClient = require('../out/providers/httpClient');
const { HolidayCalendar } = require('../out/utils/holidayCalendar');
const { getMarketStatusForSymbol } = require('../out/utils/marketTime');

for (const offline of [false, true]) {
  test(`uses the complete 2026 exchange calendar when API is ${offline ? 'offline' : 'incomplete'}`, async () => {
    const original = httpClient.httpGet;
    let requests = 0;
    httpClient.httpGet = async () => {
      requests++;
      if (offline) throw new Error('offline');
      return JSON.stringify([{ date: '2026-02-17', nationalHoliday: true }]);
    };
    try {
      const calendar = new HolidayCalendar();
      for (const day of ['01-02', '02-16', '02-18', '02-23', '04-06', '05-05', '06-19', '09-25', '10-07']) {
        assert.equal(await calendar.isHoliday('cn', `2026-${day}`), true, day);
      }
      for (const day of ['01-28', '02-24', '06-01', '10-08']) {
        assert.equal(await calendar.isHoliday('cn', `2026-${day}`), false, day);
      }
      for (const day of ['02-17', '02-18', '02-19', '04-07', '05-25', '10-19']) {
        assert.equal(await calendar.isHoliday('hk', `2026-${day}`), true, day);
      }
      for (const day of ['01-29', '04-29', '10-02', '10-07', '10-26']) {
        assert.equal(await calendar.isHoliday('hk', `2026-${day}`), false, day);
      }
      assert.equal(await getMarketStatusForSymbol('sh601318', new Date('2026-02-18T02:00:00Z'), calendar), 'closed');
      assert.equal(await getMarketStatusForSymbol('sh601318', new Date('2026-01-28T02:00:00Z'), calendar), 'open');
      assert.equal(await getMarketStatusForSymbol('sh601318', new Date('2026-02-28T02:00:00Z'), calendar), 'closed');
      assert.equal(requests, 0);
    } finally {
      httpClient.httpGet = original;
    }
  });
}

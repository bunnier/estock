const assert = require('node:assert/strict');
const test = require('node:test');
const httpClient = require('../out/providers/httpClient');
const { HolidayCalendar } = require('../out/utils/holidayCalendar');

test('retries a failed holiday request after one minute and caches the recovered calendar', async t => {
  let now = 0;
  let online = false;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(console, 'warn', () => {});
  const request = t.mock.method(httpClient, 'httpGet', async () => {
    if (!online) throw new Error('Offline.');
    return JSON.stringify([{ date: '2028-01-01', holidayTypes: ['Public'] }]);
  });

  const calendar = new HolidayCalendar();
  const isHoliday = () => calendar.isHoliday('cn', '2028-01-01');
  assert.deepEqual(await Promise.all([isHoliday(), isHoliday()]), [false, false]);
  assert.equal(request.mock.callCount(), 1);

  online = true;
  now = 59_999;
  assert.equal(await isHoliday(), false);
  assert.equal(request.mock.callCount(), 1);

  now = 60_000;
  assert.deepEqual(await Promise.all([isHoliday(), isHoliday()]), [true, true]);
  assert.equal(request.mock.callCount(), 2);

  now += 120_000;
  assert.equal(await isHoliday(), true);
  assert.equal(request.mock.callCount(), 2);
});

test('limits a holiday request cooldown to the failed market and year', async t => {
  const failedUrl = 'https://date.nager.at/api/v4/Holidays/CN/2028';
  t.mock.method(console, 'warn', () => {});
  const request = t.mock.method(httpClient, 'httpGet', async url => {
    if (url === failedUrl) return 'Invalid JSON.';
    const year = url.split('/').pop();
    return JSON.stringify([{ date: `${year}-01-01`, nationalHoliday: true }]);
  });

  const calendar = new HolidayCalendar();
  assert.equal(await calendar.isHoliday('cn', '2028-01-01'), false);
  assert.equal(await calendar.isHoliday('hk', '2028-01-01'), true);
  assert.equal(await calendar.isHoliday('cn', '2029-01-01'), true);
  assert.equal(request.mock.callCount(), 3);
});

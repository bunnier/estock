const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const https = require('node:https');
const Module = require('node:module');
const { PassThrough } = require('node:stream');
const test = require('node:test');
const { httpGet } = require('../out/providers/httpClient');

function mockResponses(t, send, statusCode = 200) {
  t.mock.method(https, 'get', (_url, _options, onResponse) => {
    const response = new PassThrough();
    response.complete = false;
    response.statusCode = statusCode;
    onResponse(response);
    send(response);
    return new EventEmitter();
  });
}

test('rejects an HTTP failure even when the response body is a valid holiday list', async t => {
  mockResponses(t, response => {
    response.complete = true;
    response.end('[]');
  }, 503);

  await assert.rejects(httpGet('https://example.test'), /status 503/);
});

test('rejects a response stream error after receiving partial data', async t => {
  const reset = new Error('connection reset');
  mockResponses(t, response => {
    response.write('partial body');
    response.destroy(reset);
  });

  await assert.rejects(httpGet('https://example.test'), error => error === reset);
});

test('an incomplete response releases the active refresh so the next quote reaches the status bar', { timeout: 2000 }, async t => {
  const vscode = require('./vscode');
  const originalLoad = Module._load;
  t.mock.method(Module, '_load', function (request, ...args) {
    return request === 'vscode' ? vscode : originalLoad.call(this, request, ...args);
  });
  const { StockService } = require('../out/stockService');
  const { TencentProvider } = require('../out/providers/tencentProvider');
  const settings = { watchList: ['hk00700'], displayList: ['hk00700'] };
  t.mock.method(vscode.workspace, 'getConfiguration', () => ({
    get: (key, fallback) => settings[key] ?? fallback,
  }));
  t.mock.method(console, 'warn', () => {});

  let requests = 0;
  mockResponses(t, response => {
    requests++;
    if (requests === 1) {
      response.write('v_r_hk00700="100~');
      response.destroy();
      return;
    }
    response.complete = true;
    response.end('v_r_hk00700="100~Tencent~00700~42.5~42~42~100~0~0~0";');
  });

  const prices = [];
  const service = new StockService();
  service.provider = new TencentProvider();
  service.holidayCalendar = { isHoliday: () => false };
  service.statusBar = {
    updateQuotes: quotes => prices.push(quotes[0].price),
    showMarketClosed() {},
  };
  await service.refreshOnce();
  await service.refreshOnce();

  assert.equal(requests, 2);
  assert.equal(prices.at(-1), 42.5);
});

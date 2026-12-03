/**
 * 开盘/收盘判断逻辑。
 * A 股：周一至周五。
 *   - 开盘集合竞价：9:15-9:25
 *   - 静默期：9:25-9:30（不刷新，但也不算休市）
 *   - 上午连续竞价：9:30-11:30
 *   - 午间延迟刷新：11:30-11:35
 *   - 午休：11:35-13:00
 *   - 下午连续竞价：13:00-15:00
 *   - 收盘集合竞价：14:57-15:00（已含在连续竞价内）
 *   - 收盘后延迟刷新：15:00-15:05
 *
 * 港股：周一至周五。
 *   - 开市前竞价：9:00-9:30
 *   - 上午持续交易：9:30-12:00
 *   - 午间延迟刷新：12:00-12:15
 *   - 午休：12:15-13:00
 *   - 下午持续交易：13:00-16:00
 *   - 收盘竞价：16:00-16:10（港股随机收市，取16:10）
 *   - 收盘后延迟刷新：16:10-16:25
 *   - 半日市的收盘竞价最迟在 12:10 结束，收盘后延迟刷新至 12:25。
 */

import { isHKHalfTradingDay } from './holidayCalendar';

export type MarketCode = 'cn' | 'hk';
export type MarketStatus = 'open' | 'settling' | 'closed';

export interface HolidayChecker {
  isHoliday(market: MarketCode, dateKey: string): boolean | Promise<boolean>;
}

interface TimeRange {
  start: number; // 分钟数（从 0 点起）。
  end: number;
}

interface MarketSession {
  open: TimeRange[];
  settling: TimeRange[];
}

const A_STOCK_SESSION: MarketSession = {
  open: [
    { start: 9 * 60 + 15, end: 11 * 60 + 30 },
    { start: 13 * 60, end: 15 * 60 },
  ],
  settling: [
    { start: 11 * 60 + 31, end: 11 * 60 + 35 },
    { start: 15 * 60 + 1, end: 15 * 60 + 5 },
  ],
};

const HK_STOCK_SESSION: MarketSession = {
  open: [
    { start: 9 * 60, end: 12 * 60 },
    { start: 13 * 60, end: 16 * 60 + 10 },
  ],
  settling: [
    { start: 12 * 60 + 1, end: 12 * 60 + 15 },
    { start: 16 * 60 + 11, end: 16 * 60 + 25 },
  ],
};

const HK_HALF_DAY_SESSION: MarketSession = {
  open: [{ start: 9 * 60, end: 12 * 60 + 10 }],
  settling: [{ start: 12 * 60 + 11, end: 12 * 60 + 25 }],
};

interface ZonedDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: string;
  dateKey: string;
}

const MARKET_TIME_ZONE: Record<MarketCode, string> = {
  cn: 'Asia/Shanghai',
  hk: 'Asia/Hong_Kong',
};

function getZonedDateParts(date: Date, market: MarketCode): ZonedDateParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: MARKET_TIME_ZONE[market],
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  });
  const parts = new Map(formatter.formatToParts(date).map(part => [part.type, part.value]));
  const year = Number(parts.get('year'));
  const month = Number(parts.get('month'));
  const day = Number(parts.get('day'));
  const hour = Number(parts.get('hour'));
  const minute = Number(parts.get('minute'));

  return {
    year,
    month,
    day,
    hour,
    minute,
    weekday: parts.get('weekday') || '',
    dateKey: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

function isWorkday(parts: ZonedDateParts): boolean {
  return parts.weekday !== 'Sat' && parts.weekday !== 'Sun';
}

function inRanges(parts: ZonedDateParts, ranges: TimeRange[]): boolean {
  const totalMin = parts.hour * 60 + parts.minute;
  return ranges.some(r => totalMin >= r.start && totalMin <= r.end);
}

function getMarketFromSymbol(symbol: string): MarketCode {
  return symbol.toLowerCase().startsWith('hk') ? 'hk' : 'cn';
}

function getMarketSession(market: MarketCode, dateKey: string): MarketSession {
  if (market === 'cn') return A_STOCK_SESSION;
  return isHKHalfTradingDay(dateKey) ? HK_HALF_DAY_SESSION : HK_STOCK_SESSION;
}

async function getMarketStatusForMarket(
  market: MarketCode,
  date: Date,
  holidayChecker?: HolidayChecker,
): Promise<MarketStatus> {
  const parts = getZonedDateParts(date, market);
  if (!isWorkday(parts)) return 'closed';
  if (holidayChecker && await holidayChecker.isHoliday(market, parts.dateKey)) return 'closed';
  const session = getMarketSession(market, parts.dateKey);
  if (inRanges(parts, session.open)) return 'open';
  if (inRanges(parts, session.settling)) return 'settling';
  return 'closed';
}

/** 判断当前是否处于 A 股交易时段（含集合竞价）。 */
export async function isAStockOpen(date: Date = new Date(), holidayChecker?: HolidayChecker): Promise<boolean> {
  return await getMarketStatusForMarket('cn', date, holidayChecker) === 'open';
}

/** 判断当前是否处于港股交易时段（含集合竞价）。 */
export async function isHKStockOpen(date: Date = new Date(), holidayChecker?: HolidayChecker): Promise<boolean> {
  return await getMarketStatusForMarket('hk', date, holidayChecker) === 'open';
}

/** 返回指定股票所属市场当前状态。 */
export function getMarketStatusForSymbol(
  symbol: string,
  date: Date = new Date(),
  holidayChecker?: HolidayChecker,
): Promise<MarketStatus> {
  return getMarketStatusForMarket(getMarketFromSymbol(symbol), date, holidayChecker);
}

/** 判断指定股票当前是否处于所属市场交易时段。 */
export async function isMarketOpenForSymbol(
  symbol: string,
  date: Date = new Date(),
  holidayChecker?: HolidayChecker,
): Promise<boolean> {
  return await getMarketStatusForSymbol(symbol, date, holidayChecker) === 'open';
}

/** 判断传入股票中是否至少有一个处于交易时段。 */
export async function isAnyMarketOpenForSymbols(
  symbols: string[],
  date: Date = new Date(),
  holidayChecker?: HolidayChecker,
): Promise<boolean> {
  for (const symbol of symbols) {
    if (await isMarketOpenForSymbol(symbol, date, holidayChecker)) {
      return true;
    }
  }
  return false;
}

/** 综合判断：任一市场开盘即视为开盘（用于决定是否刷新）。 */
export async function isMarketOpen(date: Date = new Date(), holidayChecker?: HolidayChecker): Promise<boolean> {
  return await isAStockOpen(date, holidayChecker) || await isHKStockOpen(date, holidayChecker);
}

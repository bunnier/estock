import { httpGet } from '../providers/httpClient';

export type MarketCode = 'cn' | 'hk';

interface NagerHoliday {
  date: string;
  name?: string;
  countryCode?: string;
  nationalHoliday?: boolean;
  holidayTypes?: string[];
}

const COUNTRY_BY_MARKET: Record<MarketCode, string> = {
  cn: 'CN',
  hk: 'HK',
};

// 已核对的交易所全年休市日优先于公共节假日 API；后者不包含全部补休安排。
// SSE: https://www.sse.com.cn/disclosure/dealinstruc/closed/c/c_20251222_10802510.shtml
// HKEX: https://www.hkex.com.hk/-/media/HKEX-Market/Services/Circulars-and-Notices/Participant-and-Members-Circulars/SEHK/2025/ce_SEHK_CT_075_2025.pdf
const EXCHANGE_HOLIDAYS_2026: Record<MarketCode, Set<string>> = {
  cn: new Set([
    '2026-01-01', '2026-01-02', '2026-01-03',
    '2026-02-15', '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20', '2026-02-21', '2026-02-22', '2026-02-23',
    '2026-04-04', '2026-04-05', '2026-04-06',
    '2026-05-01', '2026-05-02', '2026-05-03', '2026-05-04', '2026-05-05',
    '2026-06-19', '2026-06-20', '2026-06-21',
    '2026-09-25', '2026-09-26', '2026-09-27',
    '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07',
  ]),
  hk: new Set([
    '2026-01-01',
    '2026-02-17', '2026-02-18', '2026-02-19',
    '2026-04-03', '2026-04-06', '2026-04-07',
    '2026-05-01', '2026-05-25',
    '2026-06-19', '2026-07-01',
    '2026-10-01', '2026-10-19',
    '2026-12-25',
  ]),
};

// A 股暂按国务院办公厅国办发明电〔2026〕10 号安排，待交易所公布后核对。
// 港股全年休市和半日市均依据港交所通告 CT/077/26。
const HOLIDAYS_2027: Record<MarketCode, Set<string>> = {
  cn: new Set([
    '2027-01-01', '2027-01-02', '2027-01-03',
    '2027-02-05', '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09',
    '2027-02-10', '2027-02-11', '2027-02-12', '2027-02-13',
    '2027-04-03', '2027-04-04', '2027-04-05',
    '2027-05-01', '2027-05-02', '2027-05-03', '2027-05-04', '2027-05-05',
    '2027-06-09', '2027-09-15',
    '2027-10-01', '2027-10-02', '2027-10-03', '2027-10-04', '2027-10-05', '2027-10-06', '2027-10-07',
  ]),
  hk: new Set([
    '2027-01-01', '2027-02-08', '2027-02-09', '2027-03-26', '2027-03-29',
    '2027-04-05', '2027-05-13', '2027-06-09', '2027-07-01', '2027-09-16',
    '2027-10-01', '2027-10-08', '2027-12-27',
  ]),
};

const BUILT_IN_HOLIDAYS: Partial<Record<number, Record<MarketCode, Set<string>>>> = {
  2026: EXCHANGE_HOLIDAYS_2026,
  2027: HOLIDAYS_2027,
};

const HK_HALF_TRADING_DAYS = new Set(['2027-02-05', '2027-12-24', '2027-12-31']);

export function isHKHalfTradingDay(dateKey: string): boolean {
  return HK_HALF_TRADING_DAYS.has(dateKey);
}

function cacheKey(market: MarketCode, year: number): string {
  return `${market}:${year}`;
}

function isPublicHoliday(holiday: NagerHoliday): boolean {
  if (holiday.nationalHoliday) {
    return true;
  }
  return holiday.holidayTypes?.includes('Public') === true;
}

export class HolidayCalendar {
  private static readonly RETRY_DELAY_MS = 60_000;
  private cache = new Map<string, { holidays: Promise<Set<string>>; retryAt: number }>();

  async isHoliday(market: MarketCode, dateKey: string): Promise<boolean> {
    const year = Number(dateKey.slice(0, 4));
    const holidays = await this.getHolidays(market, year);
    return holidays.has(dateKey);
  }

  private getHolidays(market: MarketCode, year: number): Promise<Set<string>> {
    const local = BUILT_IN_HOLIDAYS[year]?.[market];
    if (local) return Promise.resolve(local);
    const key = cacheKey(market, year);
    const cached = this.cache.get(key);
    if (cached && Date.now() < cached.retryAt) {
      return cached.holidays;
    }

    const entry = {
      retryAt: Infinity,
      holidays: this.fetchHolidays(market, year).catch(error => {
        console.warn(`[estock] holiday api failed for ${COUNTRY_BY_MARKET[market]}/${year}`, error);
        // 同一市场的多只股票共享本次失败结果，冷却结束后按需重试。
        entry.retryAt = Date.now() + HolidayCalendar.RETRY_DELAY_MS;
        return new Set<string>();
      }),
    };
    this.cache.set(key, entry);
    return entry.holidays;
  }

  private async fetchHolidays(market: MarketCode, year: number): Promise<Set<string>> {
    const country = COUNTRY_BY_MARKET[market];
    const url = `https://date.nager.at/api/v4/Holidays/${country}/${year}`;

    const text = await httpGet(url, {}, 'utf-8');
    const holidays = JSON.parse(text) as NagerHoliday[];
    return new Set(
      holidays
        .filter(h => typeof h.date === 'string' && isPublicHoliday(h))
        .map(h => h.date),
    );
  }
}

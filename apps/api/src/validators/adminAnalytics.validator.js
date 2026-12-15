import Joi from 'joi';

const MS_PER_DAY = 86_400_000;
const DEFAULT_WINDOW_DAYS = 30;
const MAX_RANGE_DAYS = 366;

export function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function shiftUtcDate(isoDate, deltaDays) {
  const baseMs = Date.parse(`${isoDate}T00:00:00.000Z`);
  return new Date(baseMs + deltaDays * MS_PER_DAY).toISOString().slice(0, 10);
}

const isoDateField = Joi.string()
  .trim()
  .custom((value, helpers) => {
    if (!isValidIsoDate(value)) {
      return helpers.message('Format tanggal harus YYYY-MM-DD yang valid');
    }
    return value;
  });

export const analyticsQuerySchema = Joi.object({
  start_date: isoDateField.optional(),
  end_date: isoDateField.optional(),
  product_id: Joi.string().uuid().optional(),
}).custom((value, helpers) => {
  const todayUtc = new Date().toISOString().slice(0, 10);

  if (value.start_date && value.end_date) {
    if (value.start_date > value.end_date) {
      return helpers.message('start_date tidak boleh lebih besar dari end_date');
    }
    const spanDays =
      Math.round((Date.parse(`${value.end_date}T00:00:00.000Z`) - Date.parse(`${value.start_date}T00:00:00.000Z`)) / MS_PER_DAY) + 1;
    if (spanDays > MAX_RANGE_DAYS) {
      return helpers.message(`Rentang tanggal maksimal ${MAX_RANGE_DAYS} hari`);
    }
  } else if (value.start_date && !value.end_date && value.start_date > todayUtc) {
    return helpers.message('start_date tidak boleh melebihi tanggal hari ini');
  }

  return value;
});

/**
 * Resolve `[start_date, end_date]` into UTC ISO bounds and a continuous list of `YYYY-MM-DD` strings.
 */
export function resolveDateRange({ start_date, end_date } = {}) {
  const todayUtc = new Date().toISOString().slice(0, 10);
  const endDate = end_date || todayUtc;
  const startDate = start_date || shiftUtcDate(endDate, -(DEFAULT_WINDOW_DAYS - 1));

  const startMs = Date.parse(`${startDate}T00:00:00.000Z`);
  const endMs = Date.parse(`${endDate}T00:00:00.000Z`);
  const allDates = [];

  for (let ms = startMs; ms <= endMs; ms += MS_PER_DAY) {
    allDates.push(new Date(ms).toISOString().slice(0, 10));
  }

  return {
    startDate,
    endDate,
    startIso: `${startDate}T00:00:00.000Z`,
    endIso: `${endDate}T23:59:59.999Z`,
    allDates,
  };
}

export const FORECAST_EVENT_MODES = [
  'normal',
  'pameran_bi',
  'awal_ramadan',
  'menjelang_lebaran',
  'menjelang_idul_adha',
  // Legacy v1 aliases kept backward-compatible
  'ramadan',
  'pra_idul_fitri',
  'idul_fitri',
  'idul_adha',
  'acara_bi',
];

export const stockForecastQuerySchema = Joi.object({
  days: Joi.number().integer().min(1).max(30).default(7),
  event_mode: Joi.string()
    .valid(...FORECAST_EVENT_MODES)
    .default('normal'),
  start_date: isoDateField.optional(),
});


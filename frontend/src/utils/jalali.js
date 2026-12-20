// Jalali calendar helpers (identical math to the original file)

export const JMONTHS = ['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];
export const JWDAYS_SHORT = ['ش','ی','د','س','چ','پ','ج'];
export const JWDAYS_LONG = ['شنبه','یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه'];

const div = (a, b) => Math.trunc(a / b);
const mod = (a, b) => a - Math.trunc(a / b) * b;

export function g2j(gy, gm, gd) {
  const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  let jy = gy <= 1600 ? 0 : 979;
  gy -= gy <= 1600 ? 621 : 1600;
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days = 365 * gy + div(gy2 + 3, 4) - div(gy2 + 99, 100) + div(gy2 + 399, 400) - 80 + gd + gdm[gm - 1];
  jy += 33 * div(days, 12053);
  days = mod(days, 12053);
  jy += 4 * div(days, 1461);
  days = mod(days, 1461);
  if (days > 365) { jy += div(days - 1, 365); days = mod(days - 1, 365); }
  const jm = days < 186 ? 1 + div(days, 31) : 7 + div(days - 186, 30);
  const jd = 1 + (days < 186 ? mod(days, 31) : mod(days - 186, 30));
  return [jy, jm, jd];
}

export function j2g(jy, jm, jd) {
  let gy = jy <= 979 ? 621 : 1600;
  jy -= jy <= 979 ? 0 : 979;
  let days = 365 * jy + div(jy, 33) * 8 + div(mod(jy, 33) + 3, 4) + 78 + jd + (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  gy += 400 * div(days, 146097);
  days = mod(days, 146097);
  if (days > 36524) {
    gy += 100 * div(--days, 36524);
    days = mod(days, 36524);
    if (days >= 365) days++;
  }
  gy += 4 * div(days, 1461);
  days = mod(days, 1461);
  gy += div(days, 365);
  days = mod(days, 365);
  let gd = days + 1;
  const sal = [0, 31, (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm;
  for (gm = 1; gm <= 12; gm++) { if (gd <= sal[gm]) break; gd -= sal[gm]; }
  return [gy, gm, gd];
}

const isLeapJ = jy => ((jy + 12) % 33) % 4 === 1;
export const jMonthLen = (jy, jm) => (jm <= 6 ? 31 : jm <= 11 ? 30 : isLeapJ(jy) ? 30 : 29);
export const jToStr = (jy, jm, jd) => jy + '-' + String(jm).padStart(2, '0') + '-' + String(jd).padStart(2, '0');
export const todayJ = () => { const d = new Date(); return g2j(d.getFullYear(), d.getMonth() + 1, d.getDate()); };

export function daysUntil(str) {
  if (!str) return null;
  const parts = str.split('-').map(Number);
  if (parts.length !== 3) return null;
  const [gy, gm, gd] = j2g(parts[0], parts[1], parts[2]);
  const exp = new Date(gy, gm - 1, gd);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((exp - today) / 86400000);
}

export function parseJalaliInput(s) {
  if (!s) return '';
  const norm = normalizeDigits(s).replace(/[^\d/-]/g, '');
  const parts = norm.split(/[-/]/);
  if (parts.length !== 3) return null;
  const [y, m, d] = parts.map(Number);
  if (!y || !m || !d) return null;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  if (d > jMonthLen(y, m)) return null;
  return jToStr(y, m, d);
}

// ============ Numbers (Persian digits) ============

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
export const toFa = s => String(s).replace(/[0-9]/g, d => FA_DIGITS[d]);
export const normalizeDigits = s => String(s)
  .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
  .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
export const faNum = n => toFa(Number(n).toLocaleString('en-US').replace(/,/g, '٬'));
export const faNumNoSep = n => toFa(n);
export const money = n => faNum(n) + ' تومان';

// تبدیل ورودی کاربر (ارقام فارسی، ممیز فارسی/عربی) به عدد اعشاری
export const toNumber = s => {
  const raw = normalizeDigits(String(s ?? '')).replace(/[٫]/g, '.').replace(/[^\d.\-]/g, '');
  const n = parseFloat(raw);
  return Number.isFinite(n) ? n : 0;
};
// نمایش تعداد (اعشاری مجاز، حداکثر ۳ رقم اعشار)
export const faQty = n => {
  const x = Math.round(Number(n || 0) * 1000) / 1000;
  return toFa(x.toLocaleString('en-US', { maximumFractionDigits: 3 }).replace('.', '٫'));
};

export function formatJDate(str) {
  if (!str) return '—';
  const [jy, jm, jd] = str.split('-').map(Number);
  if (isNaN(jy) || isNaN(jm) || isNaN(jd)) return str;
  return faNumNoSep(jd) + ' ' + JMONTHS[jm - 1] + ' ' + faNumNoSep(jy);
}

export function formatJInput(str) {
  if (!str) return '';
  const [jy, jm, jd] = str.split('-');
  return `${jy}/${jm}/${jd}`;
}
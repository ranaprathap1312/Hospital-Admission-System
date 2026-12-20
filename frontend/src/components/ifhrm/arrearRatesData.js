/**
 * Official Revised Rate of House Rent Allowance (HRA) slabs
 * and Monthly DA Rates (Jan-2000 to Dec-2026).
 */

export const DEFAULT_HRA_SLABS_2000 = [
  { slNo: 1, label: 'Upto 5299', min: 0, max: 5299, hra: 240 },
  { slNo: 2, label: '5300 – 6699', min: 5300, max: 6699, hra: 300 },
  { slNo: 3, label: '6700 – 8189', min: 6700, max: 8189, hra: 360 },
  { slNo: 4, label: '8190 – 9299', min: 8190, max: 9299, hra: 440 },
  { slNo: 5, label: '9300 – 10599', min: 9300, max: 10599, hra: 540 },
  { slNo: 6, label: '10600 – 11899', min: 10600, max: 11899, hra: 640 },
  { slNo: 7, label: '11900 – 13769', min: 11900, max: 13769, hra: 760 },
  { slNo: 8, label: '13770 – 14509', min: 13770, max: 14509, hra: 880 },
  { slNo: 9, label: '14510 – 15999', min: 14510, max: 15999, hra: 1000 },
  { slNo: 10, label: '16000 – 17299', min: 16000, max: 17299, hra: 1120 },
  { slNo: 11, label: '17300 – 19529', min: 17300, max: 19529, hra: 1240 },
  { slNo: 12, label: '19530 – 20089', min: 19530, max: 20089, hra: 1360 },
  { slNo: 13, label: '20090 – 21019', min: 20090, max: 21019, hra: 1400 },
  { slNo: 14, label: '21020 – 21579', min: 21020, max: 21579, hra: 1400 },
  { slNo: 15, label: '21580 – 22139', min: 21580, max: 22139, hra: 1400 },
  { slNo: 16, label: '22140 – 24999', min: 22140, max: 24999, hra: 1400 },
  { slNo: 17, label: '25000 and above', min: 25000, max: 99999999, hra: 1400 }
];

export const DEFAULT_HRA_SLABS_2016 = [
  { slNo: 1, label: 'Upto 13,600', min: 0, max: 13600, hra: 600 },
  { slNo: 2, label: '13,601 – 17,200', min: 13601, max: 17200, hra: 700 },
  { slNo: 3, label: '17,201 – 21,000', min: 17201, max: 21000, hra: 800 },
  { slNo: 4, label: '21,001 – 23,900', min: 21001, max: 23900, hra: 1000 },
  { slNo: 5, label: '23,901 – 27,200', min: 23901, max: 27200, hra: 1200 },
  { slNo: 6, label: '27,201 – 30,600', min: 27201, max: 30600, hra: 1500 },
  { slNo: 7, label: '30,601 – 35,400', min: 30601, max: 35400, hra: 1700 },
  { slNo: 8, label: '35,401 – 37,300', min: 35401, max: 37300, hra: 1800 },
  { slNo: 9, label: '37,301 – 41,100', min: 37301, max: 41100, hra: 2300 },
  { slNo: 10, label: '41,101 – 44,500', min: 41101, max: 44500, hra: 2600 },
  { slNo: 11, label: '44,501 – 50,200', min: 44501, max: 50200, hra: 2900 },
  { slNo: 12, label: '50,201 – 51,600', min: 50201, max: 51600, hra: 3100 },
  { slNo: 13, label: '51,601 – 54,000', min: 51601, max: 54000, hra: 3200 },
  { slNo: 14, label: '54,001 – 55,500', min: 54001, max: 55500, hra: 3200 },
  { slNo: 15, label: '55,501 – 56,900', min: 55501, max: 56900, hra: 3200 },
  { slNo: 16, label: '56,901 – 64,200', min: 56901, max: 64200, hra: 3200 },
  { slNo: 17, label: '64,201 and above', min: 64201, max: 99999999, hra: 3200 }
];

const DA_EFFECTIVE_SCHEDULE = [
  { from: '2000-01', rate: 38, wef: '01/01/2000' },
  { from: '2000-07', rate: 41, wef: '01/07/2000' },
  { from: '2001-01', rate: 43, wef: '01/01/2001' },
  { from: '2001-07', rate: 45, wef: '01/07/2001' },
  { from: '2002-10', rate: 49, wef: '01/10/2002' },
  { from: '2003-07', rate: 52, wef: '01/07/2003' },
  { from: '2004-02', rate: 55, wef: '01/02/2004' },
  { from: '2004-07', rate: 59, wef: '01/07/2004' },
  { from: '2005-01', rate: 61, wef: '01/01/2005' },
  { from: '2005-04', rate: 64, wef: '01/04/2005' },
  { from: '2005-07', rate: 67, wef: '01/07/2005' },
  { from: '2006-01', rate: 0, wef: '01/01/2006' },
  { from: '2006-07', rate: 2, wef: '01/07/2006' },
  { from: '2007-01', rate: 6, wef: '01/01/2007' },
  { from: '2007-07', rate: 9, wef: '01/07/2007' },
  { from: '2008-01', rate: 12, wef: '01/01/2008' },
  { from: '2008-07', rate: 16, wef: '01/07/2008' },
  { from: '2009-01', rate: 22, wef: '01/01/2009' },
  { from: '2009-07', rate: 27, wef: '01/07/2009' },
  { from: '2010-01', rate: 35, wef: '01/01/2010' },
  { from: '2010-07', rate: 45, wef: '01/07/2010' },
  { from: '2011-01', rate: 51, wef: '01/01/2011' },
  { from: '2011-07', rate: 58, wef: '01/07/2011' },
  { from: '2012-01', rate: 65, wef: '01/01/2012' },
  { from: '2012-07', rate: 72, wef: '01/07/2012' },
  { from: '2013-01', rate: 80, wef: '01/01/2013' },
  { from: '2013-07', rate: 90, wef: '01/07/2013' },
  { from: '2014-01', rate: 100, wef: '01/01/2014' },
  { from: '2014-07', rate: 107, wef: '01/07/2014' },
  { from: '2015-01', rate: 113, wef: '01/01/2015' },
  { from: '2015-07', rate: 119, wef: '01/07/2015' },
  { from: '2016-01', rate: 0, wef: '01/01/2016' },
  { from: '2016-07', rate: 2, wef: '01/07/2016' },
  { from: '2017-01', rate: 4, wef: '01/01/2017' },
  { from: '2017-07', rate: 5, wef: '01/07/2017' },
  { from: '2018-01', rate: 7, wef: '01/01/2018' },
  { from: '2018-07', rate: 9, wef: '01/07/2018' },
  { from: '2019-01', rate: 12, wef: '01/01/2019' },
  { from: '2019-07', rate: 17, wef: '01/07/2019' },
  { from: '2020-01', rate: 17, wef: '01/01/2020' },
  { from: '2020-07', rate: 17, wef: '01/07/2020' },
  { from: '2021-01', rate: 17, wef: '01/01/2021' },
  { from: '2021-07', rate: 17, wef: '01/07/2021' },
  { from: '2022-01', rate: 31, wef: '01/01/2022' },
  { from: '2022-07', rate: 34, wef: '01/07/2022' },
  { from: '2023-01', rate: 38, wef: '01/01/2023' },
  { from: '2023-04', rate: 42, wef: '01/04/2023' },
  { from: '2023-07', rate: 46, wef: '01/07/2023' },
  { from: '2024-01', rate: 50, wef: '01/01/2024' },
  { from: '2024-07', rate: 53, wef: '01/07/2024' },
  { from: '2025-01', rate: 55, wef: '01/01/2025' },
  { from: '2025-07', rate: 58, wef: '01/07/2025' },
  { from: '2026-01', rate: 60, wef: '01/01/2026' },
  { from: '2026-07', rate: 63, wef: '01/07/2026' }
];

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function buildDefaultMonthlyDaRates() {
  const rows = [];
  let slNo = 1;
  for (let year = 2000; year <= 2026; year++) {
    for (let m = 0; m < 12; m++) {
      const ym = `${year}-${String(m + 1).padStart(2, '0')}`;
      let active = DA_EFFECTIVE_SCHEDULE[0];
      for (let i = 0; i < DA_EFFECTIVE_SCHEDULE.length; i++) {
        if (DA_EFFECTIVE_SCHEDULE[i].from <= ym) {
          active = DA_EFFECTIVE_SCHEDULE[i];
        } else {
          break;
        }
      }
      rows.push({
        slNo,
        year,
        yearMonth: ym,
        month: `${MONTHS_SHORT[m]}-${year}`,
        daRate: active.rate,
        wef: active.wef
      });
      slNo += 1;
    }
  }
  return rows;
}

export function lookupHraAmount(payAmount, midIso, slabs2000, slabs2016) {
  const pay = Math.max(0, Number(payAmount) || 0);
  if (pay <= 0) return 0;
  const activeSlabs = midIso >= '2016-01-01' ? slabs2016 : slabs2000;
  const match = (activeSlabs || []).find((s) => pay >= s.min && pay <= s.max);
  return match ? Number(match.hra) || 0 : 0;
}

export function lookupDaRate(yearMonth, monthlyDaRates) {
  const found = (monthlyDaRates || []).find((r) => r.yearMonth === yearMonth);
  if (found) return Number(found.daRate) || 0;
  // Fallback if outside 2000-2026
  const last = monthlyDaRates?.[monthlyDaRates.length - 1];
  return last ? Number(last.daRate) || 0 : 0;
}

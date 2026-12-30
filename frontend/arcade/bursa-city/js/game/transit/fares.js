/** Fares in Bursa from 2024 on, by the date they took effect. */
// R5 §4, §6. Use the earliest documented BursaKart tariff for the spring gap.
const cards = [
  ['2024-08-01', 20, 20, 0, 0], ['2025-02-01', 26, 24.15, 6.5, 0],
  ['2025-07-07', 35, 31, 8.5, 0], ['2026-10-01', 50, 43.75, 12, 5],
];
const minibuses = [['2024-02-01', 19.5], ['2024-08-01', 25], ['2025-02-01', 30], ['2025-07-01', 35], ['2026-10-01', 50]];
const taxis = [
  ['2024-01-30', 23, 22, 70], ['2024-08-11', 30, 30, 90], ['2025-02-09', 36, 36, 115],
  ['2025-07-20T08:00Z', 45, 40, 140], ['2026-03-15T08:00Z', 52, 45, 150], ['2026-10-11', 65, 55, 190],
];
for (const rows of [cards, minibuses, taxis]) for (const row of rows) row[0] = Date.parse(row[0]);
const tariff = (table, date) => table.findLast(([from]) => +date >= from) ?? table[0];
export const railFare = (date) => tariff(cards, date)[1];
export const busFare = (date) => tariff(cards, date)[2];
export const railRefund = (date, calls) => (calls < 1 || calls > 11) ? 0 : tariff(cards, date)[calls <= 5 ? 3 : 4];
export const minibusFare = (date) => tariff(minibuses, date)[1];
export const taxiFare = (date, metres) => {
  const [, open, km, min] = tariff(taxis, date);
  return metres == null ? open : Math.max(min, Math.round(open * 100 + km * metres / 10) / 100);
};
export const tl = (value) => `${value.toFixed(2)} TL`;

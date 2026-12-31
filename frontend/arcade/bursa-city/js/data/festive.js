/** What hangs from the lamp posts of the avenues, by the calendar: flags on the national days, lights around New Year. */
const DAYS = [[4, 20, 24], [5, 16, 20], [8, 27, 31], [10, 26, 30]];
export function festive(date) {
  const [m, d] = [date.getUTCMonth() + 1, date.getUTCDate()];
  if ((m === 12 && d >= 10) || (m === 1 && d <= 8)) return 'lights';
  return DAYS.some(([q, a, b]) => q === m && d >= a && d <= b) ? 'flags' : null;
}

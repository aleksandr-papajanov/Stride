export const dayPattern = '^[0-9]{4}-[0-9]{2}-[0-9]{2}$';
const dayFormat = new RegExp(dayPattern);

export function parseCalendarDay(day) {
  if (typeof day !== 'string' || !dayFormat.test(day)) return null;
  const date = new Date(day + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day ? date : null;
}

export function dateKey(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return [String(date.getFullYear()).padStart(4, '0'), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

export function dateObject(day) {
  return new Date(day + 'T12:00:00');
}

export function weekDates(day) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = dateObject(day);
    date.setDate(date.getDate() - 6 + index);
    return date;
  }).filter((date) => date.getFullYear() >= 0);
}

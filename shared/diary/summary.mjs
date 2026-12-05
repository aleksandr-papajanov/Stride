export function summarizeEntries(entries) {
  const totals = {};
  for (const { day, kind, amount } of entries) {
    const daily = totals[day] ??= {};
    const total = daily[kind] ??= { count: 0, amount: 0 };
    total.count++;
    total.amount += amount;
  }
  return { entries, totals };
}

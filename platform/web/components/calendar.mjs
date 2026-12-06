import { readFile } from 'node:fs/promises';
import { renderTemplate } from '../assets.mjs';

export async function renderCalendar(calendarLabel) {
  const template = await readFile(new URL('calendar.html', import.meta.url), 'utf8');
  return renderTemplate(template, { calendarLabel });
}

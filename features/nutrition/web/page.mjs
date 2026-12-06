import { readFile } from 'node:fs/promises';
import { renderTemplate } from '../../../platform/web/assets.mjs';
import { renderCalendar } from '../../../platform/web/components/calendar.mjs';
import { renderBackControl } from '../../../platform/web/components/back-control.mjs';
import { renderEditorList } from '../../../platform/web/components/editor-list.mjs';
import { calorieLimits, gramsLimit, mealKind, mealNameLimit, nutritionApiPath } from '../contract.mjs';

const read = (file) => readFile(new URL(file, import.meta.url), 'utf8');

export const nutritionPage = {
  path: '/nutrition',
  title: 'Nutrition',
  async renderPage() {
    const [page, calendar] = await Promise.all([read('diary.html'), renderCalendar('Nutrition calendar')]);
    return renderTemplate(page, { calendar, api: nutritionApiPath, kind: mealKind });
  },
};

export const nutritionEditPage = {
  path: '/nutrition/edit',
  section: nutritionPage.path,
  title: 'Edit meals',
  async renderPage() {
    const [page, editor] = await Promise.all([
      read('manage.html'), read('editor.html'),
    ]);
    return renderTemplate(page, {
      api: nutritionApiPath,
      kind: mealKind,
      backControl: renderBackControl('Back to diary', { href: nutritionPage.path, binding: "dayHref('/nutrition')" }),
      editor: renderTemplate(editor, {
        mealList: renderEditorList({
          id: 'meal-list-title', title: 'Nutrition', loading: '!loaded && !showRetry',
          create: { label: 'Add entry', action: 'newMeal', disabled: 'controlsDisabled' },
          empty: { show: 'showEmpty', binding: 'emptyLabel' },
          rows: {
            each: 'entry in sectionEntries', key: 'entry.id', selected: 'editId === entry.id', disabled: 'busy',
            select: 'edit(entry)', label: 'entry.name', details: 'detailsLabel(entry)',
            remove: { label: 'deleteLabel(entry)', action: 'deleteEntry(entry)' },
          },
        }),
        kind: mealKind, api: nutritionApiPath, nameMaxLength: mealNameLimit, gramsLimit, ...calorieLimits,
      }),
    });
  },
};

export const nutritionSettingsPage = {
  path: '/nutrition/settings',
  section: nutritionPage.path,
  title: 'Settings',
  inSubmenu: true,
  renderPage: () => read('settings.html'),
};

import { readFile } from 'node:fs/promises';
import { renderTemplate } from '../../../platform/web/assets.mjs';
import { renderBackControl } from '../../../platform/web/components/back-control.mjs';
import { renderEditorList } from '../../../platform/web/components/editor-list.mjs';
import { renderFilterForm } from '../../../platform/web/components/filter-form.mjs';
import { profileLimits, vacancyStatuses } from '../contract.mjs';

const path = '/jobs';

export const jobsPage = {
  path,
  title: 'Jobs',
  icon: 'work',
  submenuTitle: 'Vacancies',
  async renderPage() {
    const statuses = Object.entries(vacancyStatuses).map(([key, label]) => '<option value="' + key + '">' + label + '</option>').join('');
    const [page, fields] = await Promise.all(['vacancies.html', 'vacancy-filters.html']
      .map((file) => readFile(new URL(file, import.meta.url), 'utf8')));
    return renderTemplate(page, {
      statuses,
      filters: renderFilterForm({
        label: 'Filter vacancies', searchLabel: 'Search vacancies', query: 'query',
        queryLimit: 120, placeholder: 'Job or employer', fields: renderTemplate(fields, { statuses }),
      }),
    });
  },
};

export const jobVacancyPage = {
  path: path + '/vacancy',
  section: path,
  title: 'Vacancy details',
  async renderPage() {
    return renderTemplate(await readFile(new URL('vacancy.html', import.meta.url), 'utf8'), {
      backControl: renderBackControl('Back to vacancies', { href: path, binding: 'backHref' }),
    });
  },
};

export const jobProfilesPage = {
  path: path + '/profiles',
  section: path,
  title: 'Search profiles',
  inSubmenu: true,
  async renderPage() {
    return renderTemplate(await readFile(new URL('profiles.html', import.meta.url), 'utf8'), {
      ...profileLimits,
      profileList: renderEditorList({
        id: 'job-profiles-heading', title: 'Profiles', loading: 'busy && !profiles.length',
        create: { label: 'Add profile', action: 'newProfile', disabled: 'busy' },
        empty: { show: 'empty', text: 'No search profiles yet.' },
        rows: {
          each: 'profile in profiles', key: 'profile.id', selected: 'isEditing(profile.id)', disabled: 'busy',
          select: 'edit(profile.id)', label: 'profile.name', details: 'profile.active ? \'\' : \'Paused\'',
        },
      }),
    });
  },
};

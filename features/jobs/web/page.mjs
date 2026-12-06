import { readFile } from 'node:fs/promises';
import { renderTemplate } from '../../../platform/web/assets.mjs';
import { renderBackControl } from '../../../platform/web/components/back-control.mjs';
import { renderEditorList } from '../../../platform/web/components/editor-list.mjs';
import { profileLimits, vacancyStatuses } from '../contract.mjs';

const path = '/jobs';

export const jobsPage = {
  path,
  title: 'Jobs',
  submenu: [{ path, title: 'Vacancies' }, { path: path + '/profiles', title: 'Search profiles' }],
  async renderPage() {
    const statuses = Object.entries(vacancyStatuses).map(([key, label]) => '<option value="' + key + '">' + label + '</option>').join('');
    return renderTemplate(await readFile(new URL('vacancies.html', import.meta.url), 'utf8'), { statuses });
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

import Alpine from '@alpinejs/csp';
import { confirmAction } from '../../../platform/web/components/confirm-action.js';
import { brand } from '../../../platform/brand.mjs';
import { jsonClient } from '../../../platform/client.mjs';
import { uuidPattern } from '../../../platform/input.mjs';
import { jobsApiPath, jobsTimeZone, pdfMaxBytes, vacancyStatuses } from '../contract.mjs';

const request = jsonClient({ path: jobsApiPath });
const blankProfile = () => ({ name: '', description: '', locations: '', instructions: '', cv_text: '', active: true });
const dateFormat = new Intl.DateTimeFormat(document.documentElement.lang, { dateStyle: 'medium', timeZone: jobsTimeZone });

const vacancyIdFormat = new RegExp(uuidPattern);
const vacancyFilters = { q: '', profile_id: '', status: '', sort: 'recent', from: '' };

function vacancyListParams(query, page) {
  const params = new URLSearchParams();
  for (const [key, defaultValue] of Object.entries(vacancyFilters)) {
    if (query[key] !== defaultValue) params.set(key, query[key]);
  }
  if (page > 1) params.set('page', page);
  return params;
}

function readVacancyList() {
  const params = new URLSearchParams(location.search);
  const query = Object.fromEntries(Object.entries(vacancyFilters).map(([key, fallback]) => [key, params.get(key) ?? fallback]));
  const page = Number(params.get('page'));
  return { query, page: Number.isInteger(page) && page >= 1 && page <= 10000 ? page : 1 };
}

function vacancyListHref(params) {
  return params.size ? '/jobs?' + params : '/jobs';
}

function encodePdf(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(reader.result.split(',')[1]));
    reader.addEventListener('error', () => reject(new Error('Could not read the CV file.')));
    reader.readAsDataURL(file);
  });
}

Alpine.data('jobProfiles', () => ({
  profiles: [],
  draft: blankProfile(),
  removeAttachment: false,
  busy: false,
  error: '',
  message: '',
  async init() {
    this.busy = true;
    try {
      this.profiles = await request('/profiles');
    } catch (error) {
      this.error = error.message;
    } finally {
      this.busy = false;
    }
  },
  get empty() { return !this.profiles.length && !this.busy && !this.error; },
  get editorTitle() { return this.draft.id ? 'Edit profile' : 'New profile'; },
  get hasAttachment() { return this.draft.has_pdf && !this.removeAttachment; },
  get pdfLink() { return this.hasAttachment ? jobsApiPath + '/profiles/' + this.draft.id + '/cv' : null; },
  isEditing(id) { return this.draft.id === id; },
  resetEditor(draft) {
    this.draft = draft;
    this.removeAttachment = false;
    this.$refs.pdf.value = '';
    this.message = '';
    this.error = '';
  },
  newProfile() { this.resetEditor(blankProfile()); },
  removePdf() { this.removeAttachment = true; },
  async edit(id) {
    this.busy = true;
    this.error = '';
    try {
      this.resetEditor(await request('/profiles/' + id));
    } catch (error) {
      this.error = error.message;
    } finally {
      this.busy = false;
    }
  },
  async save() {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    this.message = '';
    try {
      const { id, has_pdf, ...draft } = this.draft;
      const file = this.$refs.pdf.files[0];
      if (file) {
        if (file.size > pdfMaxBytes) throw new Error('Upload a PDF of up to 1 MiB.');
        draft.cv_pdf = await encodePdf(file);
      } else if (this.removeAttachment) {
        draft.cv_pdf = null;
      }
      const saved = await request(id ? '/profiles/' + id : '/profiles', id ? 'PUT' : 'POST', draft);
      this.resetEditor(saved);
      const summary = { id: saved.id, name: saved.name, active: saved.active };
      this.profiles = [...this.profiles.filter((profile) => profile.id !== saved.id), summary]
        .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
      this.message = 'Profile saved.';
    } catch (error) {
      this.error = error.message;
    } finally {
      this.busy = false;
    }
  },
}));

Alpine.data('jobVacancies', () => ({
  profiles: [],
  entries: [],
  query: { ...vacancyFilters },
  appliedQuery: { ...vacancyFilters },
  page: 1,
  hasMore: false,
  busy: false,
  loading: true,
  error: '',
  message: '',
  listRequest: 0,
  async init() {
    const { query, page } = readVacancyList();
    this.query = { ...query };
    this.appliedQuery = query;
    this.load(page);
    try {
      this.profiles = await request('/profiles');
    } catch (error) {
      this.error = error.message;
    }
  },
  get hasRows() { return this.entries.length > 0; },
  get empty() { return !this.loading && !this.error && !this.hasRows; },
  get showPagination() { return this.page > 1 || this.hasMore; },
  get pageLabel() { return 'Page ' + this.page; },
  get atFirst() { return this.loading || this.busy || this.page === 1; },
  get atLast() { return this.loading || this.busy || !this.hasMore; },
  statusLabel(title) { return 'Status for ' + title; },
  formatAdded(iso) { return dateFormat.format(new Date(iso)); },
  async load(page) {
    const id = ++this.listRequest;
    this.loading = true;
    this.error = '';
    try {
      const query = new URLSearchParams({ ...this.appliedQuery, page });
      const result = await request('/vacancies?' + query);
      if (id !== this.listRequest) return;
      if (!result.entries.length && page > 1) return this.load(page - 1);
      this.entries = result.entries;
      this.page = result.page;
      this.hasMore = result.has_more;
      history.replaceState(null, '', vacancyListHref(vacancyListParams(this.appliedQuery, this.page)));
    } catch (error) {
      if (id === this.listRequest) this.error = error.message;
    } finally {
      if (id === this.listRequest) this.loading = false;
    }
  },
  applyFilters() {
    this.appliedQuery = { ...this.query };
    this.load(1);
  },
  get clearDisabled() {
    return this.busy || (!vacancyListParams(this.query, 1).size && !vacancyListParams(this.appliedQuery, 1).size);
  },
  clearFilters() {
    this.query = { ...vacancyFilters };
    this.applyFilters();
  },
  previous() { this.load(this.page - 1); },
  next() { this.load(this.page + 1); },
  vacancyHref(id) {
    const params = vacancyListParams(this.appliedQuery, this.page);
    params.set('id', id);
    return '/jobs/vacancy?' + params;
  },
  async setStatus(vacancy, event) {
    const select = event.target;
    this.busy = true;
    this.error = '';
    this.message = '';
    try {
      const saved = await request('/vacancies/' + vacancy.id, 'PATCH', { status: select.value });
      vacancy.status = saved.status;
      this.message = 'Vacancy status updated.';
      await this.load(this.page);
    } catch (error) {
      select.value = vacancy.status;
      this.error = error.message;
    } finally {
      this.busy = false;
    }
  },
  async confirmRemoval(vacancy) {
    const removed = await confirmAction({
      title: 'Remove vacancy?',
      description: vacancy.title,
      label: 'Remove vacancy',
      run: () => request('/vacancies/' + vacancy.id, 'DELETE'),
    });
    if (!removed) return;

    this.entries = this.entries.filter(({ id }) => id !== vacancy.id);
    this.message = 'Vacancy removed.';
    await this.load(this.page);
  },
}));


Alpine.data('jobVacancy', () => ({
  vacancy: null,
  loading: true,
  message: '',
  applicationDate: '',
  savingDate: false,
  applicationMessage: '',
  backHref: '/jobs',
  async init() {
    const { query, page } = readVacancyList();
    this.backHref = vacancyListHref(vacancyListParams(query, page));
    const id = new URLSearchParams(location.search).get('id');
    try {
      if (!id || !vacancyIdFormat.test(id)) {
        this.message = 'Vacancy not found.';
        return;
      }
      this.vacancy = await request('/vacancies/' + id);
      this.applicationDate = this.vacancy.applied_on ?? '';
      document.title = brand + ' · ' + this.vacancy.title;
    } catch (error) {
      this.message = error.status === 404 ? 'Vacancy not found.' : error.message;
    } finally {
      this.loading = false;
    }
  },
  get statusLabel() { return vacancyStatuses[this.vacancy?.status]; },
  get showApplicationDate() {
    return Boolean(this.vacancy?.applied_on || ['applied', 'rejected'].includes(this.vacancy?.status));
  },
  get cannotSaveDate() {
    return this.savingDate || this.applicationDate === (this.vacancy?.applied_on ?? '');
  },
  async saveApplicationDate() {
    if (this.cannotSaveDate) return;
    this.savingDate = true;
    this.applicationMessage = '';
    try {
      const saved = await request('/vacancies/' + this.vacancy.id, 'PATCH', { applied_on: this.applicationDate || null });
      this.vacancy = { ...this.vacancy, ...saved };
      this.applicationMessage = 'Application date saved.';
    } catch (error) {
      this.applicationMessage = error.message;
    } finally {
      this.savingDate = false;
    }
  },
  get addedDate() { return this.vacancy ? dateFormat.format(new Date(this.vacancy.added_at)) : ''; },
  get sourceLabel() {
    return this.vacancy?.source_url === this.vacancy?.platsbanken_url ? 'Open in Platsbanken' : 'Open vacancy';
  },
  get hasSeparatePlatsbankenLink() {
    return Boolean(this.vacancy?.platsbanken_url && this.vacancy.platsbanken_url !== this.vacancy.source_url);
  },
}));

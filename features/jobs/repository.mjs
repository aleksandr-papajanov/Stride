import { HttpError } from '../../platform/http.mjs';
import { invalid } from '../../platform/input.mjs';
import { listPage, listPageSize } from '../../platform/list-query.mjs';
import { jobsDay, normalizeSearch, vacancyEditFields, vacancySorts } from './contract.mjs';

const profileColumns = 'id, name, description, locations, instructions, cv_text, active, cv_pdf IS NOT NULL AS has_pdf';
const vacancyColumns = `v.id, v.profile_id, p.name AS profile_name, v.title, v.employer, v.location,
  v.source_url, v.platsbanken_url, v.posted_on, v.deadline, v.added_at, v.applied_on, v.status, v.removed_at`;
const vacancyJoin = 'FROM job_vacancies v JOIN job_profiles p ON p.owner = v.owner AND p.id = v.profile_id';
const progressUpdate = `status = coalesce(?, status),
  applied_on = CASE WHEN ? THEN ? WHEN ? = 'applied' THEN coalesce(applied_on, ?) ELSE applied_on END`;

function progressValues({ status, applied_on }, today) {
  return [status ?? null, Number(applied_on !== undefined), applied_on ?? null, status ?? null, today];
}

function profileRow(row) {
  return row && { ...row, active: Boolean(row.active), has_pdf: Boolean(row.has_pdf) };
}

export function jobRepository(db, owner) {
  const statement = (sql, ...args) => db.prepare(sql).bind(...args);
  return {
    async summary(today) {
      const month = today.slice(0, 7);
      const windowEnd = new Date(today + 'T00:00:00Z');
      windowEnd.setUTCDate(windowEnd.getUTCDate() + 6);
      const counts = await statement(`SELECT
          count(*) FILTER (WHERE added_on = ?) AS found_today,
          count(*) FILTER (WHERE status = 'new' AND removed_at IS NULL) AS needs_review,
          count(*) FILTER (WHERE status = 'new' AND removed_at IS NULL AND deadline BETWEEN ? AND ?) AS due_soon,
          count(*) FILTER (WHERE applied_on BETWEEN ? AND ?) AS applications_month,
          count(*) FILTER (WHERE removed_at IS NULL AND status IN ('applied', 'rejected') AND applied_on IS NULL) AS undated_applications
        FROM job_vacancies WHERE owner = ?`,
      today, today, windowEnd.toISOString().slice(0, 10), month + '-01', today, owner).first();
      return { ...counts, month };
    },
    async profiles() {
      const { results } = await statement(`SELECT id, name, active FROM job_profiles
        WHERE owner = ? AND deleted_at IS NULL ORDER BY active DESC, name COLLATE NOCASE, id`, owner).all();
      return results.map((row) => ({ ...row, active: Boolean(row.active) }));
    },
    async profilePage({ active, search, page }) {
      const { results } = await statement(`SELECT id, name, active FROM job_profiles
        WHERE owner = ? AND deleted_at IS NULL AND (? = '' OR active = ?)
          ${search ? "AND id IN (SELECT record_id FROM record_search WHERE body MATCH ? AND owner_id = ? AND kind = 'profile')" : ''}
        ORDER BY active DESC, name COLLATE NOCASE, id LIMIT ? OFFSET ?`,
      owner, active, Number(active === 'true'), ...search ? [search, owner] : [],
      listPageSize + 1, (page - 1) * listPageSize).all();
      return listPage(results.map((row) => ({ ...row, active: Boolean(row.active) })), page);
    },
    async profile(id) {
      return profileRow(await statement(`SELECT ${profileColumns} FROM job_profiles
        WHERE owner = ? AND id = ? AND deleted_at IS NULL`, owner, id).first());
    },
    async saveProfile(id, profile) {
      const { name, description, locations, instructions, cv_text, cv_pdf, active } = profile;
      const fields = [name, description, locations, instructions, cv_text, Number(active), cv_pdf ?? null];
      if (!id) {
        return profileRow(await statement(`INSERT INTO job_profiles
          (owner, id, name, description, locations, instructions, cv_text, active, cv_pdf)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING ${profileColumns}`, owner, crypto.randomUUID(), ...fields).first());
      }
      return profileRow(await statement(`UPDATE job_profiles SET name = ?, description = ?, locations = ?, instructions = ?,
        cv_text = ?, active = ?, cv_pdf = CASE WHEN ? THEN cv_pdf ELSE ? END
        WHERE owner = ? AND id = ? AND deleted_at IS NULL RETURNING ${profileColumns}`,
      ...fields.slice(0, -1), Number(cv_pdf === undefined), fields.at(-1), owner, id).first());
    },
    async patchProfile(id, changes) {
      const fields = Object.keys(changes);
      const values = fields.map((field) => field === 'active' ? Number(changes.active) : changes[field]);
      return profileRow(await statement(`UPDATE job_profiles SET ${fields.map((field) => field + ' = ?').join(', ')}
        WHERE owner = ? AND id = ? AND deleted_at IS NULL RETURNING ${profileColumns}`, ...values, owner, id).first());
    },
    removeProfile(id) {
      return statement(`UPDATE job_profiles SET deleted_at = coalesce(deleted_at, ?), active = 0,
        description = '', locations = '', instructions = '', cv_text = '', cv_pdf = NULL
        WHERE owner = ? AND id = ? RETURNING id`, new Date().toISOString(), owner, id).first();
    },
    async pdf(id) {
      const row = await statement('SELECT cv_pdf FROM job_profiles WHERE owner = ? AND id = ? AND deleted_at IS NULL', owner, id).first();
      return row?.cv_pdf;
    },
    async vacancies(query) {
      const { profile_id, status, q, from, to, sort, visibility, page } = query;
      const { results } = await statement(`SELECT ${vacancyColumns} ${vacancyJoin}
        WHERE v.owner = ? AND (? = 'all' OR (v.removed_at IS NULL) = ?)
          AND (? = '' OR v.profile_id = ?) AND (? = '' OR v.status = ?)
          AND instr(v.search_text, ?) > 0
          AND v.added_on >= ? AND (? = '' OR v.added_on <= ?)
        ORDER BY ${vacancySorts[sort]}, v.id DESC LIMIT ? OFFSET ?`,
      owner, visibility, Number(visibility === 'visible'), profile_id, profile_id, status, status, q, from, to, to,
      listPageSize + 1, (page - 1) * listPageSize).all();
      return listPage(results, page);
    },
    vacancy(id) {
      return statement(`SELECT ${vacancyColumns}, v.notes ${vacancyJoin}
        WHERE v.owner = ? AND v.id = ? AND v.removed_at IS NULL`, owner, id).first();
    },
    async addVacancies(entries) {
      const profileIds = [...new Set(entries.map(({ profile_id }) => profile_id))];
      const { results: profiles } = await statement(`SELECT id FROM job_profiles
        WHERE owner = ? AND active = 1 AND id IN (${profileIds.map(() => '?').join(', ')})`, owner, ...profileIds).all();
      if (profiles.length !== profileIds.length) throw invalid('Every vacancy must match an active job profile.');
      const now = new Date();
      const addedAt = now.toISOString();
      const addedOn = jobsDay(now);
      const results = await db.batch(entries.map((entry) => statement(`INSERT INTO job_vacancies
        (owner, id, profile_id, title, employer, location, search_text, source_url, platsbanken_url, posted_on, deadline, notes, added_at, added_on)
        SELECT ?, ?, id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM job_profiles
        WHERE owner = ? AND id = ? AND active = 1
        ON CONFLICT DO NOTHING RETURNING id, source_url`,
      owner, crypto.randomUUID(), entry.title, entry.employer, entry.location,
      normalizeSearch([entry.title, entry.employer, entry.location].join(' ')), entry.source_url, entry.platsbanken_url,
      entry.posted_on, entry.deadline, entry.notes, addedAt, addedOn, owner, entry.profile_id)));
      const saved = results.flatMap(({ results }) => results);
      return { added: saved.length, skipped: entries.length - saved.length, entries: saved };
    },
    patchVacancy(id, progress, today) {
      return statement(`UPDATE job_vacancies SET ${progressUpdate}
        WHERE owner = ? AND id = ? AND removed_at IS NULL RETURNING id, status, applied_on`,
      ...progressValues(progress, today), owner, id).first();
    },
    async editVacancy(id, vacancy, previous, progress, today) {
      if (vacancy.profile_id !== previous.profile_id) {
        const profile = await statement('SELECT id FROM job_profiles WHERE owner = ? AND id = ? AND active = 1',
          owner, vacancy.profile_id).first();
        if (!profile) throw invalid('Choose an active job profile.');
      }
      const saved = await statement(`UPDATE OR IGNORE job_vacancies SET
        ${vacancyEditFields.map((field) => field + ' = ?').join(', ')}, search_text = ?, ${progressUpdate}
        WHERE owner = ? AND id = ? AND removed_at IS NULL
          AND ${vacancyEditFields.map((field) => field + ' IS ?').join(' AND ')}
          AND (? OR EXISTS (SELECT 1 FROM job_profiles WHERE owner = ? AND id = ? AND active = 1))
        RETURNING id, ${vacancyEditFields.join(', ')}, status, applied_on, added_at`,
      ...vacancyEditFields.map((field) => vacancy[field]),
      normalizeSearch([vacancy.title, vacancy.employer, vacancy.location].join(' ')),
      ...progressValues(progress, today), owner, id, ...vacancyEditFields.map((field) => previous[field]),
      Number(vacancy.profile_id === previous.profile_id), owner, vacancy.profile_id).first();
      if (!saved) throw new HttpError(409, 'conflict', 'The vacancy or profile changed, or the link is already saved.');
      return saved;
    },
    async remove(id) {
      const row = await statement(`UPDATE job_vacancies SET removed_at = coalesce(removed_at, ?)
        WHERE owner = ? AND id = ? RETURNING id`, new Date().toISOString(), owner, id).first();
      if (!row) throw new HttpError(404, 'missing', 'Vacancy not found.');
    },
  };
}

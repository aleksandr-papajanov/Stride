import { HttpError } from '../../platform/http.mjs';
import { invalid } from '../../platform/input.mjs';
import { jobsDay, normalizeSearch, vacancyPageSize, vacancySorts } from './contract.mjs';

const profileColumns = 'id, name, description, locations, instructions, cv_text, active, cv_pdf IS NOT NULL AS has_pdf';
const vacancyColumns = `v.id, v.profile_id, p.name AS profile_name, v.title, v.employer, v.location,
  v.source_url, v.platsbanken_url, v.posted_on, v.deadline, v.added_at, v.applied_on, v.status, v.removed_at`;
const vacancyJoin = 'FROM job_vacancies v JOIN job_profiles p ON p.owner = v.owner AND p.id = v.profile_id';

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
      const { profile_id, status, q, from, sort, includeRemoved, page } = query;
      const { results } = await statement(`SELECT ${vacancyColumns} ${vacancyJoin}
        WHERE v.owner = ? AND (? OR v.removed_at IS NULL)
          AND (? = '' OR v.profile_id = ?) AND (? = '' OR v.status = ?)
          AND instr(v.search_text, ?) > 0
          AND v.added_on >= ?
        ORDER BY ${vacancySorts[sort]}, v.id DESC LIMIT ? OFFSET ?`,
      owner, Number(includeRemoved), profile_id, profile_id, status, status, q, from,
      vacancyPageSize + 1, (page - 1) * vacancyPageSize).all();
      return { entries: results.slice(0, vacancyPageSize), page, has_more: results.length > vacancyPageSize };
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
    patchVacancy(id, { status, applied_on }, today) {
      return statement(`UPDATE job_vacancies SET status = coalesce(?, status),
        applied_on = CASE WHEN ? THEN ? WHEN ? = 'applied' THEN coalesce(applied_on, ?) ELSE applied_on END
        WHERE owner = ? AND id = ? AND removed_at IS NULL RETURNING id, status, applied_on`,
      status ?? null, Number(applied_on !== undefined), applied_on ?? null, status ?? null, today, owner, id).first();
    },
    async remove(id) {
      const row = await statement(`UPDATE job_vacancies SET removed_at = coalesce(removed_at, ?)
        WHERE owner = ? AND id = ? RETURNING id`, new Date().toISOString(), owner, id).first();
      if (!row) throw new HttpError(404, 'missing', 'Vacancy not found.');
    },
  };
}

import { exerciseMetrics } from '../contract.mjs';

const compactNumber = new Intl.NumberFormat('en', { maximumFractionDigits: 3 });

function clock(seconds) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

export function metricValue(set, key) {
  if (!set) return '—';
  const value = set[key];
  if (value == null) return key === 'weight_kg' ? 'Body weight' : '—';
  if (key !== 'duration_seconds') return value;
  return clock(value);
}

export function paceLabel(set) {
  if (!set?.distance_km || !set.duration_seconds) return '';
  return clock(Math.round(set.duration_seconds / set.distance_km)) + ' min/km';
}

export function setSummary(set, format) {
  return exerciseMetrics(format).filter(({ key }) => set[key] != null || key === 'weight_kg')
    .map(({ key, header }) => header + ': ' + metricValue(set, key)).join(' · ');
}

function range(values, format = (value) => compactNumber.format(value)) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  return min === max ? format(min) : format(min) + '–' + format(max);
}

export function exerciseSummary(sets, format) {
  if (!sets.length) return '';
  const count = sets.length;
  const setCount = count + (count === 1 ? ' set' : ' sets');
  if (format === 'distance') {
    const distance = sets.reduce((total, set) => total + set.distance_km, 0);
    const time = sets.every(({ duration_seconds }) => duration_seconds != null)
      ? clock(sets.reduce((total, set) => total + set.duration_seconds, 0)) : '';
    return [count > 1 ? count + ' intervals' : '', compactNumber.format(distance) + ' km', time].filter(Boolean).join(' · ');
  }
  if (format === 'hold') {
    const times = sets.map(({ duration_seconds }) => duration_seconds);
    const duration = times.some((value) => value >= 60) ? range(times, clock) : range(times) + ' s';
    return setCount + ' · ' + duration;
  }
  const reps = range(sets.map((set) => set.reps));
  const result = setCount + ' · ' + reps + (reps === '1' ? ' rep' : ' reps');
  if (format === 'bodyweight') return result;
  if (format === 'assisted') return result + ' · ' + range(sets.map(({ assistance_kg }) => assistance_kg)) + ' kg assist';
  const weights = sets.map(({ weight_kg }) => weight_kg).filter((value) => value != null);
  const load = [weights.length < count ? 'bodyweight' : '', weights.length ? range(weights) + ' kg' : ''].filter(Boolean).join(' / ');
  return result + ' · ' + load;
}

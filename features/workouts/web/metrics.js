import { exerciseMetrics } from '../contract.mjs';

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

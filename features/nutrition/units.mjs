import { invalid, readName } from '../../platform/input.mjs';
import { readGrams } from './nutrients.mjs';

export const unitLabelLimit = 24;

export function readUnit(unit) {
  if (unit == null) return null;
  return { label: readName(unit.label, unitLabelLimit), grams: readGrams(unit.grams) };
}

export function readMeasure({ grams, units }) {
  if (units === undefined) return { grams: readGrams(grams) };
  if (grams !== undefined || !Number.isFinite(units) || units <= 0) {
    throw invalid('Provide either grams or a positive unit count.');
  }
  return { units };
}

export function resolveMeasure(input, unit) {
  const measure = readMeasure(input);
  if (measure.units === undefined) return measure;
  if (!unit) throw invalid('This catalog item has no configured unit.');
  return { grams: readGrams(measure.units * unit.grams), units: measure.units, unit };
}

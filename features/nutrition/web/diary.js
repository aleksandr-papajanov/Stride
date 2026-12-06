import Alpine from '@alpinejs/csp';
import { jsonClient } from '../../../platform/client.mjs';
import { mealKind, nutritionGoalsPath } from '../contract.mjs';
import { formatNumber, portionWeightLabel } from './nutrients.js';

const requestGoals = jsonClient({ path: nutritionGoalsPath });
const nutrients = [
  { key: 'calories', label: 'Calories', unit: 'kcal' },
  { key: 'protein_g', label: 'Protein', unit: 'g' },
  { key: 'fat_g', label: 'Fat', unit: 'g' },
  { key: 'carbs_g', label: 'Carbs', unit: 'g' },
];
const dateLabel = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'long' });

function dailyBar({ key, label, unit }, actual, goal) {
  const scale = Math.max(goal ? goal * 1.25 : 0, actual, 1);
  const height = (value) => 100 * value / scale + '%';
  const difference = goal ? Math.round((actual - goal) * 100) / 100 : null;
  let status = '';
  if (difference < 0) status = '−' + formatNumber(-difference) + ' ' + unit + ' below';
  if (difference > 0) status = '+' + formatNumber(difference) + ' ' + unit + ' over';
  if (difference === 0) status = 'On target';
  return {
    key, label, status, goal,
    actualLabel: formatNumber(actual) + ' ' + unit,
    goalLabel: goal ? 'Goal ' + formatNumber(goal) + ' ' + unit : 'No goal',
    fill: 'height: ' + height(goal ? Math.min(actual, goal) : 0),
    marker: 'bottom: ' + height(goal ?? 0),
    excess: 'bottom: ' + height(goal ?? 0) + '; height: ' + height(Math.max(0, goal ? (actual) - goal : 0)),
    over: difference > 0,
  };
}

Alpine.data('nutritionDiary', () => ({
  goals: {},
  goalStatus: '',
  goalsReady: false,

  async init() {
    try {
      this.goals = await requestGoals();
    } catch {
      this.goalStatus = 'Could not load nutrition goals.';
    } finally {
      this.goalsReady = true;
    }
  },

  get chartReady() {
    return this.loaded && this.goalsReady;
  },

  get dailyBars() {
    const nutrition = this.dailyTotals[mealKind]?.nutrition;
    return nutrients.map((nutrient) => dailyBar(nutrient, nutrition?.[nutrient.key] ?? 0, this.goals[nutrient.key]));
  },

  get entriesHeading() {
    return 'Entries for ' + dateLabel.format(new Date(this.day + 'T12:00:00'));
  },

  mealEnergy(entry) {
    return formatNumber(entry.details.nutrition.calories) + ' kcal';
  },

  mealWeight(entry) {
    return portionWeightLabel(entry.details);
  },
}));

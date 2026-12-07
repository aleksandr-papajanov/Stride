import Alpine from '@alpinejs/csp';
import { jsonClient } from '../../../platform/client.mjs';
import { mealKind, nutritionGoalsPath } from '../contract.mjs';
import { formatNumber, nutrientDisplay, nutrientLabels, portionWeightLabel } from './nutrients.js';

const requestGoals = jsonClient({ path: nutritionGoalsPath });
const dateLabel = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'long' });

function dailyBar({ key, label, unit }, actual, goal, goalsUnavailable) {
  const difference = goal ? Math.round((actual - goal) * 100) / 100 : null;
  const fill = goal ? Math.min(actual / goal * 100, 100) : 0;
  const excess = difference > 0 ? (actual - goal) / actual * 100 : 0;
  let status = '';
  if (difference < 0) status = '−' + formatNumber(-difference) + ' ' + unit + ' below';
  if (difference > 0) status = '+' + formatNumber(difference) + ' ' + unit + ' over';
  if (difference === 0) status = 'On target';
  return {
    key, label, status, hasGoal: Boolean(goal),
    actualLabel: formatNumber(actual) + ' ' + unit,
    goalLabel: goal ? 'Goal ' + formatNumber(goal) + ' ' + unit : goalsUnavailable ? 'Goal unavailable' : 'No goal',
    fill: 'height: ' + fill + '%',
    excess: 'height: ' + (excess ? 'max(2px, ' + excess + '%)' : '0'),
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
    return nutrientDisplay.map((nutrient) =>
      dailyBar(nutrient, nutrition?.[nutrient.key] ?? 0, this.goals[nutrient.key], Boolean(this.goalStatus)));
  },

  get showSetGoals() {
    return this.chartReady && !this.goalStatus && nutrientDisplay.some(({ key }) => !this.goals[key]);
  },

  get entriesHeading() {
    return 'Entries for ' + dateLabel.format(new Date(this.day + 'T12:00:00'));
  },

  nutrientLabels,

  mealWeight(entry) {
    return portionWeightLabel(entry.details);
  },
}));

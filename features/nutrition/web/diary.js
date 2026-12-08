import Alpine from '@alpinejs/csp';
import { jsonClient } from '../../../platform/client.mjs';
import { mealKind, nutritionGoalsPath } from '../contract.mjs';
import { formatNumber, formatWholeNumber, nutrientDisplay, nutrientLabels, portionWeightLabel } from './nutrients.js';

const requestGoals = jsonClient({ path: nutritionGoalsPath });
const dateLabel = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'long' });
const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 0 });
const compactPercent = new Intl.NumberFormat('en', { style: 'percent', notation: 'compact', maximumFractionDigits: 0 });

function dailyBar({ key, label, icon, unit, actual, goal, ratio }, scale) {
  const width = (fraction) => fraction / scale * 100 + '%';
  const goalGradientWidth = ratio > 0 ? 100 / ratio + '%' : '100%';
  return {
    key, label, icon, hasGoal: Boolean(goal),
    actualLabel: formatWholeNumber(actual),
    actualDetail: formatNumber(actual) + ' ' + unit,
    percentage: (ratio >= 10 ? compactPercent : percent).format(ratio),
    progressLabel: percent.format(ratio) + ' of daily goal',
    track: '--goal-cutoff: ' + width(1) + '; --progress: ' + width(ratio) + '; --goal-gradient-width: ' + goalGradientWidth,
    excess: 'width: ' + width(Math.max(0, ratio - 1)),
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
    const progress = nutrientDisplay.map((nutrient) => {
      const actual = nutrition?.[nutrient.key] ?? 0;
      const goal = this.goals[nutrient.key];
      return { ...nutrient, actual, goal, ratio: goal ? actual / goal : 0 };
    });
    const scale = Math.max(1, ...progress.map(({ ratio }) => ratio));
    return progress.map((nutrient) => dailyBar(nutrient, scale));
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

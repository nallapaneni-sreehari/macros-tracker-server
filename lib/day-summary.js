/** A day's totals, summed the same way as the app's calculateDailyMacros. */
function daySummary(log) {
  const t = { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, water: 0, meals: 0, items: 0 };
  if (!log || !Array.isArray(log.meals)) return t;
  for (const meal of log.meals) {
    const items = Array.isArray(meal?.items) ? meal.items : [];
    if (items.length) t.meals++;
    for (const item of items) {
      const m = item?.macros || {};
      t.calories += Number(m.calories) || 0;
      t.protein += Number(m.protein) || 0;
      t.carbs += Number(m.carbs) || 0;
      t.fat += Number(m.fat) || 0;
      t.fiber += Number(m.fiber) || 0;
      t.items++;
    }
  }
  t.water = Number(log.waterIntake) || 0;
  return t;
}

module.exports = { daySummary };

function getMonday(d) {
  const date = new Date(d);
  const day = date.getDay();
  const diff = date.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(date);
  monday.setDate(diff);
  return monday;
}

function getWeekDays(refDate) {
  const monday = getMonday(refDate);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    days.push({
      ymd,
      short: d.toLocaleDateString('en-US', { weekday: 'short' }),
      formatted: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    });
  }
  return days;
}

const testToday = new Date('2026-11-12T12:00:00Z');
console.log('Today:', testToday.toISOString());
const week = getWeekDays(testToday);
console.log('Week days:');
week.forEach(w => console.log(`  ${w.short}: ${w.formatted} (${w.ymd})`));

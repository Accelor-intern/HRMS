// First, create a utils/holidays.js file for shared holiday logic
// utils/holidays.js
export const yhList = [
  { date: '2025-10-02', name: 'Gandhi Jayanti' },
  { date: '2025-10-21', name: 'Diwali' },
  { date: '2025-10-22', name: 'Vishwakarma Day' },
  { date: '2025-11-05', name: 'Guru Nanak Jayanti' },
];

export const isHoliday = (date) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const dateStr = d.toISOString().slice(0, 10);
  const yh = yhList.find((h) => h.date === dateStr);
  if (yh) return { is: true, name: yh.name };
  if (day === 0) return { is: true, name: 'Sunday' };
  return { is: false, name: '' };
};
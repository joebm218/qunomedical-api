export const getISOWeek = (date) => {
  const firstJan = new Date(date.getFullYear(), 0, 1);
  return Math.ceil(((date - firstJan) / 86400000 + firstJan.getDay() + 1) / 7);
};

export const getMonth = (date) => {
  return date.getFullYear() * 100 + date.getMonth() + 1; // YYYYMM format
};
export const getYear = (date) => {
  return date.getFullYear();
};

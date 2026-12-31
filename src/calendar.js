export function dateKey(date) {
  return `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function monthDays(year, month) {
  // setFullYear avoids the Date constructor's 1900 offset for years 1–99.
  const day = (n) => {
    const date = new Date(0);
    date.setHours(12, 0, 0, 0);
    date.setFullYear(year, month, n);
    return date;
  };
  const first = day(1);
  const last = day(1);
  last.setMonth(last.getMonth() + 1, 0);
  const count =
    Math.ceil((first.getDay() + last.getDate()) / 7) *
    7;
  return Array.from({ length: count }, (_, i) =>
    dateKey(day(1 - first.getDay() + i)),
  );
}

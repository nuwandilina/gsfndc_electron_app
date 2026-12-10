function pad(value) {
  return String(value).padStart(2, '0');
}

function localDateValue(date) {
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

export function defaultProductivityDashboardRange(now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const previousDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return {
    from: localDateValue(previousDay) + 'T06:00',
    to: localDateValue(today) + 'T06:00'
  };
}

export function productivityDashboardRangeError(from, to) {
  const validDateTime = value => {
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value || '');
    if (!match) return false;
    const [, year, month, day, hour, minute] = match.map(Number);
    const date = new Date(Date.UTC(year, month - 1, day, hour, minute));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day && date.getUTCHours() === hour && date.getUTCMinutes() === minute;
  };
  if (!validDateTime(from) || !validDateTime(to)) {
    return 'Choose valid From and To dates and times.';
  }
  if (from > to) return 'From date and time must be on or before To date and time.';
  return '';
}

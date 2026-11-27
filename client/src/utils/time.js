/**
 * Time utility functions for Indian Standard Time (IST - UTC+05:30)
 */

export const formatIST = (utcString) => {
  if (!utcString) return '';
  const date = new Date(utcString);
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    }).format(date) + ' IST'
  );
};

export const formatTossTime = (utcString) => {
  if (!utcString) return '';
  const date = new Date(utcString);
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    }).format(date) + ' IST'
  );
};

export const formatToISTTime = formatTossTime;

export const formatToISTDate = (utcString) => {
  if (!utcString) return '';
  const date = new Date(utcString);
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }).format(date);
};

export const formatMatchDate = (utcString) => {
  if (!utcString) return '';
  const date = new Date(utcString);
  const todayStr = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'short'
  }).format(new Date());
  const matchStr = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'short'
  }).format(date);

  const formatted = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }).format(date);

  if (todayStr === matchStr) {
    return `Today (${formatted})`;
  }
  return formatted;
};

export const isPastToss = (utcString) => {
  if (!utcString) return false;
  return new Date().getTime() >= new Date(utcString).getTime();
};

export const isTossPassed = isPastToss;

export const getTimeRemaining = (utcString) => {
  if (!utcString) return { isPast: true, hours: 0, minutes: 0, seconds: 0, totalSeconds: 0 };
  const target = new Date(utcString).getTime();
  const now = new Date().getTime();
  const diff = target - now;

  if (diff <= 0) {
    return { isPast: true, hours: 0, minutes: 0, seconds: 0, totalSeconds: 0 };
  }

  const totalSeconds = Math.floor(diff / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return { isPast: false, hours, minutes, seconds, totalSeconds };
};

/**
 * Converts a local datetime-local input string (assumed to be in IST) to a UTC ISO string
 */
export const istDateTimeToUtc = (istString) => {
  if (!istString) return new Date().toISOString();
  // istString is "YYYY-MM-DDTHH:mm"
  // IST is UTC+05:30
  const istWithOffset = `${istString}:00+05:30`;
  return new Date(istWithOffset).toISOString();
};

/**
 * Converts a UTC ISO string to "YYYY-MM-DDTHH:mm" formatted for HTML input type="datetime-local" in IST
 */
export const utcToIstInputValue = (utcString) => {
  if (!utcString) return '';
  const date = new Date(utcString);
  // Get components in Asia/Kolkata
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  const parts = formatter.formatToParts(date);
  const map = {};
  parts.forEach(p => { map[p.type] = p.value; });
  return `${map.year}-${map.month}-${map.day}T${map.hour}:${map.minute}`;
};

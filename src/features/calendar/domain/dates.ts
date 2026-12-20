export function localDate(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function localDateTime(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${localDate(date)}T${hours}:${minutes}`;
}

export function toInstant(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || localDateTime(date) !== value) {
    throw new Error(
      'Enter a valid local time. This time may be skipped by a daylight-saving change.',
    );
  }
  return date.toISOString();
}

export function addDays(date: string, days: number): string {
  const result = new Date(`${date}T12:00:00Z`);
  if (
    !Number.isFinite(result.getTime()) ||
    result.toISOString().slice(0, 10) !== date ||
    !Number.isInteger(days)
  )
    throw new Error('Enter a valid calendar date.');
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

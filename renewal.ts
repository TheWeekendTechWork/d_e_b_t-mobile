export const firstDay = '2026-12-29';
const day = 86400000;
export function renewal(expires: number, now = Date.now()) {
  const deadline =
    expires || Date.parse(firstDay + 'T00:00:00+05:30') + 90 * day;
  const days = Math.ceil((deadline - now) / day);
  return {
    due: days <= 7,
    deadline,
    message:
      days <= 0
        ? 'Token expired'
        : days === 1
        ? 'Token expires within 24 hours'
        : 'Token expires in ' + days + ' days',
  };
}

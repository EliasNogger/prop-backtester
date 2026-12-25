// The first and last day the figures are made on, from years.json in the main folder. The Python and Node scripts read the same file.
import years from '../../../years.json'

export const FIRST = years.first, LAST = years.last
const say = (o: Intl.DateTimeFormatOptions) => new Date(`${LAST}T12:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', ...o })
/** "August 6, 2026", "Aug 2026" and "August 2026". */
export const LAST_TEXT = say({ month: 'long', day: 'numeric' }), LAST_SHORT = say({ month: 'short' }), LAST_MONTH = say({ month: 'long' })
/** Three stretches of about the same number of years, as in robust/checks_run.py. */
export const THIRDS_FROM = (() => { const a = Number(FIRST.slice(0, 4)), n = Number(LAST.slice(0, 4)) - a + 1; return [0, 1, 2].map((k) => `${a + Math.round((n * k) / 3)}-01-01`) })()

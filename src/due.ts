// Due dates are local calendar days, stored as YYYY-MM-DD.
// In text, "@sat", "@today", "@tomorrow", "@12-24" or "@2026-12-24" sets one.

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

function addDays(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
}

export function toIso(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function fromIso(s: string) {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function validDate(y: number, m: number, d: number) {
  const date = new Date(y, m - 1, d)
  return date.getMonth() === m - 1 && date.getDate() === d ? date : null
}

/** The day a word after "@" means, or null if it isn't one */
export function parseDue(word: string, now = new Date()): string | null {
  const today = startOfDay(now)
  const w = word.toLowerCase()
  if (w === 'today' || w === 'tod') return toIso(today)
  if (w === 'tomorrow' || w === 'tom' || w === 'tmr') return toIso(addDays(today, 1))
  const day = w.length >= 3 ? DAYS.findIndex((name) => name.startsWith(w)) : -1
  if (day >= 0) return toIso(addDays(today, (day - today.getDay() + 7) % 7))
  let m = w.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (m) {
    const date = validDate(+m[1], +m[2], +m[3])
    return date && toIso(date)
  }
  m = w.match(/^(\d{1,2})-(\d{1,2})$/)
  if (m) {
    let date = validDate(today.getFullYear(), +m[1], +m[2])
    if (date && date < today) date = validDate(today.getFullYear() + 1, +m[1], +m[2])
    return date && toIso(date)
  }
  return null
}

/** Takes the last "@day" out of the text */
export function splitDue(input: string, now = new Date()): { text: string; due: string | null } {
  const matches = [...input.matchAll(/(^|\s)@(\S+)/g)]
  for (const match of matches.reverse()) {
    const due = parseDue(match[2], now)
    if (!due) continue
    const start = match.index + match[1].length
    const text = (input.slice(0, start) + input.slice(start + match[2].length + 1))
      .replace(/\s+/g, ' ')
      .trim()
    return { text, due }
  }
  return { text: input.trim(), due: null }
}

/** "today", "tomorrow", "sat" within the week, else "dec 24" */
export function formatDue(due: string, now = new Date()): { label: string; late: boolean } {
  const today = startOfDay(now)
  const date = fromIso(due)
  const diff = Math.round((date.getTime() - today.getTime()) / 86_400_000)
  let label: string
  if (diff === 0) label = 'today'
  else if (diff === 1) label = 'tomorrow'
  else if (diff === -1) label = 'yesterday'
  else if (diff > 1 && diff < 7) label = DAYS[date.getDay()].slice(0, 3)
  else {
    label = `${MONTHS[date.getMonth()]} ${date.getDate()}`
    if (date.getFullYear() !== today.getFullYear()) label += ` ${date.getFullYear()}`
  }
  return { label, late: diff < 0 }
}

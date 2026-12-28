// Renewal Radar — pure functions for turning a list of subscriptions into a
// renewal timeline, a true annual cost, and a calendar file.
// No dependencies, no network, no model.

export const CYCLES = ['monthly', 'quarterly', 'yearly'];

export function toMinor(amount) {
  const n = Number(String(amount).replace(/[^0-9.\-]/g, ''));
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}

export function parseLine(line) {
  const raw = String(line || '').trim();
  if (!raw || raw.startsWith('#')) return null;
  const parts = raw.split('|').map((p) => p.trim());
  if (parts.length < 4) return { error: 'needs at least name, amount, cycle and next date', raw };
  const [name, amount, cycle, nextDate, notice] = parts;
  const cents = toMinor(amount);
  if (!name) return { error: 'missing name', raw };
  if (cents === null || cents <= 0) return { error: 'amount is not a positive number', raw };
  const c = String(cycle || '').toLowerCase();
  if (!CYCLES.includes(c)) return { error: `cycle must be one of ${CYCLES.join(', ')}`, raw };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(nextDate || ''))) return { error: 'next date must be YYYY-MM-DD', raw };
  const noticeDays = notice === undefined || notice === '' ? 0 : Number(notice);
  if (!Number.isInteger(noticeDays) || noticeDays < 0 || noticeDays > 365) {
    return { error: 'notice days must be a whole number between 0 and 365', raw };
  }
  return { entry: { name, cents, cycle: c, nextDate: String(nextDate), noticeDays }, raw };
}

export function parseList(text) {
  const entries = [];
  const errors = [];
  for (const line of String(text || '').split('\n')) {
    const parsed = parseLine(line);
    if (!parsed) continue;
    if (parsed.error) errors.push(parsed);
    else entries.push(parsed.entry);
  }
  return { entries, errors };
}

export function monthlyCents(entry) {
  if (entry.cycle === 'monthly') return entry.cents;
  if (entry.cycle === 'quarterly') return Math.round(entry.cents / 3);
  return Math.round(entry.cents / 12);
}

export function annualCents(entry) {
  return monthlyCents(entry) * 12;
}

export function daysBetween(fromISO, toISO) {
  const a = Date.UTC(...fromISO.split('-').map((n, i) => (i === 1 ? Number(n) - 1 : Number(n))));
  const b = Date.UTC(...toISO.split('-').map((n, i) => (i === 1 ? Number(n) - 1 : Number(n))));
  return Math.round((b - a) / 86400000);
}

export function addDays(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function cancellationDate(entry) {
  if (!entry.noticeDays) return null;
  return addDays(entry.nextDate, -entry.noticeDays);
}

// Status of one entry relative to a reference day.
export function assess(entry, today) {
  const renewIn = daysBetween(today, entry.nextDate);
  const cancelOn = cancellationDate(entry);
  const cancelIn = cancelOn ? daysBetween(today, cancelOn) : null;
  let level = 'ok';
  let reason = `Renews in ${renewIn} days`;
  if (renewIn < 0) {
    level = 'overdue';
    reason = `Renewal date passed ${Math.abs(renewIn)} days ago`;
  } else if (cancelIn !== null && cancelIn < 0 && renewIn >= 0) {
    level = 'locked';
    reason = `Cancellation window closed ${Math.abs(cancelIn)} days ago; renews in ${renewIn} days`;
  } else if (cancelIn !== null && cancelIn <= 7) {
    level = 'act';
    reason = cancelIn === 0 ? 'Last day to cancel today' : `Cancel within ${cancelIn} day${cancelIn === 1 ? '' : 's'}`;
  } else if (renewIn <= 30) {
    level = 'soon';
    reason = `Renews in ${renewIn} days`;
  }
  return { ...entry, renewIn, cancelOn, cancelIn, level, reason, monthly: monthlyCents(entry), annual: annualCents(entry) };
}

export function summarise(text, today) {
  const { entries, errors } = parseList(text);
  const assessed = entries.map((e) => assess(e, today));
  assessed.sort((a, b) => (a.nextDate < b.nextDate ? -1 : a.nextDate > b.nextDate ? 1 : 0));
  const monthly = assessed.reduce((s, e) => s + e.monthly, 0);
  const annual = monthly * 12;
  const dueSoon = assessed.filter((e) => e.renewIn >= 0 && e.renewIn <= 30);
  const needsAction = assessed.filter((e) => e.level === 'act' || e.level === 'locked' || e.level === 'overdue');
  return {
    today,
    items: assessed,
    errors,
    totals: {
      count: assessed.length,
      monthlyCents: monthly,
      annualCents: annual,
      dueSoonCents: dueSoon.reduce((s, e) => s + e.annual, 0),
      needsActionCount: needsAction.length,
    },
  };
}

export function money(cents) {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const rupees = Math.floor(abs / 100);
  const paise = String(abs % 100).padStart(2, '0');
  const grouped = String(rupees).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}₹${grouped}${paise === '00' ? '' : `.${paise}`}`;
}

function icsDate(iso) {
  return iso.replace(/-/g, '');
}

function escapeIcs(text) {
  return String(text).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

export function toIcs(items, { stamp = '20260101T000000Z' } = {}) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Renewal Radar//EN',
    'CALSCALE:GREGORIAN',
  ];
  items.forEach((item, i) => {
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:renewal-${i}-${icsDate(item.nextDate)}@renewal-radar`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`DTSTART;VALUE=DATE:${icsDate(item.nextDate)}`);
    lines.push(`DTEND;VALUE=DATE:${icsDate(addDays(item.nextDate, 1))}`);
    lines.push(`SUMMARY:${escapeIcs(`${item.name} renews — ${money(item.cents)} ${item.cycle}`)}`);
    lines.push(`DESCRIPTION:${escapeIcs(`Annual equivalent ${money(item.annual)}. ${item.reason}`)}`);
    lines.push('BEGIN:VALARM');
    lines.push('TRIGGER:-P3D');
    lines.push('ACTION:DISPLAY');
    lines.push(`DESCRIPTION:${escapeIcs(`${item.name} renews in 3 days`)}`);
    lines.push('END:VALARM');
    lines.push('END:VEVENT');

    if (item.cancelOn) {
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:cancel-${i}-${icsDate(item.cancelOn)}@renewal-radar`);
      lines.push(`DTSTAMP:${stamp}`);
      lines.push(`DTSTART;VALUE=DATE:${icsDate(item.cancelOn)}`);
      lines.push(`DTEND;VALUE=DATE:${icsDate(addDays(item.cancelOn, 1))}`);
      lines.push(`SUMMARY:${escapeIcs(`Last day to cancel ${item.name}`)}`);
      lines.push(`DESCRIPTION:${escapeIcs(`${item.noticeDays} days notice before ${item.nextDate}.`)}`);
      lines.push('BEGIN:VALARM');
      lines.push('TRIGGER:-P1D');
      lines.push('ACTION:DISPLAY');
      lines.push(`DESCRIPTION:${escapeIcs(`Last day to cancel ${item.name} is tomorrow`)}`);
      lines.push('END:VALARM');
      lines.push('END:VEVENT');
    }
  });
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

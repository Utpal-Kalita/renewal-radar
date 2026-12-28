import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseLine, parseList, monthlyCents, annualCents, daysBetween, addDays,
  cancellationDate, assess, summarise, money, toIcs,
} from './engine.js';

test('parses a well-formed line', () => {
  const { entry } = parseLine('Netflix | 649 | monthly | 2027-01-12 | 2');
  assert.equal(entry.name, 'Netflix');
  assert.equal(entry.cents, 64900);
  assert.equal(entry.cycle, 'monthly');
  assert.equal(entry.noticeDays, 2);
});

test('rejects bad amounts, cycles and dates with a reason', () => {
  assert.match(parseLine('X | abc | monthly | 2027-01-01').error, /amount/);
  assert.match(parseLine('X | 100 | weekly | 2027-01-01').error, /cycle/);
  assert.match(parseLine('X | 100 | monthly | 12-01-2027').error, /date/);
  assert.match(parseLine('X | 100 | monthly | 2027-01-01 | 400').error, /notice/);
});

test('blank lines and comments are skipped, not reported', () => {
  const { entries, errors } = parseList('\n# my subs\n\nNetflix | 649 | monthly | 2027-01-12\n');
  assert.equal(entries.length, 1);
  assert.equal(errors.length, 0);
});

test('normalises cycles to a monthly and annual figure', () => {
  assert.equal(monthlyCents({ cents: 120000, cycle: 'yearly' }), 10000);
  assert.equal(monthlyCents({ cents: 300000, cycle: 'quarterly' }), 100000);
  assert.equal(annualCents({ cents: 64900, cycle: 'monthly' }), 778800);
});

test('day maths crosses month and year boundaries', () => {
  assert.equal(daysBetween('2026-12-29', '2027-01-12'), 14);
  assert.equal(addDays('2026-12-29', 3), '2027-01-01');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
});

test('cancellation date is the renewal minus the notice period', () => {
  assert.equal(cancellationDate({ nextDate: '2027-01-12', noticeDays: 5 }), '2027-01-07');
  assert.equal(cancellationDate({ nextDate: '2027-01-12', noticeDays: 0 }), null);
});

test('assess marks a window that is about to close as act', () => {
  const a = assess({ name: 'X', cents: 100, cycle: 'monthly', nextDate: '2027-01-12', noticeDays: 8 }, '2027-01-01');
  assert.equal(a.level, 'act');
  assert.match(a.reason, /Cancel within 3 days|Last day/);
});

test('assess marks a closed window as locked', () => {
  const a = assess({ name: 'X', cents: 100, cycle: 'monthly', nextDate: '2027-01-12', noticeDays: 10 }, '2027-01-06');
  assert.equal(a.level, 'locked');
});

test('assess marks a passed renewal as overdue', () => {
  const a = assess({ name: 'X', cents: 100, cycle: 'monthly', nextDate: '2027-01-01', noticeDays: 0 }, '2027-01-06');
  assert.equal(a.level, 'overdue');
});

test('assess leaves a distant renewal ok', () => {
  const a = assess({ name: 'X', cents: 100, cycle: 'monthly', nextDate: '2027-06-01', noticeDays: 0 }, '2027-01-06');
  assert.equal(a.level, 'ok');
});

test('summary totals add up and sort by next date', () => {
  const text = [
    'A | 500 | monthly | 2027-02-01 | 0',
    'B | 1200 | yearly | 2027-01-15 | 3',
  ].join('\n');
  const s = summarise(text, '2027-01-06');
  assert.equal(s.items.length, 2);
  assert.equal(s.items[0].name, 'B');
  assert.equal(s.totals.monthlyCents, 50000 + 10000);
  assert.equal(s.totals.annualCents, 60000 * 12);
  assert.equal(s.totals.dueSoonCount, undefined);
});

test('money formats rupees without noise', () => {
  assert.equal(money(64900), '₹649');
  assert.equal(money(778800), '₹7,788');
  assert.equal(money(123456), '₹1,234.56');
});

test('ics contains one event per renewal plus one per cancellation deadline', () => {
  const s = summarise('A | 500 | monthly | 2027-02-01 | 3\nB | 1200 | yearly | 2027-01-15 | 0', '2027-01-06');
  const ics = toIcs(s.items);
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 3);
  assert.match(ics, /SUMMARY:A renews/);
  assert.match(ics, /Last day to cancel A/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270115/);
});

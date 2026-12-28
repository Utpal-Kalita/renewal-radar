# Renewal Radar

Paste your subscriptions. Get the true annual cost, every renewal date, and the last day you can cancel each one, with a calendar file you can keep.

Live: (set after deploy)

## The problem

A subscription renews whether or not you remember it, and the cancellation window usually closes days before the charge. The information exists, scattered across emails and app stores, in three different billing cycles, which is exactly why the total is always a surprise. The useful question is not "what do I pay per month" but "what renews next, and when is the last day I can stop it".

## What it does

- Takes a plain list, one line per subscription: `name | amount | cycle | next renewal | notice days`.
- Normalises monthly, quarterly and yearly plans onto one footing, so the monthly and annual totals mean something.
- Sorts the list by what happens next and marks each item: `act` when the cancellation deadline is within seven days, `locked` when that window has already closed for the coming renewal, `soon` within thirty days, `overdue` when the date has passed.
- Exports an `.ics` with one all-day event per renewal and one per cancellation deadline, each with an alert.
- Keeps the list in the browser's local storage. No account, no network call, no model.

## How it is built

- `engine.js`: parsing, cycle normalisation, date arithmetic, status assessment, ICS generation. Pure functions, no dependencies.
- `index.html`: a single page that imports the engine as an ES module and renders the radar. No framework, no build step.
- `engine.test.js`: thirteen tests over parsing, money formatting, date maths across month and year boundaries, every status, totals, and the ICS event count.

```bash
node --test
```

## What it does not do

It does not know your actual subscriptions: you paste them. It does not predict price rises, and it does not cancel anything for you. A renewal date is only as good as the date you typed.

## License

MIT
# renewal-radar

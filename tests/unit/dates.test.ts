import { describe, expect, it } from 'vitest'
import { compareIsoDates, formatIsoDate, isValidIsoDate, todayInStockholm } from '../../src/lib/dates'
import { matchesReminderFilter, reminderState } from '../../src/lib/reminders'

describe('todayInStockholm', () => {
  it('uses the Stockholm calendar day, not UTC', () => {
    // 23:30 UTC on 9 Dec is already 10 Dec in Stockholm (UTC+1 in winter).
    expect(todayInStockholm(new Date('2026-12-09T23:30:00Z'))).toBe('2026-12-10')
    // 22:59 UTC on 9 Dec is still 9 Dec 23:59 in Stockholm.
    expect(todayInStockholm(new Date('2026-12-09T22:59:00Z'))).toBe('2026-12-09')
    // Summer time (UTC+2)
    expect(todayInStockholm(new Date('2026-06-30T22:30:00Z'))).toBe('2026-07-01')
  })
})

describe('date helpers', () => {
  it('validates ISO dates including month lengths', () => {
    expect(isValidIsoDate('2026-12-10')).toBe(true)
    expect(isValidIsoDate('2028-02-29')).toBe(true)
    expect(isValidIsoDate('2026-02-29')).toBe(false)
    expect(isValidIsoDate('2026-13-01')).toBe(false)
    expect(isValidIsoDate('10/12/2026')).toBe(false)
  })
  it('formats without time zone shifting', () => {
    expect(formatIsoDate('2026-12-01', '2026-12-04', 'sv')).toBe('1 dec')
    expect(formatIsoDate('2027-01-31', '2026-12-04', 'sv')).toBe('31 jan 2027')
    expect(formatIsoDate('2026-05-01', '2026-12-04', 'en')).toBe('1 May')
  })
  it('compares lexically', () => {
    expect(compareIsoDates('2026-12-09', '2026-12-10')).toBe(-1)
    expect(compareIsoDates('2026-12-10', '2026-12-10')).toBe(0)
  })
})

describe('reminders (17)', () => {
  const today = '2026-12-10'
  const base = { stage: 'intervju' as const, next_action: 'Boka intervju', next_action_done: false }

  it('classifies today, overdue, upcoming and undated', () => {
    expect(reminderState({ ...base, next_action_due: '2026-12-10' }, today)).toBe('today')
    expect(reminderState({ ...base, next_action_due: '2026-12-09' }, today)).toBe('overdue')
    expect(reminderState({ ...base, next_action_due: '2026-12-11' }, today)).toBe('upcoming')
    expect(reminderState({ ...base, next_action_due: null }, today)).toBe('undated')
  })
  it('ignores done actions and actions without text', () => {
    expect(reminderState({ ...base, next_action_due: '2026-12-01', next_action_done: true }, today)).toBe('done')
    expect(reminderState({ ...base, next_action: null, next_action_due: null }, today)).toBe('none')
  })
  it('does not treat finished applications (Anställd/Avslagen) as active reminders', () => {
    for (const stage of ['anstalld', 'avslagen'] as const) {
      const app = { ...base, stage, next_action_due: '2026-12-01' }
      expect(reminderState(app, today)).toBe('inactive')
      expect(matchesReminderFilter(app, 'forsenade', today)).toBe(false)
      expect(matchesReminderFilter({ ...app, next_action_due: today }, 'idag', today)).toBe(false)
    }
  })
  it('filters by today and overdue', () => {
    const t = { ...base, next_action_due: today }
    const o = { ...base, next_action_due: '2026-12-01' }
    expect(matchesReminderFilter(t, 'idag', today)).toBe(true)
    expect(matchesReminderFilter(t, 'forsenade', today)).toBe(false)
    expect(matchesReminderFilter(o, 'forsenade', today)).toBe(true)
    expect(matchesReminderFilter(o, null, today)).toBe(true)
  })
})

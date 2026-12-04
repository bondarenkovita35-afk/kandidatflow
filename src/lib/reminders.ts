import { compareIsoDates, todayInStockholm } from './dates'
import { CLOSED_STAGES, type Application } from './types'

export type ReminderState = 'none' | 'done' | 'inactive' | 'overdue' | 'today' | 'upcoming' | 'undated'

type ReminderFields = Pick<Application, 'stage' | 'next_action' | 'next_action_due' | 'next_action_done'>

/**
 * Classifies an application's "next step".
 * - inactive: an open action on a finished application (Anställd/Avslagen) is not an active reminder.
 */
export function reminderState(app: ReminderFields, today: string = todayInStockholm()): ReminderState {
  if (!app.next_action) return 'none'
  if (app.next_action_done) return 'done'
  if (CLOSED_STAGES.includes(app.stage)) return 'inactive'
  if (!app.next_action_due) return 'undated'
  const cmp = compareIsoDates(app.next_action_due, today)
  if (cmp < 0) return 'overdue'
  if (cmp === 0) return 'today'
  return 'upcoming'
}

export type ReminderFilter = 'idag' | 'forsenade'

export function matchesReminderFilter(app: ReminderFields, filter: ReminderFilter | null, today?: string): boolean {
  if (!filter) return true
  const state = reminderState(app, today)
  return filter === 'idag' ? state === 'today' : state === 'overdue'
}

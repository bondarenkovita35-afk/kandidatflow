import { describe, expect, it } from 'vitest'
import { candidateSchema, generatePassword, jobSchema, newUserSchema, nextStepSchema } from '../../src/lib/validation'

const validCandidate = { full_name: 'Anna Test', email: '', linkedin_url: '', experience_summary: '', cv_text: '' }

describe('validation (16)', () => {
  it('rejects whitespace-only required text and trims values', () => {
    expect(jobSchema.safeParse({ title: '   ', description: '', requirements: '' }).success).toBe(false)
    const ok = jobSchema.safeParse({ title: '  Utvecklare  ', description: '', requirements: '' })
    expect(ok.success && ok.data.title).toBe('Utvecklare')
  })
  it('enforces length limits', () => {
    expect(jobSchema.safeParse({ title: 'x'.repeat(151), description: '', requirements: '' }).success).toBe(false)
    expect(candidateSchema.safeParse({ ...validCandidate, cv_text: 'x'.repeat(20001) }).success).toBe(false)
  })
  it('validates optional e-mail', () => {
    expect(candidateSchema.safeParse(validCandidate).success).toBe(true)
    expect(candidateSchema.safeParse({ ...validCandidate, email: 'anna@example.com' }).success).toBe(true)
    expect(candidateSchema.safeParse({ ...validCandidate, email: 'anna@' }).success).toBe(false)
  })
  it('only accepts https LinkedIn links', () => {
    const ok = ['https://www.linkedin.com/in/anna', 'https://se.linkedin.com/in/anna-b']
    const bad = ['http://www.linkedin.com/in/anna', 'javascript:alert(1)', 'https://linkedin.com.evil.io/in/x', 'https://evil.io/linkedin.com/']
    for (const url of ok) expect(candidateSchema.safeParse({ ...validCandidate, linkedin_url: url }).success, url).toBe(true)
    for (const url of bad) expect(candidateSchema.safeParse({ ...validCandidate, linkedin_url: url }).success, url).toBe(false)
  })
  it('requires an action when a due date is given', () => {
    expect(nextStepSchema.safeParse({ next_action: '', next_action_due: '2026-12-10', next_action_done: false }).success).toBe(false)
    expect(nextStepSchema.safeParse({ next_action: 'Ring', next_action_due: '2026-02-30', next_action_done: false }).success).toBe(false)
    expect(nextStepSchema.safeParse({ next_action: 'Ring', next_action_due: '', next_action_done: false }).success).toBe(true)
  })
  it('requires an organization for customer accounts', () => {
    const base = { full_name: 'Kim Kund', email: 'kim@example.com', password: 'x'.repeat(12), role: 'customer' as const, organization_id: '' }
    expect(newUserSchema.safeParse(base).success).toBe(false)
    expect(newUserSchema.safeParse({ ...base, organization_id: 'abc' }).success).toBe(true)
    expect(newUserSchema.safeParse({ ...base, role: 'admin' }).success).toBe(true)
    expect(newUserSchema.safeParse({ ...base, organization_id: 'abc', password: 'short' }).success).toBe(false)
  })
  it('generates strong random passwords', () => {
    const a = generatePassword()
    expect(a).toHaveLength(16)
    expect(a).not.toBe(generatePassword())
  })
})

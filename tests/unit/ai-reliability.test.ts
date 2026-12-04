import { describe, expect, it } from 'vitest'
import { ProviderError, requestJson, TimeoutError } from '../../supabase/functions/ai-cv-analysis/request'
import { requirementStatus } from '../../src/lib/analysis'

// A fake AI provider: the provider is an external paid service, so its network behaviour is
// simulated here. (Security tests never use mocks; this only tests our timeout handling.)
function fakeFetch(opts: { headersAfterMs: number; bodyAfterMs: number; status?: number }): typeof fetch {
  return ((_url: string, init?: RequestInit) =>
    new Promise<Response>((resolve, reject) => {
      const signal = init?.signal
      const abort = () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
      signal?.addEventListener('abort', abort)
      setTimeout(() => {
        const status = opts.status ?? 200
        resolve({
          ok: status >= 200 && status < 300,
          status,
          // The body arrives later and ignores the abort signal, like a stalled stream.
          json: () => new Promise((r) => setTimeout(() => r({ ok: true }), opts.bodyAfterMs)),
        } as unknown as Response)
      }, opts.headersAfterMs)
    })) as typeof fetch
}

describe('AI provider request timeout', () => {
  it('returns the parsed body when everything arrives in time', async () => {
    await expect(requestJson('x', {}, 200, fakeFetch({ headersAfterMs: 5, bodyAfterMs: 5 }))).resolves.toEqual({ ok: true })
  })

  it('times out when the headers are slow', async () => {
    await expect(requestJson('x', {}, 50, fakeFetch({ headersAfterMs: 500, bodyAfterMs: 0 }))).rejects.toBeInstanceOf(TimeoutError)
  })

  it('times out when the headers are fast but reading the body stalls', async () => {
    await expect(requestJson('x', {}, 50, fakeFetch({ headersAfterMs: 1, bodyAfterMs: 500 }))).rejects.toBeInstanceOf(TimeoutError)
  })

  it('reports provider HTTP errors', async () => {
    await expect(requestJson('x', {}, 200, fakeFetch({ headersAfterMs: 1, bodyAfterMs: 1, status: 503 }))).rejects.toBeInstanceOf(ProviderError)
  })
})

describe('requirement status in the AI result', () => {
  it('is supported only when at least one quote was verified in the CV', () => {
    expect(requirementStatus([{ quote: 'a', verified: true }, { quote: 'b', verified: false }])).toBe('supported')
    expect(requirementStatus([{ quote: 'a', verified: false }, { quote: 'b', verified: false }])).toBe('needs_review')
    expect(requirementStatus([])).toBe('needs_review')
  })
})

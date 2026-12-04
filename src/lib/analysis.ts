export interface EvidenceQuote {
  quote: string
  verified: boolean
}

/**
 * A requirement only counts as supported by the CV when at least one of its quotes was found
 * verbatim in the CV text. Otherwise the model's claim is unconfirmed and a human must check it.
 */
export type RequirementStatus = 'supported' | 'needs_review'

export function requirementStatus(evidence: readonly EvidenceQuote[]): RequirementStatus {
  return evidence.some((e) => e.verified) ? 'supported' : 'needs_review'
}

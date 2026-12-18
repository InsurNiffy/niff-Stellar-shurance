export type ClaimStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "paid"
  | "expired";

export type ClaimSeverity = "low" | "medium" | "high" | "critical";

export type PolicyType =
  | "health"
  | "life"
  | "property"
  | "travel"
  | "auto"
  | "other";

export interface ClaimVoteTally {
  approve: number;
  reject: number;
  /** Total number of eligible voters for the claim's quorum. */
  total: number;
}

/**
 * Internal note left on a claim by a staff member (e.g. an adjuster).
 * Notes are staff-only and must never be exposed to claimants.
 */
export interface ClaimNote {
  id: string;
  claimId: string;
  /** ID of the staff member who authored the note. */
  authorId: string;
  /** Display name of the staff member who authored the note. */
  authorName: string;
  body: string;
  createdAt: string;
}

export interface Claim {
  id: string;
  policyId: string;
  policyType: PolicyType;
  /** Claim amount in stroops (string to avoid precision loss). */
  amount: string;
  status: ClaimStatus;
  severity: ClaimSeverity;
  votes: ClaimVoteTally;
  /** ISO-8601 timestamp of the voting deadline. */
  deadline: string;
  createdAt: string;
  /** Internal staff-only notes thread, ordered oldest to newest. */
  notes?: ClaimNote[];
}

export interface ClaimsFilters {
  status?: ClaimStatus;
  severity?: ClaimSeverity;
  /** Free-text search by claim ID or policy ID. */
  search?: string;
}

export interface ClaimsPage {
  claims: Claim[];
  /** Opaque cursor for the next page; null when there are no more results. */
  nextCursor: string | null;
}

export interface ClaimsQueryParams extends ClaimsFilters {
  cursor?: string;
  limit?: number;
}

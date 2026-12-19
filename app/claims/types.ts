export type ClaimStatus = "submitted" | "under_review" | "approved" | "rejected";

export const CLAIM_STATUSES: readonly ClaimStatus[] = [
  "submitted",
  "under_review",
  "approved",
  "rejected",
] as const;

export const CLAIM_STATUS_LABELS: Record<ClaimStatus, string> = {
  submitted: "Submitted",
  under_review: "Under review",
  approved: "Approved",
  rejected: "Rejected",
};

export interface ClaimStatusUpdate {
  claimId: string;
  status: ClaimStatus;
  updatedAt: string;
  note?: string;
}

export interface ClaimStatusTrackerState {
  claimId: string;
  status: ClaimStatus;
  updatedAt: string;
  history: ClaimStatusUpdate[];
  connected: boolean;
}

export function isClaimStatus(value: unknown): value is ClaimStatus {
  return (
    typeof value === "string" &&
    (CLAIM_STATUSES as readonly string[]).includes(value)
  );
}

export function getClaimStatusLabel(status: ClaimStatus): string {
  return CLAIM_STATUS_LABELS[status] ?? status;
}

export type ClaimScreeningSeverity = "info" | "warning" | "block";

export type ClaimScreeningOutcome = "pass" | "manual_review" | "reject";

export interface ClaimScreeningRule {
  id: string;
  description: string;
  severity: ClaimScreeningSeverity;
  /** Optional predicate evaluated against the submitted claim payload. */
  matches?: (claim: Record<string, unknown>) => boolean;
  /** Optional field-based condition, e.g. { field: "amount", op: "gt", value: 10000 }. */
  condition?: {
    field: string;
    op: "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "includes" | "exists";
    value?: unknown;
  };
}

export interface ClaimScreeningConfig {
  rules: ClaimScreeningRule[];
  /** Outcome applied when a rule with the given severity matches. */
  severityOutcomes?: Partial<Record<ClaimScreeningSeverity, ClaimScreeningOutcome>>;
}

export interface ClaimScreeningResult {
  outcome: ClaimScreeningOutcome;
  matchedRuleIds: string[];
  reasons: string[];
  evaluatedAt: string;
}

export const DEFAULT_CLAIM_SCREENING_CONFIG: ClaimScreeningConfig = {
  rules: [],
  severityOutcomes: {
    info: "pass",
    warning: "manual_review",
    block: "reject",
  },
};

export function isClaimScreeningOutcome(
  value: unknown,
): value is ClaimScreeningOutcome {
  return value === "pass" || value === "manual_review" || value === "reject";
}

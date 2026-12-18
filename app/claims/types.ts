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
 * Records the moment a claim entered a given status so time-in-state can be
 * tracked across transitions.
 */
export interface ClaimStateTransition {
  status: ClaimStatus;
  /** ISO-8601 timestamp when the claim entered this status. */
  enteredAt: string;
}

/**
 * SLA tracking metadata for a claim. `thresholdMs` is the maximum allowed time
 * in the current state before an SLA breach is raised.
 */
export interface ClaimSla {
  /** ISO-8601 timestamp when the claim entered its current status. */
  stateEnteredAt: string;
  /** SLA threshold for the current state, in milliseconds. */
  thresholdMs: number;
  /** Whether the current state's SLA threshold has been breached. */
  breached: boolean;
  /** ISO-8601 timestamp when the breach was detected, if breached. */
  breachedAt?: string;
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
  /** Ordered history of status transitions used to compute time-in-state. */
  stateHistory?: ClaimStateTransition[];
  /** SLA tracking metadata for the claim's current state. */
  sla?: ClaimSla;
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

/**
 * Date range used to filter claims for bulk CSV export. Both bounds are
 * inclusive ISO-8601 timestamps; omit a bound to leave that side open.
 */
export interface ClaimExportDateRange {
  /** ISO-8601 timestamp lower bound (inclusive). */
  from?: string;
  /** ISO-8601 timestamp upper bound (inclusive). */
  to?: string;
}

export interface ClaimExportParams extends ClaimExportDateRange {
  /** Optional status filter applied in addition to the date range. */
  status?: ClaimStatus;
}

export type NotificationKind =
  | "claim"
  | "policy"
  | "vote"
  | "system";

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  /** Optional supporting detail shown under the title. */
  message?: string;
  /** ISO-8601 timestamp of when the alert was created. */
  createdAt: string;
  /** Whether the user has marked this notification as read. */
  read: boolean;
  /** Optional in-app route to navigate to when the notification is opened. */
  href?: string;
}

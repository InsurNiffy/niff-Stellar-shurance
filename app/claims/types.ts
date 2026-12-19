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

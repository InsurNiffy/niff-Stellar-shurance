import { useEffect, useRef, useState } from "react";

export type ClaimStatus = "submitted" | "under_review" | "approved" | "rejected";

export const CLAIM_STATUS_LABELS: Record<ClaimStatus, string> = {
  submitted: "Submitted",
  under_review: "Under Review",
  approved: "Approved",
  rejected: "Rejected",
};

export const CLAIM_STATUS_ORDER: ClaimStatus[] = [
  "submitted",
  "under_review",
  "approved",
  "rejected",
];

export interface ClaimStatusUpdate {
  claimId: string;
  status: ClaimStatus;
  updatedAt: string;
}

export interface UseClaimStatusOptions {
  claimId: string;
  initialStatus?: ClaimStatus;
  /** Polling interval in ms. Set to 0 to disable polling. */
  pollIntervalMs?: number;
  /** Optional custom fetcher; defaults to GET /api/claims/:id/status. */
  fetcher?: (claimId: string, signal?: AbortSignal) => Promise<ClaimStatusUpdate>;
}

async function defaultFetcher(
  claimId: string,
  signal?: AbortSignal
): Promise<ClaimStatusUpdate> {
  const res = await fetch(`/api/claims/${encodeURIComponent(claimId)}/status`, {
    signal,
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch claim status (${res.status})`);
  }
  return (await res.json()) as ClaimStatusUpdate;
}

/**
 * Tracks a claim's status in real time.
 *
 * Uses Server-Sent Events when available and falls back to polling so the
 * policyholder sees live updates (submitted, under review, approved, rejected)
 * without manually refreshing the page.
 */
export function useClaimStatus({
  claimId,
  initialStatus = "submitted",
  pollIntervalMs = 15000,
  fetcher = defaultFetcher,
}: UseClaimStatusOptions) {
  const [status, setStatus] = useState<ClaimStatus>(initialStatus);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [isLive, setIsLive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const statusRef = useRef<ClaimStatus>(initialStatus);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    if (!claimId) return;

    let cancelled = false;
    let eventSource: EventSource | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let abortController: AbortController | null = null;

    const applyUpdate = (update: ClaimStatusUpdate) => {
      if (cancelled) return;
      if (update.status && update.status !== statusRef.current) {
        statusRef.current = update.status;
        setStatus(update.status);
      }
      if (update.updatedAt) setUpdatedAt(update.updatedAt);
      setError(null);
    };

    const startPolling = () => {
      if (pollTimer || pollIntervalMs <= 0) return;
      const poll = async () => {
        abortController?.abort();
        abortController = new AbortController();
        try {
          const update = await fetcher(claimId, abortController.signal);
          applyUpdate(update);
        } catch (err) {
          if (!cancelled && (err as Error)?.name !== "AbortError") {
            setError((err as Error)?.message ?? "Unable to refresh claim status");
          }
        }
      };
      void poll();
      pollTimer = setInterval(poll, pollIntervalMs);
    };

    const startEventSource = () => {
      if (typeof window === "undefined" || typeof EventSource === "undefined") {
        startPolling();
        return;
      }
      try {
        eventSource = new EventSource(
          `/api/claims/${encodeURIComponent(claimId)}/status/stream`
        );
        eventSource.onopen = () => {
          if (!cancelled) setIsLive(true);
        };
        eventSource.onmessage = (event) => {
          try {
            const update = JSON.parse(event.data) as ClaimStatusUpdate;
            applyUpdate(update);
          } catch {
            // Ignore malformed payloads; next event will retry.
          }
        };
        eventSource.onerror = () => {
          if (cancelled) return;
          setIsLive(false);
          eventSource?.close();
          eventSource = null;
          startPolling();
        };
      } catch {
        startPolling();
      }
    };

    startEventSource();

    return () => {
      cancelled = true;
      eventSource?.close();
      if (pollTimer) clearInterval(pollTimer);
      abortController?.abort();
    };
  }, [claimId, pollIntervalMs, fetcher]);

  return {
    status,
    label: CLAIM_STATUS_LABELS[status],
    updatedAt,
    isLive,
    error,
    statuses: CLAIM_STATUS_ORDER,
  };
}

export type ClaimScreeningOutcome = "pass" | "manual_review" | "reject";

export interface ClaimScreeningRule {
  id: string;
  description?: string;
  /** Predicate evaluated against the submitted claim payload. */
  when: (claim: Record<string, unknown>) => boolean;
  /** Outcome applied when the rule matches. */
  outcome: ClaimScreeningOutcome;
  /** Optional human-readable reason surfaced to reviewers. */
  reason?: string;
}

export interface ClaimScreeningResult {
  outcome: ClaimScreeningOutcome;
  /** Status the claim should be routed to after screening. */
  routedStatus: ClaimStatus;
  matchedRuleIds: string[];
  reasons: string[];
}

export interface ClaimScreeningConfig {
  rules: ClaimScreeningRule[];
  /** Outcome used when no rule matches. Defaults to "manual_review". */
  defaultOutcome?: ClaimScreeningOutcome;
}

const OUTCOME_TO_STATUS: Record<ClaimScreeningOutcome, ClaimStatus> = {
  pass: "submitted",
  manual_review: "under_review",
  reject: "rejected",
};

/**
 * Runs a submitted claim through a configurable rule engine before routing it
 * to human review. Rules are evaluated in order; the first matching rule wins
 * so the rule set stays declarative and easy to configure per deployment.
 */
export function screenClaim(
  claim: Record<string, unknown>,
  config: ClaimScreeningConfig
): ClaimScreeningResult {
  const matchedRuleIds: string[] = [];
  const reasons: string[] = [];
  let outcome: ClaimScreeningOutcome = config.defaultOutcome ?? "manual_review";

  for (const rule of config.rules) {
    let matched = false;
    try {
      matched = rule.when(claim);
    } catch {
      matched = false;
    }
    if (!matched) continue;
    matchedRuleIds.push(rule.id);
    if (rule.reason) reasons.push(rule.reason);
    outcome = rule.outcome;
    break;
  }

  return {
    outcome,
    routedStatus: OUTCOME_TO_STATUS[outcome],
    matchedRuleIds,
    reasons,
  };
}

export default useClaimStatus;

"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";

type ClaimStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "appealed"
  | "appeal_approved"
  | "appeal_rejected";

type Claim = {
  id: string;
  policyNumber: string;
  claimantName: string;
  amount: number;
  status: ClaimStatus;
  description: string;
  createdAt: string;
  appealReason?: string;
  appealReviewedBy?: string;
  appealReviewNote?: string;
};

const STATUS_LABELS: Record<ClaimStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  appealed: "Appealed — awaiting senior adjuster",
  appeal_approved: "Appeal approved",
  appeal_rejected: "Appeal rejected",
};

const STATUS_STYLES: Record<ClaimStatus, string> = {
  pending: "bg-yellow-100 text-yellow-800",
  approved: "bg-green-100 text-green-800",
  rejected: "bg-red-100 text-red-800",
  appealed: "bg-blue-100 text-blue-800",
  appeal_approved: "bg-green-100 text-green-800",
  appeal_rejected: "bg-red-100 text-red-800",
};

interface ClaimNote {
  id: string;
  author: string;
  body: string;
  createdAt: string;
}

function isWithinAppealWindow(rejectedAt?: string | number): boolean {
  if (!rejectedAt) return false;
  const ts = typeof rejectedAt === "number" ? rejectedAt : Date.parse(rejectedAt);
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts <= APPEAL_WINDOW_MS;
}

export default function ClaimDetailPage({
  params,
}: {
  params: { claimId: string };
}) {
  const { claimId } = params;
  const { claims, isLoading, error, refresh } = useClaims();
  const [now, setNow] = useState(() => Date.now());
  const [notes, setNotes] = useState<ClaimNote[]>([]);
  const [noteDraft, setNoteDraft] = useState("");

export default function ClaimDetailPage() {
  const params = useParams<{ claimId: string }>();
  const claimId = params?.claimId;

  const [claim, setClaim] = useState<Claim | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [appealReason, setAppealReason] = useState("");
  const [submittingAppeal, setSubmittingAppeal] = useState(false);
  const [appealError, setAppealError] = useState<string | null>(null);

  const [reviewNote, setReviewNote] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Internal notes are staff-only; claimants must never see them.
  const isStaff = Boolean(claim?.isStaff);

  // Poll for live tally updates while the claim is still being voted on.
  useEffect(() => {
    if (!claimId) return;
    let cancelled = false;

    async function load() {
      try {
        setLoading(true);
        const res = await fetch(`/api/claims/${claimId}`);
        if (!res.ok) throw new Error("Failed to load claim");
        const data: Claim = await res.json();
        if (!cancelled) setClaim(data);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load claim");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [claimId]);

  async function handleSubmitAppeal(e: React.FormEvent) {
    e.preventDefault();
    if (!claimId) return;
    if (!appealReason.trim()) {
      setAppealError("Please provide a reason for the appeal.");
      return;
    }

    try {
      setSubmittingAppeal(true);
      setAppealError(null);
      const res = await fetch(`/api/claims/${claimId}/appeal`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: appealReason.trim() }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.message ?? "Failed to submit appeal");
      }
      const updated: Claim = await res.json();
      setClaim(updated);
      setAppealReason("");
    } catch (err) {
      setAppealError(err instanceof Error ? err.message : "Failed to submit appeal");
    } finally {
      setSubmittingAppeal(false);
    }
  }

  async function handleSeniorReview(decision: "approve" | "reject") {
    if (!claimId) return;
    try {
      setReviewing(true);
      setReviewError(null);
      const res = await fetch(`/api/claims/${claimId}/appeal/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, note: reviewNote.trim() }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.message ?? "Failed to submit review");
      }
      const updated: Claim = await res.json();
      setClaim(updated);
      setReviewNote("");
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : "Failed to submit review");
    } finally {
      setReviewing(false);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl p-6">
        <p className="text-gray-500">Loading claim…</p>
      </main>
    );
  }

  if (error || !claim) {
    return (
      <main className="mx-auto max-w-3xl p-6">
        <p className="text-red-600">{error ?? "Claim not found"}</p>
        <Link href="/claims" className="mt-4 inline-block text-blue-600 hover:underline">
          Back to claims
        </Link>
      </main>
    );
  }

  const canAppeal = claim.status === "rejected";
  const awaitingSeniorReview = claim.status === "appealed";

  const handleAddNote = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = noteDraft.trim();
    if (!body || !isStaff) return;
    setNotes((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${prev.length}`,
        author: "You",
        body,
        createdAt: new Date().toISOString(),
      },
    ]);
    setNoteDraft("");
  };

  return (
    <main className="mx-auto max-w-3xl p-6">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Claim {claim.id}</h1>
        <span
          className={`rounded-full px-3 py-1 text-sm font-medium ${STATUS_STYLES[claim.status]}`}
        >
          {STATUS_LABELS[claim.status]}
        </span>
      </div>

      <section className="mb-6 rounded-lg border p-4">
        <dl className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-gray-500">Policy number</dt>
            <dd className="font-medium">{claim.policyNumber}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Claimant</dt>
            <dd className="font-medium">{claim.claimantName}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Amount</dt>
            <dd className="font-medium">${claim.amount.toLocaleString()}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Submitted</dt>
            <dd className="font-medium">
              {new Date(claim.createdAt).toLocaleDateString()}
            </dd>
          </div>
        </dl>
        <p className="mt-4 text-sm text-gray-700">{claim.description}</p>
      </section>

      {canAppeal && (
        <section className="mb-6 rounded-lg border p-4">
          <h2 className="mb-2 text-lg font-semibold">Appeal this decision</h2>
          <p className="mb-4 text-sm text-gray-600">
            This claim was rejected. You may submit an appeal for a second-level
            review by a senior adjuster.
          </p>
          <form onSubmit={handleSubmitAppeal} className="space-y-3">
            <label className="block text-sm font-medium" htmlFor="appeal-reason">
              Reason for appeal
            </label>
            <textarea
              id="appeal-reason"
              value={appealReason}
              onChange={(e) => setAppealReason(e.target.value)}
              rows={4}
              className="w-full rounded border p-2 text-sm"
              placeholder="Explain why the rejection should be reconsidered…"
            />
            {appealError && <p className="text-sm text-red-600">{appealError}</p>}
            <button
              type="submit"
              disabled={submittingAppeal}
              className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {submittingAppeal ? "Submitting…" : "Submit appeal"}
            </button>
          </form>
        </section>
      )}

      <section aria-labelledby="timeline-heading" className="space-y-3">
        <h2 id="timeline-heading" className="text-lg font-medium">
          Status timeline
        </h2>
        <ol className="flex flex-wrap gap-4">
          {STATUS_STEPS.map((step, index) => {
            const reached = currentStep >= index;
            return (
              <li
                key={step}
                className={
                  "rounded-md border px-3 py-2 text-sm " +
                  (reached
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border text-muted-foreground")
                }
                aria-current={index === currentStep ? "step" : undefined}
              >
                {step}
              </li>
            );
          })}
        </ol>
      </section>

      {isStaff && (
        <section aria-labelledby="notes-heading" className="space-y-3">
          <h2 id="notes-heading" className="text-lg font-medium">
            Internal notes
          </h2>
          <p className="text-sm text-muted-foreground">
            Visible to staff members only.
          </p>

          {notes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No internal notes yet.
            </p>
          ) : (
            <ol className="space-y-3">
              {notes.map((note) => (
                <li
                  key={note.id}
                  className="rounded-md border border-border p-3 text-sm"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {note.author}
                    </span>
                    <time dateTime={note.createdAt}>
                      {new Date(note.createdAt).toLocaleString()}
                    </time>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap">{note.body}</p>
                </li>
              ))}
            </ol>
          )}

          <form onSubmit={handleAddNote} className="space-y-2">
            <label htmlFor="claim-note" className="sr-only">
              Add internal note
            </label>
            <textarea
              id="claim-note"
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              rows={3}
              placeholder="Add an internal note…"
              className="w-full rounded-md border border-border bg-background p-2 text-sm"
            />
            <button
              type="submit"
              disabled={!noteDraft.trim()}
              className="rounded-md border border-primary bg-primary/10 px-3 py-1.5 text-sm font-medium text-foreground disabled:opacity-50"
            >
              Post note
            </button>
          </form>
        </section>
      )}

      {claim.appealReason && (
        <section className="mb-6 rounded-lg border p-4">
          <h2 className="mb-2 text-lg font-semibold">Appeal</h2>
          <p className="text-sm text-gray-700">{claim.appealReason}</p>
          {claim.appealReviewedBy && (
            <p className="mt-2 text-xs text-gray-500">
              Reviewed by senior adjuster {claim.appealReviewedBy}
              {claim.appealReviewNote ? ` — ${claim.appealReviewNote}` : ""}
            </p>
          )}
        </section>
      )}

      {awaitingSeniorReview && (
        <section className="mb-6 rounded-lg border p-4">
          <h2 className="mb-2 text-lg font-semibold">Senior adjuster review</h2>
          <p className="mb-4 text-sm text-gray-600">
            This appeal requires a second-level review by a senior adjuster.
          </p>
          <label className="block text-sm font-medium" htmlFor="review-note">
            Review note
          </label>
          <textarea
            id="review-note"
            value={reviewNote}
            onChange={(e) => setReviewNote(e.target.value)}
            rows={3}
            className="mt-1 w-full rounded border p-2 text-sm"
            placeholder="Optional note for the appeal decision…"
          />
          {reviewError && <p className="mt-2 text-sm text-red-600">{reviewError}</p>}
          <div className="mt-3 flex gap-3">
            <button
              type="button"
              disabled={reviewing}
              onClick={() => handleSeniorReview("approve")}
              className="rounded bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
            >
              Approve appeal
            </button>
            <button
              type="button"
              disabled={reviewing}
              onClick={() => handleSeniorReview("reject")}
              className="rounded bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              Reject appeal
            </button>
          </div>
        </section>
      )}

      <Link href="/claims" className="text-blue-600 hover:underline">
        Back to claims
      </Link>
    </main>
  );
}

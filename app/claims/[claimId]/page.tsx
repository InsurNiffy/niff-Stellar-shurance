'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

type ClaimStatus = 'pending' | 'approved' | 'denied';

interface ClaimComment {
  id: string;
  author: string;
  body: string;
  createdAt: string;
}

interface Claim {
  id: string;
  claimantName: string;
  policyNumber: string;
  claimType: string;
  amount: number;
  incidentDate: string;
  description: string;
  status: ClaimStatus;
  comments: ClaimComment[];
}

const STATUS_STYLES: Record<ClaimStatus, string> = {
  pending: 'bg-yellow-100 text-yellow-800',
  approved: 'bg-green-100 text-green-800',
  denied: 'bg-red-100 text-red-800',
};

export default function ClaimAdjudicationPage() {
  const params = useParams<{ claimId: string }>();
  const claimId = params?.claimId;

  const [claim, setClaim] = useState<Claim | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!claimId) return;
    let cancelled = false;
    setLoading(true);
    fetch(`/api/claims/${claimId}`)
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load claim');
        return res.json();
      })
      .then((data: Claim) => {
        if (!cancelled) setClaim(data);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [claimId]);

  const updateStatus = useCallback(
    async (status: ClaimStatus) => {
      if (!claimId) return;
      setSubmitting(true);
      setError(null);
      try {
        const res = await fetch(`/api/claims/${claimId}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status }),
        });
        if (!res.ok) throw new Error('Failed to update claim status');
        const updated: Claim = await res.json();
        setClaim(updated);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setSubmitting(false);
      }
    },
    [claimId],
  );

  const submitComment = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!claimId || !comment.trim()) return;
      setSubmitting(true);
      setError(null);
      try {
        const res = await fetch(`/api/claims/${claimId}/comments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ body: comment.trim() }),
        });
        if (!res.ok) throw new Error('Failed to add comment');
        const created: ClaimComment = await res.json();
        setClaim((prev) =>
          prev ? { ...prev, comments: [...prev.comments, created] } : prev,
        );
        setComment('');
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setSubmitting(false);
      }
    },
    [claimId, comment],
  );

  if (loading) {
    return <div className="p-6 text-gray-500">Loading claim…</div>;
  }

  if (error && !claim) {
    return <div className="p-6 text-red-600">{error}</div>;
  }

  if (!claim) {
    return <div className="p-6 text-gray-500">Claim not found.</div>;
  }

  return (
    <div className="mx-auto max-w-4xl p-6">
      <header className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Claim {claim.id}</h1>
          <p className="text-sm text-gray-500">
            {claim.claimantName} · Policy {claim.policyNumber}
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-sm font-medium ${STATUS_STYLES[claim.status]}`}
        >
          {claim.status}
        </span>
      </header>

      {error && (
        <div className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <section className="mb-6 rounded border border-gray-200 p-4">
        <h2 className="mb-3 text-lg font-medium">Claim details</h2>
        <dl className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-gray-500">Claim type</dt>
            <dd>{claim.claimType}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Amount</dt>
            <dd>${claim.amount.toLocaleString()}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Incident date</dt>
            <dd>{claim.incidentDate}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-gray-500">Description</dt>
            <dd>{claim.description}</dd>
          </div>
        </dl>
      </section>

      <section className="mb-6 rounded border border-gray-200 p-4">
        <h2 className="mb-3 text-lg font-medium">Adjudication</h2>
        <div className="flex gap-3">
          <button
            type="button"
            disabled={submitting || claim.status === 'approved'}
            onClick={() => updateStatus('approved')}
            className="rounded bg-green-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Approve
          </button>
          <button
            type="button"
            disabled={submitting || claim.status === 'denied'}
            onClick={() => updateStatus('denied')}
            className="rounded bg-red-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Deny
          </button>
        </div>
      </section>

      <section className="rounded border border-gray-200 p-4">
        <h2 className="mb-3 text-lg font-medium">Comments</h2>
        <ul className="mb-4 space-y-3">
          {claim.comments.length === 0 && (
            <li className="text-sm text-gray-500">No comments yet.</li>
          )}
          {claim.comments.map((c) => (
            <li key={c.id} className="rounded bg-gray-50 p-3 text-sm">
              <div className="mb-1 flex justify-between text-xs text-gray-500">
                <span>{c.author}</span>
                <span>{new Date(c.createdAt).toLocaleString()}</span>
              </div>
              <p>{c.body}</p>
            </li>
          ))}
        </ul>
        <form onSubmit={submitComment} className="flex gap-2">
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Add a comment…"
            rows={2}
            className="flex-1 rounded border border-gray-300 p-2 text-sm"
          />
          <button
            type="submit"
            disabled={submitting || !comment.trim()}
            className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Comment
          </button>
        </form>
      </section>
    </div>
  );
}

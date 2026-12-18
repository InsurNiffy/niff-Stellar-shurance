'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import AdminRoleGuard from '@/components/admin/AdminRoleGuard';
import { api } from '@/lib/api';

type ClaimStatus = 'disputed' | 'resolved' | 'frozen';

interface ClaimComment {
  id: string;
  author: string;
  body: string;
  createdAt: string;
}

interface DisputedClaim {
  id: string;
  claimant: string;
  amount: string;
  reason: string;
  status: ClaimStatus;
  createdAt: string;
  comments?: ClaimComment[];
}

type ClaimAction = 'resolve' | 'freeze' | 'approve' | 'deny';

const STATUS_STYLES: Record<ClaimStatus, string> = {
  disputed: 'bg-amber-100 text-amber-800',
  resolved: 'bg-emerald-100 text-emerald-800',
  frozen: 'bg-slate-200 text-slate-700',
};

export default function AdminClaimsPage() {
  const [claims, setClaims] = useState<DisputedClaim[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | ClaimStatus>('disputed');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentPending, setCommentPending] = useState(false);

  const loadClaims = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<DisputedClaim[]>('/admin/claims');
      setClaims(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load disputed claims');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadClaims();
  }, [loadClaims]);

  const handleAction = useCallback(
    async (claim: DisputedClaim, action: ClaimAction) => {
      setPendingId(claim.id);
      setError(null);
      try {
        const updated = await api.post<DisputedClaim>(
          `/admin/claims/${claim.id}/${action}`,
          {},
        );
        setClaims((prev) =>
          prev.map((item) => (item.id === claim.id ? updated : item)),
        );
      } catch (err) {
        setError(
          err instanceof Error ? err.message : `Failed to ${action} claim`,
        );
      } finally {
        setPendingId(null);
      }
    },
    [],
  );

  const handleComment = useCallback(
    async (claim: DisputedClaim) => {
      const body = commentDraft.trim();
      if (!body) return;
      setCommentPending(true);
      setError(null);
      try {
        const created = await api.post<ClaimComment>(
          `/admin/claims/${claim.id}/comments`,
          { body },
        );
        setClaims((prev) =>
          prev.map((item) =>
            item.id === claim.id
              ? { ...item, comments: [...(item.comments ?? []), created] }
              : item,
          ),
        );
        setCommentDraft('');
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to add comment',
        );
      } finally {
        setCommentPending(false);
      }
    },
    [commentDraft],
  );

  const visibleClaims = useMemo(
    () =>
      filter === 'all'
        ? claims
        : claims.filter((claim) => claim.status === filter),
    [claims, filter],
  );

  const selectedClaim = useMemo(
    () => claims.find((claim) => claim.id === selectedId) ?? null,
    [claims, selectedId],
  );

  return (
    <AdminRoleGuard>
      <div className="space-y-6 p-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">Claims Adjudicator</h1>
            <p className="text-sm text-slate-500">
              Review claims with full context, comment, and approve or deny them.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="claim-filter" className="text-sm text-slate-600">
              Status
            </label>
            <select
              id="claim-filter"
              value={filter}
              onChange={(event) =>
                setFilter(event.target.value as 'all' | ClaimStatus)
              }
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            >
              <option value="all">All</option>
              <option value="disputed">Disputed</option>
              <option value="resolved">Resolved</option>
              <option value="frozen">Frozen</option>
            </select>
            <button
              type="button"
              onClick={() => void loadClaims()}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50"
            >
              Refresh
            </button>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {loading ? (
          <p className="text-sm text-slate-500">Loading disputed claims…</p>
        ) : visibleClaims.length === 0 ? (
          <p className="text-sm text-slate-500">No claims match this filter.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Claimant</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleClaims.map((claim) => {
                  const busy = pendingId === claim.id;
                  const isSelected = selectedId === claim.id;
                  return (
                    <tr
                      key={claim.id}
                      className={isSelected ? 'bg-slate-50' : undefined}
                    >
                      <td className="px-4 py-3 font-mono text-xs">
                        {claim.claimant}
                      </td>
                      <td className="px-4 py-3">{claim.amount}</td>
                      <td className="px-4 py-3">{claim.reason}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[claim.status]}`}
                        >
                          {claim.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {new Date(claim.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedId(isSelected ? null : claim.id)
                            }
                            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
                          >
                            {isSelected ? 'Close' : 'Review'}
                          </button>
                          <button
                            type="button"
                            disabled={busy || claim.status === 'resolved'}
                            onClick={() => void handleAction(claim, 'approve')}
                            className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busy || claim.status === 'resolved'}
                            onClick={() => void handleAction(claim, 'deny')}
                            className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Deny
                          </button>
                          <button
                            type="button"
                            disabled={busy || claim.status === 'frozen'}
                            onClick={() => void handleAction(claim, 'freeze')}
                            className="rounded-md bg-slate-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Freeze
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {selectedClaim && (
          <section
            aria-label="Claim review"
            className="space-y-4 rounded-lg border border-slate-200 p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold">
                  Claim {selectedClaim.id}
                </h2>
                <p className="text-sm text-slate-500">
                  {selectedClaim.claimant} · {selectedClaim.amount} ·{' '}
                  {new Date(selectedClaim.createdAt).toLocaleString()}
                </p>
              </div>
              <span
                className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[selectedClaim.status]}`}
              >
                {selectedClaim.status}
              </span>
            </div>

            <div className="text-sm text-slate-700">
              <p className="font-medium text-slate-500">Reason</p>
              <p>{selectedClaim.reason}</p>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-medium text-slate-600">Comments</h3>
              {(selectedClaim.comments ?? []).length === 0 ? (
                <p className="text-sm text-slate-500">No comments yet.</p>
              ) : (
                <ul className="space-y-2">
                  {(selectedClaim.comments ?? []).map((comment) => (
                    <li
                      key={comment.id}
                      className="rounded-md bg-slate-50 px-3 py-2 text-sm"
                    >
                      <p className="text-xs text-slate-500">
                        {comment.author} ·{' '}
                        {new Date(comment.createdAt).toLocaleString()}
                      </p>
                      <p className="text-slate-700">{comment.body}</p>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex gap-2">
                <textarea
                  value={commentDraft}
                  onChange={(event) => setCommentDraft(event.target.value)}
                  rows={2}
                  placeholder="Add a comment…"
                  className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  disabled={commentPending || !commentDraft.trim()}
                  onClick={() => void handleComment(selectedClaim)}
                  className="self-end rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Comment
                </button>
              </div>
            </div>
          </section>
        )}
      </div>
    </AdminRoleGuard>
  );
}

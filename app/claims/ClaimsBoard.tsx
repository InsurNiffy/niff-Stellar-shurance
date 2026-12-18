'use client';

import { useMemo, useState } from 'react';

export interface ClaimNote {
  id: string;
  claimId: string;
  author: string;
  body: string;
  createdAt: string;
}

export interface Claim {
  id: string;
  policyId: string;
  policyType: string;
  amount: number;
  status: ClaimStatus;
  severity: ClaimSeverity;
  votesFor: number;
  votesAgainst: number;
  quorum: number;
  deadline: string;
  statusChangedAt?: string;
  notes?: ClaimNote[];
}

interface ClaimsBoardProps {
  claims: Claim[];
  isStaff: boolean;
  onAddNote?: (claimId: string, body: string) => void;
}

export default function ClaimsBoard({ claims, isStaff, onAddNote }: ClaimsBoardProps) {
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const selectedClaim = useMemo(
    () => claims.find((claim) => claim.id === selectedClaimId) ?? null,
    [claims, selectedClaimId],
  );

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = draft.trim();
    if (!selectedClaim || !body || !isStaff) return;
    onAddNote?.(selectedClaim.id, body);
    setDraft('');
  };

  return (
    <div className="claims-board">
      <ul className="claims-list">
        {claims.map((claim) => (
          <li key={claim.id} className="claim-row">
            <button
              type="button"
              className="claim-row__button"
              onClick={() => setSelectedClaimId(claim.id)}
            >
              <span className="claim-row__title">{claim.title}</span>
              <span className="claim-row__status">{claim.status}</span>
              <span className="claim-row__claimant">{claim.claimant}</span>
            </button>
          </li>
        ))}
      </ul>

      {selectedClaim && (
        <section className="claim-detail" aria-label={`Claim ${selectedClaim.title}`}>
          <header className="claim-detail__header">
            <h2>{selectedClaim.title}</h2>
            <span className="claim-detail__status">{selectedClaim.status}</span>
          </header>

          {isStaff && (
            <div className="claim-notes">
              <h3>Internal notes</h3>
              <p className="claim-notes__hint">Visible to staff only.</p>

              <ol className="claim-notes__thread">
                {(selectedClaim.notes ?? []).map((note) => (
                  <li key={note.id} className="claim-notes__item">
                    <div className="claim-notes__meta">
                      <span className="claim-notes__author">{note.author}</span>
                      <time className="claim-notes__time" dateTime={note.createdAt}>
                        {new Date(note.createdAt).toLocaleString()}
                      </time>
                    </div>
                    <p className="claim-notes__body">{note.body}</p>
                  </li>
                ))}
                {(selectedClaim.notes ?? []).length === 0 && (
                  <li className="claim-notes__empty">No internal notes yet.</li>
                )}
              </ol>

              <form className="claim-notes__form" onSubmit={handleSubmit}>
                <label className="claim-notes__label" htmlFor="claim-note-input">
                  Add internal note
                </label>
                <textarea
                  id="claim-note-input"
                  className="claim-notes__input"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  rows={3}
                  placeholder="Write a note for staff…"
                />
                <button type="submit" className="claim-notes__submit" disabled={!draft.trim()}>
                  Post note
                </button>
              </form>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

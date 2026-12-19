'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

type ClaimStatus = 'submitted' | 'under_review' | 'approved' | 'rejected';

interface Claim {
  id: string;
  status: ClaimStatus;
  updatedAt?: string;
}

const STATUS_STEPS: { key: ClaimStatus; label: string }[] = [
  { key: 'submitted', label: 'Submitted' },
  { key: 'under_review', label: 'Under Review' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
];

const STATUS_ORDER: Record<ClaimStatus, number> = {
  submitted: 0,
  under_review: 1,
  approved: 2,
  rejected: 2,
};

export default function ClaimDetailPage() {
  const params = useParams<{ claimId: string }>();
  const claimId = params?.claimId;
  const [claim, setClaim] = useState<Claim | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!claimId) return;

    let active = true;
    const source = new EventSource(`/api/claims/${claimId}/status`);

    source.onmessage = (event) => {
      if (!active) return;
      try {
        const data = JSON.parse(event.data) as Claim;
        setClaim(data);
        setError(null);
      } catch {
        setError('Unable to read claim status update.');
      }
    };

    source.onerror = () => {
      if (!active) return;
      setError('Live updates disconnected. Reconnecting…');
    };

    return () => {
      active = false;
      source.close();
    };
  }, [claimId]);

  const currentStatus = claim?.status;
  const currentIndex = currentStatus ? STATUS_ORDER[currentStatus] : -1;

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-semibold">Claim Status</h1>
      {claimId && <p className="mt-1 text-sm text-gray-500">Claim #{claimId}</p>}

      {error && (
        <p className="mt-4 rounded border border-yellow-300 bg-yellow-50 px-3 py-2 text-sm text-yellow-800">
          {error}
        </p>
      )}

      <ol className="mt-6 space-y-3">
        {STATUS_STEPS.map((step) => {
          const stepIndex = STATUS_ORDER[step.key];
          const isReached = currentIndex >= stepIndex;
          const isCurrent = currentStatus === step.key;
          const isRejected = step.key === 'rejected' && isCurrent;

          return (
            <li
              key={step.key}
              className={`flex items-center gap-3 rounded border px-4 py-3 ${
                isCurrent
                  ? isRejected
                    ? 'border-red-400 bg-red-50'
                    : 'border-blue-400 bg-blue-50'
                  : isReached
                    ? 'border-green-300 bg-green-50'
                    : 'border-gray-200 bg-white'
              }`}
            >
              <span
                className={`h-3 w-3 rounded-full ${
                  isCurrent
                    ? isRejected
                      ? 'bg-red-500'
                      : 'bg-blue-500'
                    : isReached
                      ? 'bg-green-500'
                      : 'bg-gray-300'
                }`}
              />
              <span className="font-medium">{step.label}</span>
              {isCurrent && (
                <span className="ml-auto text-xs uppercase tracking-wide text-gray-500">
                  Current
                </span>
              )}
            </li>
          );
        })}
      </ol>

      {!claim && !error && (
        <p className="mt-6 text-sm text-gray-500">Connecting to live claim updates…</p>
      )}
    </main>
  );
}

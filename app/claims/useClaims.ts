'use client';

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

export type ClaimStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'paid'
  | 'expired';

export type ClaimSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface Claim {
  id: string;
  policyId: string;
  policyType: string;
  amount: string;
  status: ClaimStatus;
  severity: ClaimSeverity;
  votesFor: number;
  votesAgainst: number;
  quorum: number;
  deadline: string;
  statusChangedAt?: string;
}

export interface ClaimNote {
  id: string;
  claimId: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface ClaimsFilters {
  status?: ClaimStatus;
  severity?: ClaimSeverity;
  search?: string;
}

export interface ClaimsPage {
  claims: Claim[];
  nextCursor: string | null;
}

export interface ClaimSlaInfo {
  claimId: string;
  status: ClaimStatus;
  timeInStateMs: number;
  thresholdMs: number;
  breached: boolean;
}

export interface ClaimExportRange {
  from?: string;
  to?: string;
}

const PAGE_SIZE = 20;

const SLA_THRESHOLDS_MS: Record<ClaimStatus, number> = {
  pending: 48 * 60 * 60 * 1000,
  approved: 24 * 60 * 60 * 1000,
  rejected: 24 * 60 * 60 * 1000,
  paid: 24 * 60 * 60 * 1000,
  expired: 24 * 60 * 60 * 1000,
};

async function fetchClaims(
  filters: ClaimsFilters,
  cursor: string | null,
): Promise<ClaimsPage> {
  const params = new URLSearchParams();
  params.set('limit', String(PAGE_SIZE));
  if (cursor) params.set('cursor', cursor);
  if (filters.status) params.set('status', filters.status);
  if (filters.severity) params.set('severity', filters.severity);
  if (filters.search) params.set('search', filters.search.trim());

  const res = await fetch(`/api/claims?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Failed to load claims (${res.status})`);
  }
  return (await res.json()) as ClaimsPage;
}

export function getClaimSlaInfo(claim: Claim, now: number = Date.now()): ClaimSlaInfo {
  const thresholdMs = SLA_THRESHOLDS_MS[claim.status];
  const since = claim.statusChangedAt ? Date.parse(claim.statusChangedAt) : NaN;
  const timeInStateMs = Number.isNaN(since) ? 0 : Math.max(0, now - since);
  return {
    claimId: claim.id,
    status: claim.status,
    timeInStateMs,
    thresholdMs,
    breached: timeInStateMs > thresholdMs,
  };
}

const CSV_COLUMNS: (keyof Claim)[] = [
  'id',
  'policyId',
  'policyType',
  'amount',
  'status',
  'severity',
  'votesFor',
  'votesAgainst',
  'quorum',
  'deadline',
  'statusChangedAt',
];

function escapeCsvValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function claimsToCsv(claims: Claim[]): string {
  const header = CSV_COLUMNS.join(',');
  const rows = claims.map((claim) =>
    CSV_COLUMNS.map((col) => escapeCsvValue(claim[col])).join(','),
  );
  return [header, ...rows].join('\n');
}

export async function exportClaimsCsv(range: ClaimExportRange): Promise<void> {
  const params = new URLSearchParams();
  if (range.from) params.set('from', range.from);
  if (range.to) params.set('to', range.to);

  const res = await fetch(`/api/admin/claims/export?${params.toString()}`, {
    method: 'GET',
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error(`Failed to export claims (${res.status})`);
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `claims-export-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function useClaims(filters: ClaimsFilters) {
  const query = useInfiniteQuery<ClaimsPage, Error, ClaimsPage[], readonly unknown[], string | null>({
    queryKey: ['claims', filters],
    queryFn: ({ pageParam }) => fetchClaims(filters, pageParam),
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const claims = useMemo(
    () => query.data?.pages.flatMap((page) => page.claims) ?? [],
    [query.data],
  );

  const slaBreaches = useMemo(() => {
    const now = Date.now();
    return claims
      .map((claim) => getClaimSlaInfo(claim, now))
      .filter((info) => info.breached);
  }, [claims]);

  return {
    ...query,
    claims,
    slaBreaches,
  };
}

async function fetchClaimNotes(claimId: string): Promise<ClaimNote[]> {
  const res = await fetch(`/api/claims/${claimId}/notes`);
  if (!res.ok) {
    throw new Error(`Failed to load claim notes (${res.status})`);
  }
  return (await res.json()) as ClaimNote[];
}

export function useClaimNotes(claimId: string, enabled = true) {
  return useQuery({
    queryKey: ['claims', claimId, 'notes'],
    queryFn: () => fetchClaimNotes(claimId),
    enabled: enabled && Boolean(claimId),
  });
}

export function useAddClaimNote(claimId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (body: string): Promise<ClaimNote> => {
      const res = await fetch(`/api/claims/${claimId}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body }),
      });
      if (!res.ok) {
        throw new Error(`Failed to add claim note (${res.status})`);
      }
      return (await res.json()) as ClaimNote;
    },
    onSuccess: (note) => {
      queryClient.setQueryData<ClaimNote[]>(
        ['claims', claimId, 'notes'],
        (existing) => (existing ? [...existing, note] : [note]),
      );
    },
  });
}

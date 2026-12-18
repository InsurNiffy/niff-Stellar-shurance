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

const PAGE_SIZE = 20;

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

export function useClaims(filters: ClaimsFilters) {
  const query = useInfiniteQuery({
    queryKey: ['claims', filters],
    queryFn: ({ pageParam }) => fetchClaims(filters, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const claims = useMemo(
    () => query.data?.pages.flatMap((page) => page.claims) ?? [],
    [query.data],
  );

  return {
    ...query,
    claims,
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

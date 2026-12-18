'use client';

import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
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

export interface ClaimComment {
  id: string;
  claimId: string;
  author: string;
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

export function useClaimComments(claimId: string) {
  return useInfiniteQuery({
    queryKey: ['claim-comments', claimId],
    queryFn: async ({ pageParam }): Promise<{ comments: ClaimComment[]; nextCursor: string | null }> => {
      const params = new URLSearchParams();
      params.set('limit', String(PAGE_SIZE));
      if (pageParam) params.set('cursor', pageParam);
      const res = await fetch(`/api/claims/${claimId}/comments?${params.toString()}`);
      if (!res.ok) {
        throw new Error(`Failed to load comments (${res.status})`);
      }
      return (await res.json()) as { comments: ClaimComment[]; nextCursor: string | null };
    },
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}

export function useAddClaimComment(claimId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: string): Promise<ClaimComment> => {
      const res = await fetch(`/api/claims/${claimId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body }),
      });
      if (!res.ok) {
        throw new Error(`Failed to add comment (${res.status})`);
      }
      return (await res.json()) as ClaimComment;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['claim-comments', claimId] });
    },
  });
}

export function useAdjudicateClaim(claimId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (decision: 'approve' | 'deny'): Promise<Claim> => {
      const res = await fetch(`/api/claims/${claimId}/${decision}`, {
        method: 'POST',
      });
      if (!res.ok) {
        throw new Error(`Failed to ${decision} claim (${res.status})`);
      }
      return (await res.json()) as Claim;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['claims'] });
    },
  });
}

import { useCallback, useEffect, useMemo, useState } from 'react';

export type SupportAgentRole = 'support_agent' | 'support_admin' | 'policyholder' | 'admin';

export interface ImpersonationSession {
  agentId: string;
  agentName: string;
  policyholderId: string;
  policyholderName: string;
  startedAt: string;
}

export interface ImpersonationAuditEntry {
  id: string;
  agentId: string;
  agentName: string;
  policyholderId: string;
  policyholderName: string;
  action: 'start' | 'end';
  timestamp: string;
}

export interface ClaimsUser {
  id: string;
  name: string;
  role: SupportAgentRole;
}

export interface PolicyholderSummary {
  id: string;
  name: string;
}

export interface UseClaimsOptions {
  currentUser: ClaimsUser | null;
  policyholders?: PolicyholderSummary[];
  onAudit?: (entry: ImpersonationAuditEntry) => void;
}

export interface UseClaimsResult {
  effectiveUserId: string | null;
  effectiveUserName: string | null;
  isImpersonating: boolean;
  impersonation: ImpersonationSession | null;
  canImpersonate: boolean;
  policyholders: PolicyholderSummary[];
  startImpersonation: (policyholderId: string) => boolean;
  stopImpersonation: () => void;
}

const SUPPORT_ROLES: ReadonlyArray<SupportAgentRole> = ['support_agent', 'support_admin'];

function isSupportAgent(user: ClaimsUser | null): user is ClaimsUser {
  return !!user && SUPPORT_ROLES.includes(user.role);
}

function createAuditId(): string {
  return `imp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function useClaims({ currentUser, policyholders = [], onAudit }: UseClaimsOptions): UseClaimsResult {
  const [impersonation, setImpersonation] = useState<ImpersonationSession | null>(null);

  const canImpersonate = isSupportAgent(currentUser);

  // Clear any active impersonation if the acting user changes or loses support access.
  useEffect(() => {
    if (impersonation && (!currentUser || currentUser.id !== impersonation.agentId || !canImpersonate)) {
      setImpersonation(null);
    }
  }, [currentUser, canImpersonate, impersonation]);

  const startImpersonation = useCallback(
    (policyholderId: string): boolean => {
      if (!isSupportAgent(currentUser)) {
        return false;
      }
      const target = policyholders.find((p) => p.id === policyholderId);
      if (!target) {
        return false;
      }
      const startedAt = new Date().toISOString();
      const session: ImpersonationSession = {
        agentId: currentUser.id,
        agentName: currentUser.name,
        policyholderId: target.id,
        policyholderName: target.name,
        startedAt,
      };
      setImpersonation(session);
      onAudit?.({
        id: createAuditId(),
        agentId: currentUser.id,
        agentName: currentUser.name,
        policyholderId: target.id,
        policyholderName: target.name,
        action: 'start',
        timestamp: startedAt,
      });
      return true;
    },
    [currentUser, policyholders, onAudit],
  );

  const stopImpersonation = useCallback(() => {
    setImpersonation((active) => {
      if (active) {
        onAudit?.({
          id: createAuditId(),
          agentId: active.agentId,
          agentName: active.agentName,
          policyholderId: active.policyholderId,
          policyholderName: active.policyholderName,
          action: 'end',
          timestamp: new Date().toISOString(),
        });
      }
      return null;
    });
  }, [onAudit]);

  const effectiveUserId = impersonation ? impersonation.policyholderId : currentUser?.id ?? null;
  const effectiveUserName = impersonation ? impersonation.policyholderName : currentUser?.name ?? null;

  return useMemo(
    () => ({
      effectiveUserId,
      effectiveUserName,
      isImpersonating: !!impersonation,
      impersonation,
      canImpersonate,
      policyholders,
      startImpersonation,
      stopImpersonation,
    }),
    [
      effectiveUserId,
      effectiveUserName,
      impersonation,
      canImpersonate,
      policyholders,
      startImpersonation,
      stopImpersonation,
    ],
  );
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ExternalLink, Shield, AlertTriangle, CheckCircle2, Clock } from "lucide-react";

interface GovernanceStats {
  totalProposals: number;
  activeProposals: number;
  passedProposals: number;
  pendingReviews: number;
  totalVotes: number;
  participationRate: number;
}

interface RecentProposal {
  id: string;
  title: string;
  status: "active" | "passed" | "rejected" | "pending";
  createdAt: string;
  votesFor: number;
  votesAgainst: number;
}

export default function AdminGovernancePage() {
  const [stats, setStats] = useState<GovernanceStats | null>(null);
  const [proposals, setProposals] = useState<RecentProposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const grafanaUrl = process.env.NEXT_PUBLIC_GRAFANA_URL;

  useEffect(() => {
    async function fetchGovernanceData() {
      try {
        setLoading(true);
        const [statsRes, proposalsRes] = await Promise.all([
          fetch("/api/admin/governance/stats"),
          fetch("/api/admin/governance/proposals?limit=5"),
        ]);

        if (!statsRes.ok || !proposalsRes.ok) {
          throw new Error("Failed to load governance data");
        }

        const statsData = await statsRes.json();
        const proposalsData = await proposalsRes.json();

        setStats(statsData);
        setProposals(proposalsData.proposals ?? []);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unknown error");
      } finally {
        setLoading(false);
      }
    }

    fetchGovernanceData();
  }, []);

  const statusIcon = (status: RecentProposal["status"]) => {
    switch (status) {
      case "passed":
        return <CheckCircle2 className="h-4 w-4 text-green-500" />;
      case "rejected":
        return <AlertTriangle className="h-4 w-4 text-red-500" />;
      case "active":
        return <Clock className="h-4 w-4 text-blue-500" />;
      default:
        return <Clock className="h-4 w-4 text-muted-foreground" />;
    }
  };

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Governance</h1>
          <p className="text-muted-foreground">
            Monitor proposals, voting activity, and governance health.
          </p>
        </div>
        {grafanaUrl && (
          <Button asChild variant="outline">
            <Link
              href={grafanaUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink className="mr-2 h-4 w-4" />
              Open Grafana Dashboard
            </Link>
          </Button>
        )}
      </div>

      {error && (
        <Card className="border-destructive">
          <CardContent className="flex items-center gap-2 p-4 text-destructive">
            <AlertTriangle className="h-4 w-4" />
            <span>{error}</span>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Proposals</CardTitle>
            <Shield className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-20" />
            ) : (
              <div className="text-2xl font-bold">{stats?.totalProposals ?? 0}</div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Proposals</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-20" />
            ) : (
              <div className="text-2xl font-bold">{stats?.activeProposals ?? 0}</div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Participation Rate</CardTitle>
            <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-20" />
            ) : (
              <div className="text-2xl font-bold">
                {stats?.participationRate != null
                  ? `${stats.participationRate}%`
                  : "—"}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent Proposals</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : proposals.length === 0 ? (
            <p className="text-sm text-muted-foreground">No recent proposals.</p>
          ) : (
            <ul className="divide-y">
              {proposals.map((proposal) => (
                <li
                  key={proposal.id}
                  className="flex items-center justify-between py-3"
                >
                  <div className="flex items-center gap-3">
                    {statusIcon(proposal.status)}
                    <div>
                      <p className="font-medium">{proposal.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(proposal.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary">
                      {proposal.votesFor} for
                    </Badge>
                    <Badge variant="outline">
                      {proposal.votesAgainst} against
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

# Production Incident Runbook

Step-by-step response procedures for the top 10 most likely production incidents.

## General Response Flow

1. **Acknowledge** the alert and declare an incident in the incident channel.
2. **Assess impact** — which users, services, and data are affected?
3. **Mitigate first, diagnose second** — restore service before root-causing.
4. **Communicate** status updates every 15 minutes until resolved.
5. **Post-incident** — write a blameless postmortem within 48 hours.

---

## 1. Application Down / 5xx Spike

**Symptoms:** Health checks failing, error rate > 5%, users cannot load the app.

1. Check the status page and confirm the outage scope.
2. Inspect recent deployments — if a deploy preceded the spike, roll back immediately.
3. Check upstream dependencies (database, cache, third-party APIs) for outages.
4. Review application logs for the dominant error signature.
5. If rollback does not help, scale horizontally or fail over to the standby region.
6. Post a status update and open an incident channel.

## 2. Database Unavailable / Connection Pool Exhausted

**Symptoms:** Connection timeouts, `too many connections`, slow queries.

1. Verify database host reachability and disk space.
2. Check active connections and identify long-running or idle-in-transaction queries.
3. Kill runaway queries and restart the connection pooler if needed.
4. If disk is full, purge logs/temp files and expand storage.
5. Fail over to the read replica if the primary is unrecoverable.
6. Confirm recovery by monitoring connection count and query latency.

## 3. Elevated Latency / Slow Responses

**Symptoms:** p95/p99 latency above SLO, timeouts on API endpoints.

1. Identify the slowest endpoints via APM/tracing.
2. Check for recent deploys, config changes, or traffic spikes.
3. Inspect database slow-query logs and cache hit rates.
4. Scale out the affected service or enable rate limiting to protect capacity.
5. Roll back the most recent change if latency correlates with it.

## 4. Authentication / Login Failures

**Symptoms:** Users unable to sign in, token validation errors, SSO failures.

1. Verify the identity provider (IdP) status and certificate validity.
2. Check auth service logs for signature or clock-skew errors.
3. Confirm secrets/keys have not expired or rotated unexpectedly.
4. If the IdP is down, communicate the outage and monitor for recovery.
5. Rotate or restore keys only after confirming the root cause.

## 5. Payment / Billing Processing Failures

**Symptoms:** Failed charges, webhook errors, mismatched invoices.

1. Check the payment provider status page and webhook delivery logs.
2. Verify API keys and webhook signing secrets are valid.
3. Replay failed webhooks from the provider dashboard once resolved.
4. Reconcile affected transactions and flag discrepancies for finance.
5. Notify affected customers if charges were delayed or duplicated.

## 6. Data Corruption / Bad Migration

**Symptoms:** Missing or malformed records, failed integrity checks.

1. **Stop writes** to the affected table or service immediately.
2. Identify the last known good backup or snapshot.
3. Assess the blast radius — which records and time window are affected.
4. Restore to a staging environment first and validate the fix.
5. Apply the restore or corrective migration in production with approval.
6. Verify data integrity and re-enable writes.

## 7. Security Incident / Suspected Breach

**Symptoms:** Unauthorized access alerts, anomalous API usage, leaked credentials.

1. Follow the security incident escalation policy and page the on-call security lead.
2. Contain: revoke compromised credentials/tokens and block suspicious IPs.
3. Preserve logs and evidence before any remediation.
4. Rotate all potentially exposed secrets.
5. Assess data exposure and follow legal/notification requirements.
6. Document timeline for the postmortem and compliance review.

## 8. Queue Backlog / Background Job Failure

**Symptoms:** Growing queue depth, delayed emails/notifications, stuck jobs.

1. Check worker health, restarts, and error logs.
2. Identify poison messages and move them to a dead-letter queue.
3. Scale up workers if the backlog is due to volume.
4. Restart stalled workers and confirm queue depth is decreasing.
5. Replay dead-lettered jobs after the fix is deployed.

## 9. Storage / Disk Space Exhaustion

**Symptoms:** Disk usage alerts, write failures, log rotation errors.

1. Identify the largest consumers (`du` on log and temp directories).
2. Purge or archive old logs and temporary files.
3. Expand the volume if usage is legitimately growing.
4. Check for runaway log output from a misbehaving service and fix the source.
5. Confirm disk usage is below the alert threshold.

## 10. Third-Party Dependency Outage

**Symptoms:** Errors from external APIs, CDN, DNS, or email providers.

1. Confirm the outage on the provider's status page.
2. Enable fallback/circuit-breaker behavior if available.
3. Disable non-critical features that depend on the provider.
4. Communicate degraded functionality to users.
5. Monitor the provider for recovery and verify integration health afterward.

---

## Escalation Contacts

- **On-call engineer:** page via the incident tooling
- **Engineering lead:** escalate for Sev-1 incidents
- **Security lead:** for any suspected security incident
- **Communications:** for customer-facing status updates

# Production Incident Runbook

Step-by-step response procedures for the top 10 most likely production incidents.

## General Response Principles

1. **Acknowledge** the alert and declare an incident in the incident channel; assign an incident commander.
2. **Assess** impact and severity (SEV1–SEV4) — which users, services, and data are affected?
3. **Mitigate first, diagnose second** — restore service before root-causing.
4. **Communicate** status updates to stakeholders every 15 minutes until resolved.
5. **Post-incident** — document the timeline and write a blameless postmortem within 48 hours.

---

## 1. API Outage / Elevated 5xx Errors

**Symptoms:** Health checks failing, error rate spike, users unable to reach the API.

1. Confirm the outage via monitoring dashboards, health endpoints, and the status page.
2. Check recent deployments; if correlated, roll back to the last known good release immediately.
3. Inspect application logs and error tracking for the dominant error signature.
4. Verify upstream dependencies (database, cache, third-party APIs) are reachable.
5. If infrastructure-related, check provider status pages and scale, restart, or fail over to the standby region.
6. Post a status update and monitor recovery until error rates return to baseline.

## 2. Database Unavailable / Connection Pool Exhaustion

**Symptoms:** Connection timeouts, `too many connections`, queries failing.

1. Check database health, host reachability, disk space, and current connection count.
2. Identify and terminate long-running or idle-in-transaction sessions.
3. Verify connection pool settings and restart leaking application instances or the connection pooler if needed.
4. If disk is full, purge logs/temp files and expand storage.
5. Fail over to a replica if the primary is unhealthy or unrecoverable.
6. Confirm recovery by running a lightweight read/write probe and monitoring connection count and query latency.

## 3. High Latency / Slow Responses

**Symptoms:** P95/P99 latency above SLO, timeouts on downstream calls.

1. Identify the slowest endpoints via tracing and APM.
2. Check for recent deploys, config changes, traffic spikes, or resource saturation (CPU, memory, disk I/O, network).
3. Inspect database slow-query logs and cache hit rates; apply hotfixes for slow queries or missing indexes if safe.
4. Scale horizontally if load-driven; shed non-critical traffic or enable rate limiting if necessary.
5. Roll back the most recent change if latency correlates with it.
6. Monitor latency until it returns within SLO.

## 4. Deployment Failure / Bad Release

**Symptoms:** Failed rollout, crash loops, post-deploy error spike.

1. Halt the rollout immediately.
2. Roll back to the previous stable version.
3. Verify health checks and key user flows after rollback.
4. Capture logs and artifacts from the failed release for analysis.
5. Fix forward in a new branch and re-deploy through the normal pipeline.

## 5. Authentication / Authorization Failures

**Symptoms:** Users unable to log in, widespread 401/403 errors, token validation or SSO failures.

1. Verify identity provider availability, status, and configuration/certificate validity.
2. Check token signing keys, secrets, and clock skew.
3. Confirm session store and cache are healthy.
4. Rotate or restore credentials/keys only after confirming the root cause.
5. If the IdP is down, communicate the outage and monitor for recovery.
6. Validate login flows end-to-end before closing the incident.

## 6. Data Corruption / Accidental Deletion

**Symptoms:** Missing or altered records reported by users or detected by checks.

1. Stop writes to the affected data path to prevent further damage.
2. Identify the scope and time window of the corruption.
3. Restore from the most recent verified backup or point-in-time snapshot, validating in staging first where possible.
4. Reconcile restored data with downstream systems.
5. Add safeguards (constraints, backups, audit logging) to prevent recurrence.

## 7. Third-Party Dependency Outage

**Symptoms:** Errors or timeouts from external APIs, payment, CDN, DNS, or email providers.

1. Confirm the outage via the provider's status page.
2. Enable circuit breakers or fallbacks where available.
3. Queue or defer non-critical operations for retry; disable non-critical features that depend on the provider.
4. Communicate degraded functionality to affected users.
5. Monitor provider recovery, drain queued work, and verify integration health afterward.

## 8. Security Incident / Suspected Breach

**Symptoms:** Unauthorized access alerts, anomalous traffic, leaked credentials.

1. Follow the security incident escalation policy and page the on-call security lead.
2. Contain the incident: revoke compromised credentials and block malicious traffic.
3. Preserve logs and evidence before remediation.
4. Assess the scope of exposed data and systems; follow legal/notification requirements.
5. Rotate all potentially affected secrets and patch the vulnerability.
6. Document the timeline for the postmortem and compliance review.

## 9. Disk Full / Storage Exhaustion

**Symptoms:** Write failures, service crashes, alerts on disk usage.

1. Identify the volume and the largest consumers of space (`du` on log and temp directories).
2. Clear or rotate logs, temporary files, and old artifacts safely.
3. Expand the volume or migrate data if growth is legitimate.
4. Check for runaway log output from a misbehaving service and fix the source.
5. Verify services can write again and alerts clear.
6. Add retention policies and disk-usage alerts to prevent recurrence.

## 10. Queue Backlog / Worker Failure

**Symptoms:** Growing queue depth, delayed jobs, failed worker health checks.

1. Check worker health, restarts, and error logs; restart failed workers.
2. Inspect the queue for poison messages and move them to a dead-letter queue.
3. Scale worker capacity to drain the backlog.
4. Verify downstream consumers are healthy and processing normally.
5. Replay dead-lettered jobs after the fix is deployed.
6. Monitor queue depth until it returns to normal levels.

---

## Escalation

If an incident is not resolved within the agreed response window, escalate to the on-call lead and engineering management. Always open a postmortem for SEV1 and SEV2 incidents.

- **On-call engineer:** page via the incident tooling
- **Engineering lead:** escalate for Sev-1 incidents
- **Security lead:** for any suspected security incident
- **Communications:** for customer-facing status updates

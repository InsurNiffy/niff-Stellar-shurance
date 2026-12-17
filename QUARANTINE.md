# Production Incident Runbook

Step-by-step response procedures for the top 10 most likely production incidents.

## General Response Principles

1. **Acknowledge** the incident and assign an incident commander.
2. **Assess** impact and severity (SEV1–SEV4).
3. **Communicate** status updates to stakeholders at regular intervals.
4. **Mitigate** first, then investigate root cause.
5. **Document** the timeline and follow up with a postmortem.

---

## 1. API Outage / Elevated 5xx Errors

**Symptoms:** Health checks failing, error rate spike, users unable to reach the API.

1. Confirm the outage via monitoring dashboards and health endpoints.
2. Check recent deployments; if correlated, roll back to the last known good release.
3. Inspect application logs and error tracking for the dominant error signature.
4. Verify upstream dependencies (database, cache, third-party APIs) are reachable.
5. If infrastructure-related, check provider status pages and scale or restart affected services.
6. Post a status update and monitor recovery until error rates return to baseline.

## 2. Database Unavailable / Connection Pool Exhaustion

**Symptoms:** Connection timeouts, `too many connections`, queries failing.

1. Check database health and current connection count.
2. Identify and terminate long-running or idle-in-transaction sessions.
3. Verify connection pool settings and restart leaking application instances if needed.
4. Fail over to a replica if the primary is unhealthy.
5. Confirm recovery by running a lightweight read/write probe.

## 3. High Latency / Slow Responses

**Symptoms:** P95/P99 latency above SLO, timeouts on downstream calls.

1. Identify the slowest endpoints via tracing and APM.
2. Check for resource saturation (CPU, memory, disk I/O, network).
3. Look for slow queries or missing indexes and apply hotfixes if safe.
4. Scale horizontally if load-driven; shed non-critical traffic if necessary.
5. Monitor latency until it returns within SLO.

## 4. Deployment Failure / Bad Release

**Symptoms:** Failed rollout, crash loops, post-deploy error spike.

1. Halt the rollout immediately.
2. Roll back to the previous stable version.
3. Verify health checks and key user flows after rollback.
4. Capture logs and artifacts from the failed release for analysis.
5. Fix forward in a new branch and re-deploy through the normal pipeline.

## 5. Authentication / Authorization Failures

**Symptoms:** Users unable to log in, widespread 401/403 errors.

1. Verify identity provider availability and configuration.
2. Check token signing keys, secrets, and clock skew.
3. Confirm session store and cache are healthy.
4. Rotate or restore credentials if misconfigured or expired.
5. Validate login flows end-to-end before closing the incident.

## 6. Data Corruption / Accidental Deletion

**Symptoms:** Missing or altered records reported by users or detected by checks.

1. Stop writes to the affected data path to prevent further damage.
2. Identify the scope and time window of the corruption.
3. Restore from the most recent verified backup or point-in-time snapshot.
4. Reconcile restored data with downstream systems.
5. Add safeguards (constraints, backups, audit logging) to prevent recurrence.

## 7. Third-Party Dependency Outage

**Symptoms:** Errors or timeouts from external APIs, payment or email providers.

1. Confirm the outage via the provider's status page.
2. Enable circuit breakers or fallbacks where available.
3. Queue or defer non-critical operations for retry.
4. Communicate degraded functionality to affected users.
5. Monitor provider recovery and drain queued work.

## 8. Security Incident / Suspected Breach

**Symptoms:** Unauthorized access alerts, anomalous traffic, leaked credentials.

1. Contain the incident: revoke compromised credentials and block malicious traffic.
2. Preserve logs and evidence before remediation.
3. Assess the scope of exposed data and systems.
4. Notify security leadership and follow the incident response policy.
5. Rotate all potentially affected secrets and patch the vulnerability.

## 9. Disk Full / Storage Exhaustion

**Symptoms:** Write failures, service crashes, alerts on disk usage.

1. Identify the volume and the largest consumers of space.
2. Clear or rotate logs, temporary files, and old artifacts safely.
3. Expand the volume or migrate data if growth is legitimate.
4. Verify services can write again and alerts clear.
5. Add retention policies and disk-usage alerts to prevent recurrence.

## 10. Queue Backlog / Worker Failure

**Symptoms:** Growing queue depth, delayed jobs, failed worker health checks.

1. Check worker health and restart failed workers.
2. Inspect the queue for poison messages and move them to a dead-letter queue.
3. Scale worker capacity to drain the backlog.
4. Verify downstream consumers are healthy and processing normally.
5. Monitor queue depth until it returns to normal levels.

---

## Escalation

If an incident is not resolved within the agreed response window, escalate to the on-call lead and engineering management. Always open a postmortem for SEV1 and SEV2 incidents.

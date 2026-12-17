# Contributing

## Security: Quarterly Penetration Testing

To keep the API and frontend application hardened, we run an **external penetration test every quarter**.

### Cadence & Scheduling

- **Frequency:** Quarterly (once every 3 months).
- **Target window:** The first two weeks of each quarter (Jan, Apr, Jul, Oct).
- **Reminder:** The security owner opens a tracking issue at least **4 weeks before** the window and confirms the external vendor booking.
- **Owner:** Security lead (see `CODEOWNERS` / security team). The security lead is responsible for scheduling, scoping, and ensuring findings are triaged.

### Scope

Each engagement covers:

- **API** (`backend/`): authentication/authorization, input validation, SSRF protections, file upload handling, rate limiting, and dependency exposure.
- **Frontend application** (`frontend/`): auth flows, session handling, client-side input handling, and exposed configuration.
- **Out of scope:** third-party SaaS providers, physical security, and social engineering (unless explicitly agreed in the engagement letter).

### Findings Log

All findings are recorded in the quarterly findings log. Copy the template below into the tracking issue (or `docs/security/pen-test-findings.md`) for each engagement.

```markdown
## Penetration Test Findings — <YYYY-QN>

- **Vendor:** <vendor name>
- **Test window:** <start date> – <end date>
- **Scope:** API + Frontend
- **Report link:** <link to report>

| ID | Finding | Severity | Affected component | Remediation owner | Status | Target date |
|----|---------|----------|--------------------|-------------------|--------|-------------|
| PT-1 | <description> | Critical/High/Medium/Low | API / Frontend | <owner> | Open / In progress / Fixed / Accepted | <date> |

### Remediation SLA

- **Critical:** 7 days
- **High:** 30 days
- **Medium:** 90 days
- **Low:** next quarterly cycle

### Sign-off

- [ ] All Critical/High findings remediated or formally accepted
- [ ] Report and findings log archived
- [ ] Next quarter's test scheduled
```

### Process Notes

- Findings are tracked as issues labeled `security` and linked to the quarterly tracking issue.
- Accepted risks must be documented with rationale and an expiry date.
- Do not include exploit details or sensitive data in public issues; use the private security channel.

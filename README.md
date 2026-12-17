# Notifications

## Batch digest notifications for low-priority updates

Low-priority notification updates are no longer sent as individual emails. Instead, they are grouped into a single digest notification so recipients receive one consolidated message rather than many separate emails.

### Digest frequency configuration

The digest frequency is configurable and supports two modes:

- `daily` — low-priority updates are batched and delivered once per day.
- `weekly` — low-priority updates are batched and delivered once per week.

Set the digest frequency to either `daily` or `weekly` to control how often low-priority updates are delivered.

### Non-low-priority notifications

Notifications that are not classified as low-priority continue to be delivered individually, preserving the existing notification behavior. Only low-priority updates are batched into digests.

## Handsoff notes

<!-- handsoff-issue-2086 -->
- #2086: feat: admin dashboard with KPI overview

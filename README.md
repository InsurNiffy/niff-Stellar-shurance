# Project

## On-Chain Policy Expiry Enforcement

Policy value is represented on-chain using Stellar claimable balances. When a policy is created, its value is locked into a claimable balance whose `claimable_until` predicate is set to the policy's end date. This ensures the value auto-expires on-chain at policy expiry, enforced at the Stellar ledger/contract layer rather than relying solely on backend or UI logic.

- Claimable balance creation sets the expiry predicate to the policy end date.
- Expiry is enforced on-chain by Stellar's claimable balance predicates.
- Backend and UI only reflect on-chain state; they do not enforce expiry.

# ADR 0001: Use Stellar for the Blockchain Layer

- Status: Accepted
- Date: 2024-01-01

## Context

This project needs a blockchain platform to support payments, asset issuance, and
on-chain interactions. The platform must offer low transaction fees, fast
finality, a mature developer ecosystem, and strong tooling for building
applications.

## Decision

We will use **Stellar** as the blockchain layer for this project.

## Rationale

- **Low fees and fast finality**: Stellar transactions settle in a few seconds
  with negligible fees, which is essential for user-facing payment flows.
- **Built-in asset support**: Stellar natively supports issuing and trading
  custom assets, reducing the amount of custom contract logic required.
- **Mature SDKs and tooling**: Official SDKs (including JavaScript) and a stable
  Horizon API make integration straightforward.
- **Ecosystem and stability**: Stellar has a long track record, an active
  community, and well-documented protocol upgrades.

## Consequences

- Application logic will integrate with Stellar via Horizon and the Stellar SDK.
- Features that require general-purpose smart contracts may need to be scoped
  around Stellar's capabilities or handled off-chain.
- The team must stay current with Stellar protocol and SDK updates.

## Alternatives Considered

- **Ethereum**: More flexible smart contracts, but higher fees and slower
  finality for simple payment use cases.
- **Other L1 chains**: Viable, but lacked the combination of low fees, native
  asset support, and mature tooling that Stellar provides.

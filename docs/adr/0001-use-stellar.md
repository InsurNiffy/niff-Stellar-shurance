# ADR 0001: Use Stellar as the Blockchain Platform

- **Status:** Accepted
- **Date:** 2024-01-01
- **Deciders:** Core Engineering Team

## Context

We need a blockchain platform to power the application's on-chain features (payments, asset issuance, and smart contract interactions). The platform must offer low transaction fees, fast finality, a mature developer ecosystem, and reliable tooling for building and testing contracts.

## Decision

We will use **Stellar** (and Soroban for smart contracts) as the blockchain platform.

## Consequences

### Positive

- Low transaction fees and fast (~5s) finality make it suitable for high-volume, low-value operations.
- Mature SDKs (JavaScript, etc.) and well-documented Horizon/Soroban APIs reduce integration effort.
- Built-in asset issuance and path payments simplify payment-related features.
- Strong testnet and local development tooling (e.g., Stellar Quickstart) support reliable testing.

### Negative

- Smaller smart-contract ecosystem compared to EVM chains; fewer third-party libraries and audited contracts.
- Soroban is relatively new, so tooling and best practices continue to evolve.
- Team members must learn Stellar-specific concepts (accounts, trustlines, assets).

### Neutral

- Contract logic is written in Rust, which adds a language to the stack but offers strong safety guarantees.

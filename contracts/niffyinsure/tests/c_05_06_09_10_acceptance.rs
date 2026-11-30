//! Consolidated acceptance tests for the contract-management epic:
//! - C-05 (#1773): initialize, admin storage, metadata entrypoints.
//! - C-06 (#1774): two-step admin rotation with events.
//! - C-09 (#1777): SEP-41 token helpers + internal ledger accounting.
//! - C-10 (#1778): treasury deposits, authorized depositors, sweep limits.
//!
//! These exercise the public client surface end-to-end so the acceptance
//! criteria for all four issues are guarded in one place.

#![cfg(test)]

use niffyinsure::NiffyInsureClient;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token, Address, Env, String,
};

const SEED: i128 = 1_000_000;

fn setup() -> (Env, NiffyInsureClient<'static>, Address, Address) {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|l| l.sequence_number = 5_000);
    let contract_id = env.register(niffyinsure::NiffyInsure, ());
    let client = NiffyInsureClient::new(&env, &contract_id);
    let admin = Address::generate(&env);
    let issuer = Address::generate(&env);
    let token_addr = env.register_stellar_asset_contract_v2(issuer).address();
    client.initialize(&admin, &token_addr);
    client.set_allowed_asset(
        &token_addr,
        &true,
        &String::from_str(&env, "TKN"),
        &7u32,
    );
    (env, client, admin, token_addr)
}

fn mint(env: &Env, token: &Address, to: &Address, amount: i128) {
    token::StellarAssetClient::new(env, token).mint(to, &amount);
}

// ── C-05 (#1773): initialize / admin / metadata ─────────────────────────────

#[test]
fn double_initialize_is_rejected() {
    let (env, client, admin, token) = setup();
    assert!(client.try_initialize(&admin, &token).is_err());
}

#[test]
fn metadata_entrypoints_return_values() {
    let (_env, client, _admin, _token) = setup();
    assert!(!client.version().is_empty());
    let _ = client.get_contract_metadata();
    assert_eq!(client.get_wasm_hash().len(), 32);
}

#[test]
fn uninitialized_privileged_call_is_a_typed_error_not_a_panic() {
    let env = Env::default();
    env.mock_all_auths();
    let contract_id = env.register(niffyinsure::NiffyInsure, ());
    let client = NiffyInsureClient::new(&env, &contract_id);
    let depositor = Address::generate(&env);
    // No initialize() has run: privileged entrypoints must return Err, not trap.
    assert!(client
        .try_set_authorized_depositor(&depositor, &true)
        .is_err());
}

// ── C-06 (#1774): two-step admin rotation ───────────────────────────────────

#[test]
fn two_step_admin_rotation_swaps_admin() {
    let (_env, client, _admin, _token) = setup();
    let new_admin = Address::generate(&_env);
    client.propose_admin(&new_admin);
    client.accept_admin();
    assert_eq!(client.get_admin(), new_admin);
}

#[test]
fn expired_admin_proposal_cannot_be_accepted() {
    let (env, client, _admin, _token) = setup();
    let new_admin = Address::generate(&env);
    client.propose_admin(&new_admin);
    // Jump far past any proposal window.
    env.ledger().with_mut(|l| l.sequence_number += 100_000_000);
    assert!(client.try_accept_admin().is_err());
}

#[test]
fn cancelled_admin_proposal_cannot_be_accepted() {
    let (_env, client, _admin, _token) = setup();
    let new_admin = Address::generate(&_env);
    client.propose_admin(&new_admin);
    client.cancel_admin_proposal();
    assert!(client.try_accept_admin().is_err());
}

// ── C-09 (#1777): token helpers + ledger accounting ─────────────────────────

#[test]
fn deposit_updates_ledger_and_keeps_token_balance_ge_book_balance() {
    let (env, client, _admin, token) = setup();
    let contract_id = client.address.clone();
    let depositor = Address::generate(&env);
    client.set_authorized_depositor(&depositor, &true);
    mint(&env, &token, &depositor, SEED);

    client.deposit_treasury(&depositor, &1_000i128, &token);

    // Internal book balance tracks the deposit; premiums/paid are untouched.
    assert_eq!(client.get_ledger_treasury_balance(&token), 1_000);
    assert_eq!(client.get_total_premiums(&token), 0);
    assert_eq!(client.get_total_paid(&token), 0);
    assert_eq!(client.get_reserved_coverage(&token), 0);

    // Invariant: real SEP-41 balance >= internal treasury book balance.
    let real = token::TokenClient::new(&env, &token).balance(&contract_id);
    assert!(real >= client.get_ledger_treasury_balance(&token));
}

// ── C-10 (#1778): authorized deposits + sweep limits ────────────────────────

#[test]
fn unauthorized_deposit_is_rejected() {
    let (env, client, _admin, token) = setup();
    let stranger = Address::generate(&env);
    mint(&env, &token, &stranger, SEED);
    assert!(client
        .try_deposit_treasury(&stranger, &1_000i128, &token)
        .is_err());
}

#[test]
fn valid_sweep_within_cap_succeeds() {
    let (env, client, _admin, token) = setup();
    let depositor = Address::generate(&env);
    let recipient = Address::generate(&env);
    client.set_authorized_depositor(&depositor, &true);
    mint(&env, &token, &depositor, SEED);
    client.deposit_treasury(&depositor, &1_000i128, &token);
    client.admin_set_max_sweep_per_ledger(&500i128);

    client.admin_sweep(&token, &recipient, &400i128);
    assert_eq!(client.get_ledger_treasury_balance(&token), 600);
}

#[test]
fn sweep_over_cap_is_rejected() {
    let (env, client, _admin, token) = setup();
    let depositor = Address::generate(&env);
    let recipient = Address::generate(&env);
    client.set_authorized_depositor(&depositor, &true);
    mint(&env, &token, &depositor, SEED);
    client.deposit_treasury(&depositor, &2_000i128, &token);
    client.admin_set_max_sweep_per_ledger(&500i128);

    assert!(client
        .try_admin_sweep(&token, &recipient, &600i128)
        .is_err());
}

#[test]
fn sweep_below_zero_available_fails_regardless_of_cap() {
    let (env, client, _admin, token) = setup();
    let depositor = Address::generate(&env);
    let recipient = Address::generate(&env);
    client.set_authorized_depositor(&depositor, &true);
    mint(&env, &token, &depositor, SEED);
    client.deposit_treasury(&depositor, &1_000i128, &token);
    // No per-ledger cap set, but sweeping more than the available (unreserved)
    // treasury must still fail — under-reserve protection is cap-independent.
    assert!(client
        .try_admin_sweep(&token, &recipient, &1_001i128)
        .is_err());
}

#[test]
fn payout_recipient_allowlist_is_enforced_for_contract_destinations() {
    let (env, client, _admin, token) = setup();
    let depositor = Address::generate(&env);
    client.set_authorized_depositor(&depositor, &true);
    mint(&env, &token, &depositor, SEED);
    client.deposit_treasury(&depositor, &1_000i128, &token);

    // A contract destination that is not allowlisted is rejected.
    let blocked = env.register(niffyinsure::NiffyInsure, ());
    assert!(!client.is_allowed_payout_recipient(&blocked));
    assert!(client.try_admin_sweep(&token, &blocked, &100i128).is_err());

    // Once allowlisted, the same destination is accepted.
    client.set_allowed_payout_recipient(&blocked, &true);
    assert!(client.is_allowed_payout_recipient(&blocked));
    client.admin_sweep(&token, &blocked, &100i128);
}
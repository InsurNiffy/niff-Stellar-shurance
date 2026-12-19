#![no_std]

use soroban_sdk::{contract, contracterror, contractimpl, contracttype, Address, Env, Symbol};

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum PolicyError {
    NotFound = 1,
    NotOwner = 2,
    InvalidAddress = 3,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Policy {
    pub id: u64,
    pub owner: Address,
    pub coverage: i128,
    pub premium: i128,
    pub active: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TransferEvent {
    pub policy_id: u64,
    pub from: Address,
    pub to: Address,
}

#[contract]
pub struct PolicyContract;

#[contractimpl]
impl PolicyContract {
    pub fn create_policy(
        env: Env,
        id: u64,
        owner: Address,
        coverage: i128,
        premium: i128,
    ) -> Policy {
        owner.require_auth();
        let policy = Policy {
            id,
            owner: owner.clone(),
            coverage,
            premium,
            active: true,
        };
        env.storage().persistent().set(&id, &policy);
        policy
    }

    pub fn get_policy(env: Env, id: u64) -> Policy {
        env.storage()
            .persistent()
            .get(&id)
            .expect("policy not found")
    }

    /// Transfer ownership of a policy to another Stellar address.
    /// Only the current owner may transfer; the target must be a valid,
    /// non-zero address distinct from the current owner. All other policy
    /// data (coverage, premium, active status) is preserved.
    pub fn transfer_policy(env: Env, id: u64, new_owner: Address) -> Policy {
        let mut policy: Policy = env
            .storage()
            .persistent()
            .get(&id)
            .ok_or(PolicyError::NotFound)
            .unwrap();

        // Only the current policyholder may transfer ownership.
        policy.owner.require_auth();

        // Reject transfers to the zero/invalid address or to self.
        if new_owner == policy.owner || is_zero_address(&env, &new_owner) {
            panic!("invalid transfer target");
        }

        let previous_owner = policy.owner.clone();
        policy.owner = new_owner.clone();
        env.storage().persistent().set(&id, &policy);

        // Emit and record the transfer so indexers and UI reflect the new owner.
        let event = TransferEvent {
            policy_id: id,
            from: previous_owner,
            to: new_owner,
        };
        env.events()
            .publish((Symbol::new(&env, "policy_transfer"), id), event.clone());
        env.storage()
            .persistent()
            .set(&(Symbol::new(&env, "transfer"), id), &event);

        policy
    }

    pub fn get_last_transfer(env: Env, id: u64) -> Option<TransferEvent> {
        env.storage()
            .persistent()
            .get(&(Symbol::new(&env, "transfer"), id))
    }
}

/// A Stellar address is considered zero/invalid when it equals the all-zero
/// account address derived from the zeroed 32-byte public key.
fn is_zero_address(env: &Env, addr: &Address) -> bool {
    let zero = Address::from_string(&soroban_sdk::String::from_str(
        env,
        "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
    ));
    addr == &zero
}

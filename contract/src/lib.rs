#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, token, Address, BytesN, Env,
};

#[contracttype]
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Status {
    Funded,
    Released,
    Refunded,
}

#[contracttype]
#[derive(Clone)]
pub struct Milestone {
    pub client: Address,
    pub freelancer: Address,
    pub amount: i128,
    pub status: Status,
}

#[contracttype]
enum Key {
    Asset,
    Milestone(BytesN<32>),
}

#[contracterror]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum Error {
    InvalidTerms = 1,
    AlreadyExists = 2,
    Missing = 3,
    AlreadySettled = 4,
}

#[contract]
pub struct Escrow;

#[contractimpl]
impl Escrow {
    pub fn __constructor(env: Env, asset: Address) {
        env.storage().instance().set(&Key::Asset, &asset);
    }

    pub fn fund(
        env: Env,
        id: BytesN<32>,
        client: Address,
        freelancer: Address,
        amount: i128,
    ) -> Result<(), Error> {
        client.require_auth();
        if amount <= 0 || client == freelancer || freelancer == env.current_contract_address() {
            return Err(Error::InvalidTerms);
        }
        let key = Key::Milestone(id);
        let storage = env.storage().persistent();
        if storage.has(&key) {
            return Err(Error::AlreadyExists);
        }

        storage.set(
            &key,
            &Milestone {
                client: client.clone(),
                freelancer,
                amount,
                status: Status::Funded,
            },
        );
        let asset: Address = env.storage().instance().get(&Key::Asset).unwrap();
        token::Client::new(&env, &asset).transfer(
            &client,
            &env.current_contract_address(),
            &amount,
        );
        Ok(())
    }

    pub fn get(env: Env, id: BytesN<32>) -> Result<Milestone, Error> {
        env.storage()
            .persistent()
            .get(&Key::Milestone(id))
            .ok_or(Error::Missing)
    }

    pub fn release(env: Env, id: BytesN<32>) -> Result<(), Error> {
        settle(&env, id, Status::Released)
    }

    pub fn refund(env: Env, id: BytesN<32>) -> Result<(), Error> {
        settle(&env, id, Status::Refunded)
    }
}

fn settle(env: &Env, id: BytesN<32>, status: Status) -> Result<(), Error> {
    let key = Key::Milestone(id);
    let storage = env.storage().persistent();
    let mut milestone: Milestone = storage.get(&key).ok_or(Error::Missing)?;
    if milestone.status != Status::Funded {
        return Err(Error::AlreadySettled);
    }

    milestone.client.require_auth();
    let recipient = if status == Status::Refunded {
        milestone.freelancer.require_auth();
        &milestone.client
    } else {
        &milestone.freelancer
    };

    milestone.status = status;
    storage.set(&key, &milestone);
    let asset: Address = env.storage().instance().get(&Key::Asset).unwrap();
    token::Client::new(env, &asset).transfer(
        &env.current_contract_address(),
        recipient,
        &milestone.amount,
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use soroban_sdk::testutils::Address as _;

    #[test]
    fn release_transfers_once_and_requires_authorization() {
        let env = Env::default();
        let client = Address::generate(&env);
        let freelancer = Address::generate(&env);
        let asset = env
            .register_stellar_asset_contract_v2(client.clone())
            .address();
        let escrow = env.register(Escrow, (&asset,));
        let escrow_client = EscrowClient::new(&env, &escrow);
        let token_client = token::Client::new(&env, &asset);
        let id = BytesN::from_array(&env, &[1; 32]);
        token::StellarAssetClient::new(&env, &asset)
            .mock_all_auths()
            .mint(&client, &100);

        assert!(escrow_client
            .try_fund(&id, &client, &freelancer, &100)
            .is_err());
        escrow_client
            .mock_all_auths()
            .fund(&id, &client, &freelancer, &100);
        assert_eq!(token_client.balance(&escrow), 100);
        assert!(escrow_client.try_release(&id).is_err());
        assert_eq!(token_client.balance(&freelancer), 0);
        escrow_client.mock_all_auths().release(&id);
        assert_eq!(token_client.balance(&freelancer), 100);
        assert_eq!(token_client.balance(&escrow), 0);
        assert!(escrow_client.mock_all_auths().try_release(&id).is_err());
        assert!(escrow_client.get(&id).status == Status::Released);
    }
}

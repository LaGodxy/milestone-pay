# Milestone Pay

A Stellar testnet escrow for a single freelancer milestone. The client funds and approves payout. Both parties must authorize a refund. Funds stay in escrow if the parties cannot agree and the client does not approve payout.

## Build

Install Rust, the `wasm32v1-none` target, and the Stellar CLI. From this repository run:

```sh
cargo test --manifest-path contract/Cargo.toml
cd contract
stellar contract build
```

## Try the contract

In Stellar CLI, set up two distinct, funded testnet accounts. Deploy the contract with the testnet native XLM Stellar Asset Contract address as the constructor's `asset`. Use the CLI's `stellar contract id asset --network testnet --asset native` command to derive the address.

Generate a new 32-byte hexadecimal ID for each milestone. Invoke `fund` as the client, passing both public addresses and the amount in stroops (10,000,000 stroops = 1 XLM). Invoke `get` with that ID to verify escrow state. Invoke `release` as the client and query `get` again to verify the final state. A refund transaction needs authorization from both accounts.

This prototype uses testnet XLM.

## Run the browser demo

After deploying the contract, set `VITE_CONTRACT_ID` to its testnet address:

```sh
cd web
npm install
VITE_CONTRACT_ID=C... npm run dev
```

The fund and release actions use Freighter in testnet mode. The receipt reads escrow status directly from Stellar RPC and works without a wallet. The optional transaction hash in the receipt URL is a link to the explorer for separate inspection.

## Live testnet contract

Contract ID: `CALXWJW3FQFCS2IBCSEICUWAVIHMAG6K6YBICKC2CQCIDR2QC7SQKORA`

[Inspect the deployment in Stellar Lab](https://lab.stellar.org/r/testnet/contract/CALXWJW3FQFCS2IBCSEICUWAVIHMAG6K6YBICKC2CQCIDR2QC7SQKORA).

The verified demo paid out 1 testnet XLM. Open the browser demo with
`?id=545a8504e202b951db55b0cae4afaad58a5f39e1bf11db095d19c2b1fc651028` to read its current status.

- [Funding transaction](https://stellar.expert/explorer/testnet/tx/f5657e3fb2d4334b120156ea7b85be32ea6b9a03b713cb91fc48dab40d73f512)
- [Payout transaction](https://stellar.expert/explorer/testnet/tx/bcaa2a98849d8c3baafa69ccc6492e22a43eebadb5d7c39a5203c48631a69a23)

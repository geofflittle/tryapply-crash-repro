# `tryApply` WASM crash repro

Minimal reproduction of a bug in `@midnight-ntwrk/midnight-js-contracts@3.0.0` where
`callTx` crashes with `RuntimeError: unreachable` for any contract that produces shielded
outputs (e.g., token minting via `mintShieldedToken`).

Confirmed on `ledger-v7` 7.0.0 and 7.0.1, against both local devnet and the preview network.

## The bug

When `callTx.<circuit>(...)` is called on a deployed contract, `midnight-js-contracts`
internally calls `ZswapChainState.tryApply()` during `MergeUnsubmittedCallTxData`. The
zswap chain state fetched from the indexer has a fully collapsed Merkle tree (read-only
projection). Inserting coin commitments into this collapsed tree panics in the ledger WASM:

```
Error: Unexpected error executing scoped transaction '<unnamed>': RuntimeError: unreachable
  [cause]: RuntimeError: unreachable
      at wasm://wasm/027d9816:wasm-function[4493]:0x423fe8
      at wasm://wasm/027d9816:wasm-function[11350]:0x5cbbd7
      at wasm://wasm/027d9816:wasm-function[1468]:0x2d291d   ← MerkleTree recursive (x7)
      ...
```

The root cause is in Rust: `apply_output` calls `MerkleTree::collapse(first_free, first_free)`
when the whitelist is `None`, hitting an `unreachable!()` at `merkle_tree.rs:844` on non-empty
Merkle trees from the indexer.

Contracts with only public state (e.g., a simple counter) are **not** affected because they
produce no zswap outputs.

## Prerequisites

- Node.js >= 20.6
- [Compact compiler](https://docs.midnight.network) v0.28.0 (set `$COMPACTC` to its path)
- A funded wallet seed with tDUST for transaction fees
- A running Midnight network (local devnet or preview)

## Setup

```sh
npm install
COMPACTC=~/compactc_v0.28.0/compactc npm run compile
```

Copy `.env.example` to `.env` and fill in your config:

```
NETWORK_ID=preview
NODE_WS_URL=wss://rpc.preview.midnight.network
PROOF_SERVER_URL=https://lace-proof-pub.preview.midnight.network
INDEXER_URL=https://indexer.preview.midnight.network/api/v3/graphql
INDEXER_WS_URL=wss://indexer.preview.midnight.network/api/v3/graphql/ws
WALLET_SEED=<64-char hex>
```

For local devnet:

```
NETWORK_ID=undeployed
NODE_WS_URL=ws://localhost:9944
PROOF_SERVER_URL=http://localhost:6300
INDEXER_URL=http://localhost:8088/api/v3/graphql
INDEXER_WS_URL=ws://localhost:8088/api/v3/graphql/ws
WALLET_SEED=<64-char hex>
```

## Reproduce

```sh
npm run repro
```

The script deploys a minimal Compact contract (`mint.compact` — 20 lines, single
`mintShieldedToken` call), then calls `callTx.mint(100n)` which crashes.

## Workaround

Uncomment the `WORKAROUND` block at the top of `repro.ts`. This monkey-patches
`ZswapChainState.prototype.tryApply` to catch the WASM panic and return the
original state unchanged:

```ts
import { ZswapChainState } from '@midnight-ntwrk/ledger-v7';
const origTryApply = ZswapChainState.prototype.tryApply;
ZswapChainState.prototype.tryApply = function (...args: unknown[]) {
  try {
    return origTryApply.apply(this, args);
  } catch {
    return [this, new Map()];
  }
};
```

With the workaround enabled, the mint transaction succeeds.

## Affected versions

| Package | Version | Status |
|---|---|---|
| `@midnight-ntwrk/ledger-v7` | 7.0.0 | Crashes |
| `@midnight-ntwrk/ledger-v7` | 7.0.1 | Crashes |
| `@midnight-ntwrk/midnight-js-contracts` | 3.0.0 | Latest stable |

## Project structure

```
repro.ts              Entrypoint — deploy + mint (crashes)
mint.compact          Minimal Compact contract (mintShieldedToken only)
src/
  config.ts           .env loading
  contract.ts         CompiledContract setup
  wallet.ts           Key derivation + WalletProvider
  midnight.ts         MidnightProvider (PolkadotNodeClient wrapper)
  providers.ts        Assembles all MidnightProviders
```

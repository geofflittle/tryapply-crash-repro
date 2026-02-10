/**
 * Minimal reproduction of the tryApply WASM crash in @midnight-ntwrk/midnight-js-contracts@3.0.0.
 *
 * The bug: MergeUnsubmittedCallTxData calls ZswapChainState.tryApply() on a
 * collapsed Merkle tree from the indexer, which panics in WASM with
 * "RuntimeError: unreachable" when the transaction produces shielded outputs.
 *
 * Steps:
 *   1. COMPACTC=~/compactc_v0.28.0/compactc npm run compile
 *   2. Fill in .env (WALLET_SEED at minimum)
 *   3. npm install
 *   4. npm run repro
 *
 * Expected: WASM crash during callTx.mint()
 *
 * To verify the workaround fixes it, uncomment the WORKAROUND block below.
 */

// --- WORKAROUND (uncomment to verify the fix) ---
// import { ZswapChainState } from '@midnight-ntwrk/ledger-v7';
// const origTryApply = ZswapChainState.prototype.tryApply;
// ZswapChainState.prototype.tryApply = function (...args: unknown[]) {
//   try {
//     return origTryApply.apply(this, args);
//   } catch {
//     return [this, new Map()];
//   }
// };
// --- END WORKAROUND ---

import * as crypto from 'crypto';
import { deployContract, findDeployedContract } from '@midnight-ntwrk/midnight-js-contracts';
import { NETWORK_ID, NODE_WS_URL, PROOF_SERVER_URL, INDEXER_URL, INDEXER_WS_URL, WALLET_SEED } from './src/config.js';
import { compiledContract } from './src/contract.js';
import { createProviders } from './src/providers.js';

async function main() {
  console.log('Setting up providers...');
  const providers = await createProviders({
    networkId: NETWORK_ID,
    nodeWsUrl: NODE_WS_URL,
    proofServerUrl: PROOF_SERVER_URL,
    indexerUrl: INDEXER_URL,
    indexerWsUrl: INDEXER_WS_URL,
    walletSeed: WALLET_SEED,
  });

  // Deploy
  console.log('Deploying minimal mint contract...');
  const privateStateId = crypto.randomBytes(32).toString('hex');
  const deployed = await deployContract(providers, {
    compiledContract,
    args: [crypto.randomBytes(32), crypto.randomBytes(32)],
    privateStateId,
    initialPrivateState: {},
  });

  const contractAddress = deployed.deployTxData.public.contractAddress;
  console.log(`Deployed at: ${contractAddress}`);

  // Find via indexer + call mint (this crashes)
  console.log('Finding deployed contract via indexer...');
  const found = await findDeployedContract(providers, {
    compiledContract,
    contractAddress,
    privateStateId,
    initialPrivateState: {},
  });

  console.log('Calling callTx.mint(100) — this should crash with RuntimeError: unreachable...');
  const result = await found.callTx.mint(100n);

  // If we get here, the bug is fixed (or workaround is active)
  console.log('Mint succeeded (bug not reproduced):', result.public.txHash);
}

main().catch((err) => {
  console.error('\n=== CRASH ===');
  console.error(err);
  process.exit(1);
});

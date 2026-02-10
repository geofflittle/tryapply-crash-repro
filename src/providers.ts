import { httpClientProofProvider } from '@midnight-ntwrk/midnight-js-http-client-proof-provider';
import { indexerPublicDataProvider } from '@midnight-ntwrk/midnight-js-indexer-public-data-provider';
import { levelPrivateStateProvider } from '@midnight-ntwrk/midnight-js-level-private-state-provider';
import { NodeZkConfigProvider } from '@midnight-ntwrk/midnight-js-node-zk-config-provider';
import { setNetworkId } from '@midnight-ntwrk/midnight-js-network-id';
import type { MidnightProviders } from '@midnight-ntwrk/midnight-js-types';
import type { Contract } from '@midnight-ntwrk/compact-js';
import { createMidnightProvider } from './midnight.js';
import { createWallet, parseNetworkId } from './wallet.js';
import type { MintContract } from './contract.js';

export async function createProviders(opts: {
  networkId: string;
  nodeWsUrl: string;
  proofServerUrl: string;
  indexerUrl: string;
  indexerWsUrl: string;
  walletSeed: string;
}): Promise<MidnightProviders<Contract.ImpureCircuitId<MintContract>>> {
  setNetworkId(opts.networkId);

  const midnightProvider = await createMidnightProvider(opts.nodeWsUrl);

  const wallet = await createWallet(
    opts.walletSeed,
    parseNetworkId(opts.networkId),
    opts.nodeWsUrl,
    opts.proofServerUrl,
    opts.indexerUrl,
    opts.indexerWsUrl,
  );

  const privateStateProvider = levelPrivateStateProvider({
    midnightDbName: '.repro-private-state',
    privateStoragePasswordProvider: () => 'repro-password-ok',
  });

  const publicDataProvider = indexerPublicDataProvider(opts.indexerUrl, opts.indexerWsUrl);

  const zkConfigProvider = new NodeZkConfigProvider<Contract.ImpureCircuitId<MintContract>>(
    process.cwd() + '/out',
  );
  const proofProvider = httpClientProofProvider(opts.proofServerUrl, zkConfigProvider);

  return {
    midnightProvider,
    privateStateProvider,
    publicDataProvider,
    walletProvider: wallet.provider,
    proofProvider,
    zkConfigProvider,
  };
}

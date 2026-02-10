import {
  CoinPublicKey,
  DustParameters,
  DustSecretKey,
  EncPublicKey,
  FinalizedTransaction,
  ZswapSecretKeys,
} from '@midnight-ntwrk/ledger-v7';
import type { UnboundTransaction, WalletProvider } from '@midnight-ntwrk/midnight-js-types';
import { DustWallet } from '@midnight-ntwrk/wallet-sdk-dust-wallet';
import { WalletFacade } from '@midnight-ntwrk/wallet-sdk-facade';
import { HDWallet, Roles } from '@midnight-ntwrk/wallet-sdk-hd';
import { ShieldedWallet } from '@midnight-ntwrk/wallet-sdk-shielded';
import {
  createKeystore,
  UnshieldedWallet,
  InMemoryTransactionHistoryStorage,
  PublicKey,
} from '@midnight-ntwrk/wallet-sdk-unshielded-wallet';
import { NetworkId } from '@midnight-ntwrk/wallet-sdk-abstractions';

const DUST_PARAMS = new DustParameters(5_000_000_000n, 8_267n, 3n * 60n * 60n);

const NETWORK_ID_MAP: Record<string, NetworkId.NetworkId> = {
  undeployed: NetworkId.NetworkId.Undeployed,
  preview: NetworkId.NetworkId.Preview,
  testnet: NetworkId.NetworkId.TestNet,
  mainnet: NetworkId.NetworkId.MainNet,
};

export function parseNetworkId(id: string): NetworkId.NetworkId {
  const value = NETWORK_ID_MAP[id];
  if (!value) throw new Error(`Unknown NETWORK_ID: ${id}. Expected: ${Object.keys(NETWORK_ID_MAP).join(', ')}`);
  return value;
}

export function deriveKeys(seedHex: string, networkId: NetworkId.NetworkId) {
  const hdWallet = HDWallet.fromSeed(Buffer.from(seedHex, 'hex'));
  if (hdWallet.type !== 'seedOk') throw new Error('Bad seed');

  const result = hdWallet.hdWallet
    .selectAccount(0)
    .selectRoles([Roles.Zswap, Roles.NightExternal, Roles.Dust])
    .deriveKeysAt(0);
  if (result.type !== 'keysDerived') throw new Error('Key derivation failed');

  hdWallet.hdWallet.clear();
  return {
    zswap: ZswapSecretKeys.fromSeed(result.keys[Roles.Zswap]),
    dust: DustSecretKey.fromSeed(result.keys[Roles.Dust]),
    keystore: createKeystore(result.keys[Roles.NightExternal], networkId),
  };
}

export class SimpleWalletProvider implements WalletProvider {
  constructor(
    private wallet: WalletFacade,
    private zswap: ZswapSecretKeys,
    private dustKey: DustSecretKey,
  ) {}

  getCoinPublicKey(): CoinPublicKey {
    return this.zswap.coinPublicKey;
  }
  getEncryptionPublicKey(): EncPublicKey {
    return this.zswap.encryptionPublicKey;
  }

  async balanceTx(tx: UnboundTransaction, ttl?: Date): Promise<FinalizedTransaction> {
    const realTtl = ttl ?? new Date(Date.now() + 5 * 60 * 1000);
    const recipe = await this.wallet.balanceUnboundTransaction(
      tx,
      { shieldedSecretKeys: this.zswap, dustSecretKey: this.dustKey },
      { ttl: realTtl },
    );
    return await this.wallet.finalizeRecipe(recipe);
  }
}

export interface WalletContext {
  facade: WalletFacade;
  provider: SimpleWalletProvider;
}

export async function createWallet(
  seedHex: string,
  networkId: NetworkId.NetworkId,
  nodeWsUrl: string,
  proofServerUrl: string,
  indexerUrl: string,
  indexerWsUrl: string,
): Promise<WalletContext> {
  const keys = deriveKeys(seedHex, networkId);

  const walletConfig = {
    networkId,
    costParameters: { additionalFeeOverhead: 50_000_000_000_000n, feeBlocksMargin: 0 },
    relayURL: new URL(nodeWsUrl),
    provingServerUrl: new URL(proofServerUrl),
    indexerClientConnection: { indexerHttpUrl: indexerUrl, indexerWsUrl },
    indexerUrl: indexerWsUrl,
  };

  const shieldedWallet = ShieldedWallet(walletConfig).startWithSecretKeys(keys.zswap);
  const dustWallet = DustWallet(walletConfig).startWithSecretKey(keys.dust, DUST_PARAMS);
  const unshieldedWallet = UnshieldedWallet({
    ...walletConfig,
    txHistoryStorage: new InMemoryTransactionHistoryStorage(),
  }).startWithPublicKey(PublicKey.fromKeyStore(keys.keystore));

  const facade = new WalletFacade(shieldedWallet, unshieldedWallet, dustWallet);
  await facade.start(keys.zswap, keys.dust);
  await Promise.all([facade.shielded.waitForSyncedState(), facade.dust.waitForSyncedState()]);

  const provider = new SimpleWalletProvider(facade, keys.zswap, keys.dust);
  return { facade, provider };
}

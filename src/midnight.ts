import { FinalizedTransaction } from '@midnight-ntwrk/ledger-v7';
import type { MidnightProvider } from '@midnight-ntwrk/midnight-js-types';
import { DEFAULT_CONFIG, PolkadotNodeClient } from '@midnight-ntwrk/wallet-sdk-node-client';

export class SimpleMidnightProvider implements MidnightProvider {
  constructor(private api: PolkadotNodeClient) {}

  async submitTx(tx: FinalizedTransaction): Promise<string> {
    await this.api.sendMidnightTransactionAndWait(tx.serialize(), 'Finalized');
    const id = tx.identifiers().at(-1);
    if (!id) throw new Error('No tx id');
    return id;
  }
}

export async function createMidnightProvider(nodeWsUrl: string): Promise<SimpleMidnightProvider> {
  const client = await PolkadotNodeClient.init({ nodeURL: new URL(nodeWsUrl), ...DEFAULT_CONFIG });
  return new SimpleMidnightProvider(client);
}

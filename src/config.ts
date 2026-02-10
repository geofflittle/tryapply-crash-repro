function env(key: string): string {
  const v = process.env[key];
  if (!v) throw new Error(`Missing ${key} in .env`);
  return v;
}

export const NODE_WS_URL = env('NODE_WS_URL');
export const PROOF_SERVER_URL = env('PROOF_SERVER_URL');
export const INDEXER_URL = env('INDEXER_URL');
export const INDEXER_WS_URL = env('INDEXER_WS_URL');
export const WALLET_SEED = env('WALLET_SEED');
export const NETWORK_ID = env('NETWORK_ID');

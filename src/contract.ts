import { CompiledContract } from '@midnight-ntwrk/compact-js';
import { Contract } from '../out/contract/index.js';

export type MintContract = Contract;

export const compiledContract = CompiledContract.make<MintContract>('Mint', Contract).pipe(
  CompiledContract.withVacantWitnesses,
  CompiledContract.withCompiledFileAssets('./out'),
);

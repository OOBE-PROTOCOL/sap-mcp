/**
 * SNS Stage 1 acceptance smoke — validates the SAP SDK 1.0.4 published dist.
 *
 * Run: pnpm exec tsx scripts/sns-stage1-smoke.ts
 * Read-only: one availability RPC call, no signing, disposable wallet.
 * Checks: (1) `client.sns` accessor absence in the published dist (build
 * drift), (2) deterministic PDA derivation, (3) real availability + resolve
 * on mainnet via the explicitly-built SnsModule (the sap-mcp pattern).
 */
import { Connection, Keypair } from '@solana/web3.js';
import { AnchorProvider, Wallet } from '@coral-xyz/anchor';
import { SapClient } from '@oobe-protocol-labs/synapse-sap-sdk';
import { SnsModule } from '@oobe-protocol-labs/synapse-sap-sdk/modules/sns';

async function main(): Promise<void> {
  const rpc = process.env.SNS_SMOKE_RPC ?? 'https://api.mainnet-beta.solana.com';
  const connection = new Connection(rpc, 'confirmed');
  const provider = new AnchorProvider(connection, new Wallet(Keypair.generate()), {});
  const client = SapClient.from(provider);
  const sns = new SnsModule({ connection, sapProgramId: client.programId });

  // 1) Published-dist drift evidence: the v1.0.4 source ships `get sns()`,
  //    the npm dist does not — sap-mcp builds the module explicitly instead.
  const accessor = (client as unknown as Record<string, unknown>).sns;
  console.log('client.sns accessor in published 1.0.4:', accessor === undefined ? 'ABSENT (dist drift)' : 'present');

  // 2) Deterministic, no-RPC derivation.
  const random = `sap-smoke-${Date.now().toString(36)}`;
  const full = `${random}.sns`;
  const pda = sns.getDomainPda(full);
  console.log('getDomainPda (no RPC):', pda.toBase58());

  // 3) Real mainnet availability (PDA absence) and resolution.
  const available = await sns.checkAvailability(full);
  console.log('checkAvailability(', full, '):', available);
  const owner = await sns.resolve(full);
  console.log('resolve(', full, '):', owner === null ? 'null (expected)' : owner.toBase58());

  // 4) Legacy .sol must keep failing closed at the protocol level.
  const legacy = await sns.checkAvailability('bonfida.sol').then(
    (v) => `available=${String(v)}`,
    (e: Error) => `rejected: ${e.message.slice(0, 80)}`,
  );
  console.log('legacy .sol input:', legacy);

  const ok = available === true && owner === null;
  console.log(ok ? 'SMOKE OK — SNS Stage 1 runtime works with the published 1.0.4' : 'SMOKE MISMATCH — investigate before release');
  process.exitCode = ok ? 0 : 1;
}

void main().catch((error: Error) => {
  console.error('SMOKE FAILED:', error.message);
  process.exitCode = 1;
});

// Node test: REAL Stellar testnet payment for AgentPay.
// Fresh payer keypair -> fund via friendbot -> pay 0.5 XLM to the agent
// wallet -> confirm on Horizon testnet -> write scripts/test-payment-result.json
import StellarSdk from '@stellar/stellar-sdk';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HORIZON_URL = 'https://horizon-testnet.stellar.org';
const FRIENDBOT_URL = 'https://friendbot.stellar.org/';
const AGENT_ADDRESS = 'GCZTGCHHEOTT6ZUNVILFVPS5DPIG3PPIHFX52MRQSSH2WJ4SYTATNNIM';
const PRICE_XLM = '0.5';
const MEMO_TEXT = 'AgentPay demo';

const __dirname = dirname(fileURLToPath(import.meta.url));

async function main() {
  const server = new StellarSdk.Horizon.Server(HORIZON_URL);

  // 1. Fresh payer keypair
  const payer = StellarSdk.Keypair.random();
  console.log('Payer:', payer.publicKey());

  // 2. Fund via friendbot
  const fundRes = await fetch(`${FRIENDBOT_URL}?addr=${encodeURIComponent(payer.publicKey())}`);
  if (!fundRes.ok) throw new Error(`Friendbot failed: HTTP ${fundRes.status}`);
  const fundData = await fundRes.json();
  if (!fundData.successful) throw new Error('Friendbot did not fund the payer account');
  console.log('Payer funded via friendbot.');

  // 3. Build, sign and submit the payment
  const payerAccount = await server.loadAccount(payer.publicKey());
  const tx = new StellarSdk.TransactionBuilder(payerAccount, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: StellarSdk.Networks.TESTNET,
  })
    .addOperation(StellarSdk.Operation.payment({
      destination: AGENT_ADDRESS,
      asset: StellarSdk.Asset.native(),
      amount: PRICE_XLM,
    }))
    .addMemo(StellarSdk.Memo.text(MEMO_TEXT))
    .setTimeout(60)
    .build();
  tx.sign(payer);

  const result = await server.submitTransaction(tx);
  const hash = result.hash;
  console.log('Transaction hash:', hash);

  // 4. Confirm on Horizon testnet
  const confirmed = await server.transactions().transaction(hash).call();
  if (!confirmed || confirmed.hash !== hash || !confirmed.successful) {
    throw new Error('Transaction not confirmed as successful on Horizon testnet');
  }
  console.log('Confirmed on Horizon testnet. Successful:', confirmed.successful);

  const out = {
    hash,
    payer: payer.publicKey(),
    agent: AGENT_ADDRESS,
    explorerUrl: `https://stellar.expert/explorer/testnet/tx/${hash}`,
    timestamp: new Date().toISOString(),
  };
  const outPath = join(__dirname, 'test-payment-result.json');
  writeFileSync(outPath, JSON.stringify(out, null, 2) + '\n');
  console.log('Wrote', outPath);
  console.log('Explorer:', out.explorerUrl);
  console.log('TEST PASSED');
}

main().catch((err) => {
  console.error('TEST FAILED:', err && err.message ? err.message : err);
  process.exit(1);
});

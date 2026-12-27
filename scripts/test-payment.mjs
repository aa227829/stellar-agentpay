// Node test: REAL Stellar testnet payment for AgentPay.
// Fresh payer keypair -> fund via friendbot -> pay 0.5 XLM to the agent
// wallet with the request hash in the memo -> confirm on Horizon testnet
// -> verify the memo on-chain -> write scripts/test-payment-result.json
//
// The memo binds the payment to one request: SHA-256 of
// (service + "\n" + nonce + "\n" + text), first 12 hex chars, as
// "AgentPay:<hash>". The nonce is 8 fresh random bytes per payment, so
// the same text paid twice gets a different hash (anti-replay) and a
// short text cannot be dictionary-reversed. Stellar text memos hold at
// most 28 bytes; 9 + 12 = 21 bytes.
import StellarSdk from '@stellar/stellar-sdk';
import { createHash, randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HORIZON_URL = 'https://horizon-testnet.stellar.org';
const FRIENDBOT_URL = 'https://friendbot.stellar.org/';
const AGENT_ADDRESS = 'GCZTGCHHEOTT6ZUNVILFVPS5DPIG3PPIHFX52MRQSSH2WJ4SYTATNNIM';
const PRICE_XLM = '0.5';

// The request this test payment pays for (same shape as the browser demo).
const TEST_SERVICE = 'summary';
const TEST_TEXT = 'AgentPay test payment: the quick brown fox jumps over the lazy dog. ' +
  'Stellar lets agents pay each other per use, with the payment itself as the receipt.';
const NONCE = randomBytes(8).toString('hex');
const REQUEST_HASH = createHash('sha256')
  .update(TEST_SERVICE + '\n' + NONCE + '\n' + TEST_TEXT)
  .digest('hex')
  .slice(0, 12);
const MEMO_TEXT = 'AgentPay:' + REQUEST_HASH;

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

  // 5. Verify the request-hash memo actually landed on-chain.
  const memoOnChain = confirmed.memo;
  const memoVerified = memoOnChain === MEMO_TEXT;
  console.log('Memo on-chain:', JSON.stringify(memoOnChain));
  console.log('Memo expected:', JSON.stringify(MEMO_TEXT));
  if (!memoVerified) {
    throw new Error(`Memo mismatch: on-chain ${JSON.stringify(memoOnChain)} != expected ${JSON.stringify(MEMO_TEXT)}`);
  }
  console.log('Memo verified: request hash is on-chain.');

  const out = {
    hash,
    payer: payer.publicKey(),
    agent: AGENT_ADDRESS,
    service: TEST_SERVICE,
    nonce: NONCE,
    requestHash: REQUEST_HASH,
    memo: MEMO_TEXT,
    memoVerified,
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

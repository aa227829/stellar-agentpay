# AGENTS.md — AgentPay on Stellar

## Run the demo

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

Alternative: `npx serve .`

No build step, no backend, no API keys.

## Test the payment flow

```bash
node scripts/test-payment.mjs
```

Creates a fresh payer keypair, funds it via friendbot, pays 0.5 XLM to the
agent wallet on Stellar testnet with the request hash in the memo
(`AgentPay:<12 hex chars>`), confirms the transaction on Horizon, verifies
the memo on-chain, and writes the result to `scripts/test-payment-result.json`.

## Where the Stellar logic lives

- `stellar.js` — all Stellar integration: Horizon testnet client, agent wallet
  address, `payForService` payment flow, on-chain confirmation.
- `scripts/test-payment.mjs` — Node test for a real testnet payment.
- `app.js` — demo UI logic; calls into `stellar.js` for payments.

## Rules

- Testnet only. Never point anything at mainnet.
- Never commit a secret key. The agent wallet secret lives outside the repo
  (mode 600) and must never be written into any file here.
- `.gitignore` covers `node_modules/` and `*keypair*` / `*secret*` files.

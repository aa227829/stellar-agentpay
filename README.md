# AgentPay on Stellar

**Pay per use, not per month.** No sign-up, no subscription: an AI agent
sells a tiny paid text service and charges for it in XLM. Each payment is
verifiable on-chain — a public receipt anyone can check — and the same flow
lets agents pay each other automatically, settling without a middleman.

AgentPay is a demo of Stellar's 2026 "agents got wallets" theme: an autonomous
agent that offers a service, takes payment on-chain, and delivers the result
after the payment confirms. It uses Stellar's x402-style pay-per-use flow
with micropayments (MPP) — no sign-up, no subscriptions, just 0.5 XLM per
summary.

Built for **Stellar Hacks: Full Orbit** on DoraHacks (deadline Dec 29, 2026).

## Who is it for?

- **Developers** exploring agent-to-agent payments on Stellar.
- **Hackathon judges** who want a working demo, not a slide deck.
- Anyone curious how an AI agent can earn its own money on-chain.

## How it works

1. **Pick a service** — the agent offers a text summarizer: paste any text and
   get a short summary.
2. **Pay 0.5 XLM** — the demo wallet pays the agent on the Stellar testnet.
   The payment is a real on-chain transaction. Before paying, a fresh
   random nonce is generated and the request (service + nonce + text) is
   fingerprinted with SHA-256; the first 12 hex characters go into the
   transaction memo as `AgentPay:<hash>` — so the payment is bound to this
   one request. The nonce is shown on the page and in the result card:
   the same text paid twice gets a different hash, and a short text
   cannot be reversed from the hash by dictionary.
3. **Get the summary** — once the payment is confirmed on-chain, the agent
   delivers the summary in the browser. The result card shows the request
   hash next to the transaction hash, so anyone can check they match.

The whole loop — paste, pay, confirm, result — is designed to finish in
about a minute, with per-step timing shown on the page.

## Why pay per use: the cost math

| Item | Value |
| --- | --- |
| Price per use | 0.5 XLM — no sign-up, no subscription, no monthly fee |
| Network fee | 100 stroops = 0.00001 XLM per transaction — about 0.002% of the payment |
| In dollars (mainnet reference) | 0.5 XLM ≈ $0.057 at $0.114878 / XLM (CoinGecko, Dec 27, 2026) |
| vs. a subscription | A $10/month plan buys ~175 single uses at that price — and you only pay for what you use |

Testnet XLM has no real value — the dollar figures are a mainnet-price
reference only, so you can judge the economics. On testnet, every payment
here costs play money.

## How the money moves

```text
Your browser ──▶ Temporary payer key ──▶ Stellar testnet ──▶ Agent wallet ──▶ Local demo agent
(paste text,    (generated locally in     (0.5 XLM payment,      (receives           (delivers the
 pick a service)  the browser, never       request hash in memo)   0.5 XLM)            result)
                  uploaded)
```

**Security:** your payer key is generated in your browser and never leaves
it. The agent only receives payments — no server holds your funds or your
keys.

## If something goes wrong

- **Payment never sent** (network error before submission) — nothing was
  charged. Just try again.
- **Payment sent but not confirmed** (confirmation timed out) — it may still
  land on the ledger. Check the transaction on the explorer first; a retry
  creates a new payment with a new request hash and nonce.
- **Testnet faucet failed** (friendbot rate-limited) — no payment was sent.
  Wait a moment and try again.
- **Paid and confirmed, but no result** (the agent failed after
  confirmation) — your payment is on-chain and verifiable via the explorer
  link shown on the page. Retry the agent for free from the page — no new
  payment is needed. This demo has no server and no escrow, so there is no
  automatic refund; refunds and escrow are part of the mainnet roadmap.

## Testnet boundaries & mainnet roadmap

**Demo boundaries:** Stellar testnet only — play XLM, no real value. The
demo agent is a local extractive summarizer running in your browser, not a
hosted LLM. Payer keys are throwaway, generated fresh for every payment.

**Roadmap to mainnet:** real XLM payments at the same 0.5 XLM price point;
agent key custody (hosted signer or multisig) so the agent can hold funds
safely; a standard x402 pay-per-use endpoint so any agent can call it and
settle automatically.

## Run it

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000> in your browser.

Alternative:

```bash
npx serve .
```

No build step, no backend, no API keys.

## Stellar testnet details

| Item | Value |
| --- | --- |
| Network | Stellar Testnet |
| Agent wallet | `GCZTGCHHEOTT6ZUNVILFVPS5DPIG3PPIHFX52MRQSSH2WJ4SYTATNNIM` |
| Price per summary | 0.5 XLM |
| Horizon API | <https://horizon-testnet.stellar.org> |

## Verified testnet transactions

All payments below are real, confirmed transactions on the Stellar testnet.

**Payment #1** — 0.5 XLM to the agent wallet (ledger 6453385)

- Hash: `2282d8148d9630211902e624dd9eeac819df3b088684d8278fa0c78570749f10`
- Explorer: <https://stellar.expert/explorer/testnet/tx/2282d8148d9630211902e624dd9eeac819df3b088684d8278fa0c78570749f10>

**Payment #2** — 0.5 XLM to the agent wallet (ledger 6453395), proving the flow
is repeatable, not a one-off

- Hash: `b3043ddd44a79aa6b149c142c3dc7c71a8ae24e9e8d25d08b0924a4eb47d0767`
- Explorer: <https://stellar.expert/explorer/testnet/tx/b3043ddd44a79aa6b149c142c3dc7c71a8ae24e9e8d25d08b0924a4eb47d0767>

**Payment #3** — 0.5 XLM to the agent wallet (ledger 6463572), first payment
with the request hash bound in the memo

- Hash: `0134037d65df6ab60237ce70a83edf8dc8bfd6c64261989a6d7b31db382b49a8`
- Explorer: <https://stellar.expert/explorer/testnet/tx/0134037d65df6ab60237ce70a83edf8dc8bfd6c64261989a6d7b31db382b49a8>
- Memo on-chain: `AgentPay:36da8dfbb688` (SHA-256 of `summary` + the test
  request text, first 12 hex chars) — verified against Horizon after
  confirmation.

**Payment #4** — 0.5 XLM to the agent wallet (ledger 6463690), first payment
with a fresh random nonce mixed into the request hash

- Hash: `3424555e330e49f344a576f0e88e26d67c6fab393ae33ff8775aebaadd2a843f`
- Explorer: <https://stellar.expert/explorer/testnet/tx/3424555e330e49f344a576f0e88e26d67c6fab393ae33ff8775aebaadd2a843f>
- Memo on-chain: `AgentPay:83e34656ac1b` (SHA-256 of `summary` + nonce
  `296ca05787b1c09c` + the test request text, first 12 hex chars) —
  verified against Horizon after confirmation.

**Agent wallet funding** — 10,000 testnet XLM via friendbot (ledger 6453370)

- Hash: `b12b162846f7741219889f039d6b17c448b79eb41113a03638e24123d3fca236`
- Explorer: <https://stellar.expert/explorer/testnet/tx/b12b162846f7741219889f039d6b17c448b79eb41113a03638e24123d3fca236>

You can re-run the payment test yourself:

```bash
node scripts/test-payment.mjs
```

It creates a fresh payer, funds it via friendbot, pays 0.5 XLM to the agent
with the request hash in the memo (`AgentPay:<12 hex chars>`, mixed with a
fresh random nonce), verifies the memo on-chain via Horizon, and writes the
result to `scripts/test-payment-result.json`.

## What was built during the hackathon

- `index.html` / `style.css` / `app.js` — single-page demo UI: service picker,
  pay flow, request-hash binding, per-step timing, cost math, architecture
  diagram, failure paths, and recent payments list.
- `stellar.js` — Stellar testnet integration (SDK via CDN): agent wallet,
  payment submission with the request hash in the memo, on-chain
  confirmation, and classified payment errors (faucet / not-sent /
  unconfirmed).
- `scripts/test-payment.mjs` — Node test that performs a real testnet payment,
  verifies the memo on-chain, and writes the result to JSON.

## Notes

- **Testnet only.** No real funds are involved anywhere in this demo.
- **The demo agent runs locally in the browser.** The summarizer is a
  client-side agent — there is no external API and no API key to configure.
- The agent wallet's secret key is never stored in this repository.
- **Security:** your payer key is generated in your browser and never leaves
  it. The agent only receives payments — no server holds your funds or your
  keys.

## License

MIT — see [LICENSE](LICENSE).

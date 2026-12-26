# AgentPay on Stellar

**An AI agent that sells a tiny paid text service and charges for it in XLM.**

AgentPay is a demo of Stellar's 2026 "agents got wallets" theme: an autonomous
agent that offers a service, takes payment on-chain, and only then delivers the
result. It uses Stellar's x402-style pay-per-use flow with micropayments (MPP)
— no accounts, no subscriptions, just 0.5 XLM per summary.

Built for **Stellar Hacks: Full Orbit** on DoraHacks (deadline Dec 29, 2026).

## Who is it for?

- **Developers** exploring agent-to-agent payments on Stellar.
- **Hackathon judges** who want a working demo, not a slide deck.
- Anyone curious how an AI agent can earn its own money on-chain.

## How it works

1. **Pick a service** — the agent offers a text summarizer: paste any text and
   get a short summary.
2. **Pay 0.5 XLM** — the demo wallet pays the agent on the Stellar testnet.
   The payment is a real on-chain transaction.
3. **Get the summary** — once the payment is confirmed on-chain, the agent
   delivers the summary in the browser.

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

**Agent wallet funding** — 10,000 testnet XLM via friendbot (ledger 6453370)

- Hash: `b12b162846f7741219889f039d6b17c448b79eb41113a03638e24123d3fca236`
- Explorer: <https://stellar.expert/explorer/testnet/tx/b12b162846f7741219889f039d6b17c448b79eb41113a03638e24123d3fca236>

You can re-run the payment test yourself:

```bash
node scripts/test-payment.mjs
```

It creates a fresh payer, funds it via friendbot, pays 0.5 XLM to the agent,
and writes the result to `scripts/test-payment-result.json`.

## What was built during the hackathon

- `index.html` / `style.css` / `app.js` — single-page demo UI: service picker,
  pay flow, and recent payments list.
- `stellar.js` — Stellar testnet integration (SDK via CDN): agent wallet,
  payment submission, and on-chain confirmation.
- `scripts/test-payment.mjs` — Node test that performs a real testnet payment
  and verifies it on Horizon.

## Notes

- **Testnet only.** No real funds are involved anywhere in this demo.
- **The demo agent runs locally in the browser.** The summarizer is a
  client-side agent — there is no external API and no API key to configure.
- The agent wallet's secret key is never stored in this repository.

## License

MIT — see [LICENSE](LICENSE).

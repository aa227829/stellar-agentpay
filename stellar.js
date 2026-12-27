// AgentPay on Stellar — browser integration (TESTNET ONLY, no real funds).
// Dynamically loads the Stellar SDK (UMD build) from jsDelivr and exposes
// window.AgentPayStellar for the demo frontend.
//
// Interface (frozen — the frontend depends on it):
//   window.AgentPayStellar.AGENT_ADDRESS  (string)
//   window.AgentPayStellar.PRICE_XLM      ("0.5")
//   window.AgentPayStellar.ready          (Promise, resolves when SDK loaded)
//   window.AgentPayStellar.getAgentBalance() -> Promise<string>
//   window.AgentPayStellar.payForService(requestHash) -> Promise<{hash, payer, explorerUrl, requestHash}>
//     requestHash: 12 hex chars fingerprinting (service + fresh random
//     nonce + text). It goes into the transaction memo as
//     "AgentPay:<hash>" so the payment is bound to one request: the nonce
//     is fresh for every payment, so the same text paid twice gets a
//     different hash (anti-replay), and a short text cannot be
//     dictionary-reversed, because the nonce is unknown to anyone but
//     the payer. The caller generates the nonce and the hash; this module
//     only writes the hash into the memo.
//     Omitted -> legacy memo "AgentPay demo" (backwards compatibility for
//     any caller that does not pass a hash; the UI always passes one).
//   window.AgentPayStellar.getRecentPayments(limit) -> Promise<Array<{hash, from, amount, time}>>
//
// Errors from payForService() carry a .code so the UI can explain what
// actually happened:
//   FRIENDBOT    — the testnet faucet failed (usually rate-limited); nothing
//                   was sent, nothing was charged.
//   NOT_SENT     — the transaction never reached the network (e.g. bad
//                   sequence, network error); nothing was charged.
//   UNCONFIRMED  — submitted but confirmation timed out; the payment may
//                   still land. The error carries .txHash so the UI can
//                   link to the explorer for the user to check.
(function () {
  'use strict';

  var HORIZON_URL = 'https://horizon-testnet.stellar.org';
  var FRIENDBOT_URL = 'https://friendbot.stellar.org/';
  var SDK_URL = 'https://cdn.jsdelivr.net/npm/@stellar/stellar-sdk@13/dist/stellar-sdk.min.js';
  var EXPLORER_TX = 'https://stellar.expert/explorer/testnet/tx/';

  // Agent wallet (testnet). Receives payments only — its secret key is never
  // stored in this repo or used by this app.
  var AGENT_ADDRESS = 'GCZTGCHHEOTT6ZUNVILFVPS5DPIG3PPIHFX52MRQSSH2WJ4SYTATNNIM';
  var PRICE_XLM = '0.5';
  var MEMO_PREFIX = 'AgentPay:';
  var MEMO_LEGACY = 'AgentPay demo';

  function loadSdk() {
    return new Promise(function (resolve, reject) {
      if (typeof window !== 'undefined' && window.StellarSdk) {
        resolve(window.StellarSdk);
        return;
      }
      var script = document.createElement('script');
      script.src = SDK_URL;
      script.async = true;
      script.onload = function () {
        if (window.StellarSdk) {
          resolve(window.StellarSdk);
        } else {
          reject(new Error('Stellar SDK loaded but window.StellarSdk is missing.'));
        }
      };
      script.onerror = function () {
        reject(new Error('Failed to load the Stellar SDK from ' + SDK_URL));
      };
      document.head.appendChild(script);
    });
  }

  var ready = loadSdk();

  function horizon() {
    return new window.StellarSdk.Horizon.Server(HORIZON_URL);
  }

  function fundViaFriendbot(publicKey) {
    return fetch(FRIENDBOT_URL + '?addr=' + encodeURIComponent(publicKey))
      .then(function (res) {
        if (!res.ok) {
          throw new Error('Friendbot funding failed (HTTP ' + res.status + '). The testnet faucet may be rate-limited — please try again in a moment.');
        }
        return res.json();
      })
      .then(function (data) {
        if (!data || !data.successful) {
          throw new Error('Friendbot did not fund the account. Please try again in a moment.');
        }
        return data;
      });
  }

  function getAgentBalance() {
    return ready
      .then(function () {
        return horizon().loadAccount(AGENT_ADDRESS);
      })
      .then(function (account) {
        var native = account.balances.find(function (b) { return b.asset_type === 'native'; });
        return native ? native.balance : '0';
      })
      .catch(function () {
        return '—';
      });
  }

  function payError(code, message, txHash) {
    var err = new Error(message);
    err.code = code;
    if (txHash) err.txHash = txHash;
    return err;
  }

  function payForService(requestHash) {
    // Stellar text memos hold at most 28 bytes. "AgentPay:" (9) + 12 hex
    // chars = 21 bytes, safely inside the limit.
    var memoText = requestHash ? MEMO_PREFIX + requestHash : MEMO_LEGACY;
    return ready.then(function () {
      var StellarSdk = window.StellarSdk;
      // Fresh throwaway payer keypair, generated in-browser for this demo.
      // It never leaves this device — the agent only receives payments.
      var payer = StellarSdk.Keypair.random();
      var server = horizon();
      return fundViaFriendbot(payer.publicKey())
        .catch(function (err) {
          throw payError('FRIENDBOT', err && err.message ? err.message : 'Friendbot funding failed.');
        })
        .then(function () { return server.loadAccount(payer.publicKey()); })
        .then(function (payerAccount) {
          var tx = new StellarSdk.TransactionBuilder(payerAccount, {
            fee: StellarSdk.BASE_FEE,
            networkPassphrase: StellarSdk.Networks.TESTNET,
          })
            .addOperation(StellarSdk.Operation.payment({
              destination: AGENT_ADDRESS,
              asset: StellarSdk.Asset.native(),
              amount: PRICE_XLM,
            }))
            .addMemo(StellarSdk.Memo.text(memoText))
            .setTimeout(60)
            .build();
          tx.sign(payer);
          // Hash is known before submission, so even a confirmation
          // timeout leaves the user with a link to check.
          var txHash = tx.hash().toString('hex');
          return server.submitTransaction(tx).then(
            function (result) {
              return {
                hash: result.hash,
                payer: payer.publicKey(),
                explorerUrl: EXPLORER_TX + result.hash,
                requestHash: requestHash || null,
                memo: memoText,
              };
            },
            function (err) {
              var detail = '';
              if (err && err.response && err.response.data && err.response.data.extras) {
                detail = ' (' + (err.response.data.extras.result_codes || '') + ')';
              } else if (err && err.message) {
                detail = ': ' + err.message;
              }
              var msg = (err && err.message) || '';
              if (/timeout/i.test(msg)) {
                throw payError('UNCONFIRMED',
                  'Payment submitted but confirmation timed out' + detail + '.', txHash);
              }
              throw payError('NOT_SENT', 'Payment failed' + detail + '.', txHash);
            }
          );
        });
    });
  }

  function getRecentPayments(limit) {
    var n = limit || 10;
    return ready
      .then(function () {
        return horizon()
          .payments()
          .forAccount(AGENT_ADDRESS)
          .order('desc')
          .limit(n)
          .call();
      })
      .then(function (page) {
        return page.records
          .filter(function (r) { return r.type === 'payment'; })
          .map(function (r) {
            return {
              hash: r.transaction_hash,
              from: r.from,
              amount: r.amount,
              time: r.created_at,
            };
          });
      })
      .catch(function () {
        return [];
      });
  }

  window.AgentPayStellar = {
    AGENT_ADDRESS: AGENT_ADDRESS,
    PRICE_XLM: PRICE_XLM,
    ready: ready,
    getAgentBalance: getAgentBalance,
    payForService: payForService,
    getRecentPayments: getRecentPayments,
  };
})();

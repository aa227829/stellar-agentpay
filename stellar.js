// AgentPay on Stellar — browser integration (TESTNET ONLY, no real funds).
// Dynamically loads the Stellar SDK (UMD build) from jsDelivr and exposes
// window.AgentPayStellar for the demo frontend.
//
// Interface (frozen — the frontend depends on it):
//   window.AgentPayStellar.AGENT_ADDRESS  (string)
//   window.AgentPayStellar.PRICE_XLM      ("0.5")
//   window.AgentPayStellar.ready          (Promise, resolves when SDK loaded)
//   window.AgentPayStellar.getAgentBalance() -> Promise<string>
//   window.AgentPayStellar.payForService() -> Promise<{hash, payer, explorerUrl}>
//   window.AgentPayStellar.getRecentPayments(limit) -> Promise<Array<{hash, from, amount, time}>>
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
  var MEMO_TEXT = 'AgentPay demo';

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

  function payForService() {
    return ready.then(function () {
      var StellarSdk = window.StellarSdk;
      // Fresh throwaway payer keypair, generated in-browser for this demo.
      var payer = StellarSdk.Keypair.random();
      var server = horizon();
      return fundViaFriendbot(payer.publicKey())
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
            .addMemo(StellarSdk.Memo.text(MEMO_TEXT))
            .setTimeout(60)
            .build();
          tx.sign(payer);
          return server.submitTransaction(tx);
        })
        .then(function (result) {
          var hash = result.hash;
          return {
            hash: hash,
            payer: payer.publicKey(),
            explorerUrl: EXPLORER_TX + hash,
          };
        })
        .catch(function (err) {
          var detail = '';
          if (err && err.response && err.response.data && err.response.data.extras) {
            detail = ' (' + (err.response.data.extras.result_codes || '') + ')';
          } else if (err && err.message) {
            detail = ': ' + err.message;
          }
          throw new Error('Payment failed' + detail + '. Please try again.');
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

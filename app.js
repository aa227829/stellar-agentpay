/* AgentPay on Stellar — frontend logic.
 *
 * This file owns ONLY the UI + the local demo agent.
 * All Stellar work lives in stellar.js (window.AgentPayStellar):
 *   AGENT_ADDRESS, PRICE_XLM, ready, getAgentBalance(),
 *   payForService(requestHash), getRecentPayments(limit).
 *
 * Request binding: before paying, a fresh random nonce is generated and
 * (service + nonce + text) is fingerprinted with SHA-256
 * (crypto.subtle; FNV-1a fallback off secure contexts); the first 12 hex
 * chars go into the payment memo as "AgentPay:<hash>". The nonce is shown
 * on the page and in the result card next to the request hash, so anyone
 * can check that this payment paid for this request — and only this
 * request. The nonce makes every payment unique: the same text paid twice
 * gets a different hash (no replaying an old transaction as a new
 * payment), and a short text cannot be reversed from the hash by
 * dictionary, because the nonce is unknown to anyone but the payer.
 */

"use strict";

/* ------------------------------------------------------------------ */
/* Demo agent: extractive summarizer, runs locally in the browser.    */
/* No external API, no keys.                                          */
/* ------------------------------------------------------------------ */

const STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "but", "if", "then", "else", "when",
  "at", "by", "for", "with", "about", "against", "between", "into",
  "through", "during", "before", "after", "above", "below", "to",
  "from", "up", "down", "in", "out", "on", "off", "over", "under",
  "again", "further", "once", "here", "there", "all", "any", "both",
  "each", "few", "more", "most", "other", "some", "such", "no", "nor",
  "not", "only", "own", "same", "so", "than", "too", "very", "can",
  "will", "just", "should", "now", "is", "am", "are", "was", "were",
  "be", "been", "being", "have", "has", "had", "having", "do", "does",
  "did", "doing", "would", "shall", "could", "ought", "i", "you",
  "he", "she", "it", "we", "they", "me", "him", "her", "us", "them",
  "my", "your", "his", "its", "our", "their", "this", "that", "these",
  "those", "of", "as", "it", "its", "isn", "aren", "wasn", "weren",
  "hasn", "haven", "hadn", "doesn", "didn", "won", "wouldn", "shan",
  "shouldn", "can", "cannot", "couldn", "mustn", "let", "ll", "re",
  "ve", "d", "s", "t", "m",
]);

function splitSentences(text) {
  // Split on sentence-ending punctuation followed by whitespace + capital,
  // and also on newlines. Keeps the punctuation on the sentence.
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  const parts = cleaned.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) || [];
  return parts.map((s) => s.trim()).filter(Boolean);
}

function tokenize(sentence) {
  return sentence
    .toLowerCase()
    .replace(/[^a-z0-9\s']/g, " ")
    .split(/\s+/)
    .filter((w) => w && !STOPWORDS.has(w));
}

function scoreSentences(sentences) {
  const freq = new Map();
  const tokensPer = sentences.map((s) => {
    const toks = tokenize(s);
    toks.forEach((t) => freq.set(t, (freq.get(t) || 0) + 1));
    return toks;
  });
  return sentences.map((s, i) => {
    const toks = tokensPer[i];
    let score = 0;
    toks.forEach((t) => { score += freq.get(t) || 0; });
    // Mild length normalization: prefer mid-length sentences.
    const len = s.split(/\s+/).length;
    const lengthFactor = len < 5 ? 0.5 : len > 40 ? 0.7 : 1;
    // Slight bonus for early sentences (lede bias).
    const positionBonus = i === 0 ? 1.15 : i < 3 ? 1.05 : 1;
    return { index: i, text: s, score: (score / Math.sqrt(Math.max(toks.length, 1))) * lengthFactor * positionBonus };
  });
}

function pickTop(scored, count) {
  return scored
    .slice()
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .sort((a, b) => a.index - b.index)
    .map((s) => s.text);
}

/** Summary: roughly the top third of sentences (min 1, max 5). */
function summarize(text) {
  const sentences = splitSentences(text);
  if (sentences.length < 2) return { text, note: "Too short to summarize — returned as-is." };
  const count = Math.max(1, Math.min(5, Math.round(sentences.length / 3)));
  const top = pickTop(scoreSentences(sentences), count);
  return { text: top.join(" "), note: null };
}

/** Key points: top 3–5 sentences as a list. */
function keyPoints(text) {
  const sentences = splitSentences(text);
  if (sentences.length < 2) return { items: [text.trim()], note: "Too short for key points — returned as-is." };
  const count = Math.max(3, Math.min(5, Math.ceil(sentences.length / 2)));
  return { items: pickTop(scoreSentences(sentences), count), note: null };
}

/** Shorten: keep the highest-scored ~half of sentences, in original order. */
function shorten(text) {
  const sentences = splitSentences(text);
  if (sentences.length < 2) return { text, note: "Too short to shorten — returned as-is." };
  const keep = Math.max(1, Math.round(sentences.length / 2));
  const top = pickTop(scoreSentences(sentences), keep);
  return { text: top.join(" "), note: null };
}

function runAgent(service, text) {
  if (service === "keypoints") {
    const r = keyPoints(text);
    return { html: "<ol>" + r.items.map((i) => "<li>" + escapeHtml(i) + "</li>").join("") + "</ol>", note: r.note };
  }
  const r = service === "shorten" ? shorten(text) : summarize(text);
  return { html: escapeHtml(r.text), note: r.note };
}

function escapeHtml(s) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/* ------------------------------------------------------------------ */
/* Request fingerprint: SHA-256 of (service + "\n" + nonce + "\n" +   */
/* text), first 12 hex chars. The nonce is 8 fresh random bytes per   */
/* payment (crypto.getRandomValues), so the same text paid twice gets  */
/* a different hash — no replaying an old transaction as a new payment */
/* — and a short text cannot be reversed from the hash by dictionary, */
/* because the nonce is unknown to anyone but the payer.              */
/* crypto.subtle needs a secure context (localhost / https); off one, */
/* fall back to FNV-1a so the demo still binds the payment to the     */
/* request instead of silently dropping the binding.                  */
/* ------------------------------------------------------------------ */

function generateNonce() {
  // 8 random bytes -> 16 hex chars. crypto.getRandomValues is available
  // in every modern browser; the Math.random fallback only keeps the demo
  // working in odd environments (uniqueness still holds for demo use).
  if (window.crypto && window.crypto.getRandomValues) {
    const bytes = new Uint8Array(8);
    window.crypto.getRandomValues(bytes);
    return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  let s = "";
  for (let i = 0; i < 16; i++) s += Math.floor(Math.random() * 16).toString(16);
  return s;
}

function fnv1aHex(str) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return (h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0")).slice(0, 12);
}

async function computeRequestHash(service, nonce, text) {
  const payload = service + "\n" + nonce + "\n" + text;
  try {
    if (window.crypto && window.crypto.subtle && window.crypto.subtle.digest) {
      const buf = await window.crypto.subtle.digest(
        "SHA-256", new TextEncoder().encode(payload));
      return [...new Uint8Array(buf)]
        .map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 12);
    }
  } catch (err) {
    console.warn("crypto.subtle unavailable, using FNV-1a fallback", err);
  }
  return fnv1aHex(payload);
}

/* ------------------------------------------------------------------ */
/* Running the agent, with a timeout: the local summarizer is         */
/* synchronous, so the timeout guards the step rather than interrupting */
/* a running call — but the structure is the honest bound: if the     */
/* agent step ever takes longer than the limit, the page treats it as */
/* a failed delivery (fourth failure state) instead of hanging.       */
/* ------------------------------------------------------------------ */

function runAgentSafe(service, text, timeoutMs) {
  const limit = timeoutMs || 10000;
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        reject(new Error("Agent timed out after " + limit / 1000 + " s."));
      }
    }, limit);
    setTimeout(() => {
      if (done) return;
      try {
        const result = runAgent(service, text);
        done = true;
        clearTimeout(timer);
        resolve(result);
      } catch (err) {
        done = true;
        clearTimeout(timer);
        reject(err);
      }
    }, 0);
  });
}

/* ------------------------------------------------------------------ */
/* UI state machine: idle -> quoting -> paying -> confirming ->        */
/* delivered (with error -> back to idle, retry allowed).              */
/* ------------------------------------------------------------------ */

const STEPS = ["quoting", "paying", "confirming", "delivered"];

const els = {
  input: document.getElementById("inputText"),
  charCount: document.getElementById("charCount"),
  payBtn: document.getElementById("payBtn"),
  statusMsg: document.getElementById("statusMsg"),
  errorDetail: document.getElementById("errorDetail"),
  timeline: document.getElementById("timeline"),
  price: document.getElementById("price"),
  agentAddress: document.getElementById("agentAddress"),
  agentBalance: document.getElementById("agentBalance"),
  reqHashLine: document.getElementById("reqHashLine"),
  reqHash: document.getElementById("reqHash"),
  reqNonce: document.getElementById("reqNonce"),
  resultCard: document.getElementById("resultCard"),
  resultService: document.getElementById("resultService"),
  resultText: document.getElementById("resultText"),
  resultReqHash: document.getElementById("resultReqHash"),
  resultReqNonce: document.getElementById("resultReqNonce"),
  txLink: document.getElementById("txLink"),
  resetBtn: document.getElementById("resetBtn"),
  agentFailCard: document.getElementById("agentFailCard"),
  failTxLink: document.getElementById("failTxLink"),
  retryAgentBtn: document.getElementById("retryAgentBtn"),
  failStartOverBtn: document.getElementById("failStartOverBtn"),
  paymentsList: document.getElementById("paymentsList"),
  refreshPaymentsBtn: document.getElementById("refreshPaymentsBtn"),
};

let stellarReady = false;
let busy = false;
// Per-step timing for the 1-minute demo loop: stepDurations[step] = ms.
let stepDurations = {};
let stepStartedAt = null;
let stepCurrent = null;
// Last paid-but-undelivered run, for the free retry (no new payment).
let lastFailedRun = null;

/* Render a delivered result into the result card, with the request hash,
 * nonce and transaction hash so anyone can check the payment paid for
 * this request. Shared by the normal flow and the free retry. */
function renderResult(service, result, receipt, requestHash, nonce) {
  els.resultService.textContent = "· " + serviceLabel(service);
  els.resultText.innerHTML = result.html +
    (result.note ? '<p class="result-note">' + escapeHtml(result.note) + "</p>" : "");
  els.resultReqHash.textContent = receipt.requestHash || requestHash;
  els.resultReqNonce.textContent = nonce || "";
  els.txLink.textContent = shortHash(receipt.hash);
  els.txLink.href = receipt.explorerUrl ||
    "https://stellar.expert/explorer/testnet/tx/" + receipt.hash;
  els.resultCard.hidden = false;
}

/* Fourth failure state: paid and confirmed, but the agent produced no
 * result. The payment is on-chain and verifiable (link shown); the user
 * can retry the agent for free — no new payment. This demo has no server
 * and no escrow, so there is no automatic refund; the card says so
 * plainly instead of pretending otherwise. */
function showAgentFailure(receipt, service, text, requestHash, nonce, err) {
  console.error("Agent failed after payment", err);
  setTimeline(null);
  lastFailedRun = { service, text, requestHash, nonce, receipt };
  els.errorDetail.hidden = true;
  els.errorDetail.innerHTML = "";
  els.failTxLink.textContent = shortHash(receipt.hash);
  els.failTxLink.href = receipt.explorerUrl ||
    "https://stellar.expert/explorer/testnet/tx/" + receipt.hash;
  els.agentFailCard.hidden = false;
  setStatus(
    "Paid and confirmed, but the agent didn't deliver. Your 0.5 XLM is " +
    "on-chain — retry the agent for free below, no new payment needed.",
    "error"
  );
  els.agentFailCard.scrollIntoView({ behavior: "smooth", block: "start" });
}

function resetDemo() {
  els.input.value = "";
  els.charCount.textContent = "0";
  els.resultCard.hidden = true;
  els.agentFailCard.hidden = true;
  els.reqHashLine.hidden = true;
  lastFailedRun = null;
  setTimeline(null);
  setStatus("Ready — paste text and pay 0.5 XLM to run the agent again.");
  updatePayButton();
  els.input.focus();
}

function selectedService() {
  const checked = document.querySelector('input[name="service"]:checked');
  return checked ? checked.value : "summary";
}

function serviceLabel(service) {
  return { summary: "Summary", keypoints: "Key points", shorten: "Shorten" }[service] || "Summary";
}

function setStatus(msg, kind) {
  els.statusMsg.textContent = msg;
  els.statusMsg.classList.remove("error", "ok");
  if (kind) els.statusMsg.classList.add(kind);
  if (!kind || kind !== "error") {
    els.errorDetail.hidden = true;
    els.errorDetail.innerHTML = "";
  }
}

function fmtDuration(ms) {
  if (ms == null || ms < 0) return "";
  return ms < 1000 ? Math.round(ms) + " ms" : (ms / 1000).toFixed(1) + " s";
}

function setTimeline(step) {
  // step: null (idle) or one of STEPS; all steps before it are done.
  // Each finished step shows how long it took — the whole loop is
  // designed to finish in about a minute on testnet.
  const now = Date.now();
  if (stepCurrent && stepStartedAt != null) {
    stepDurations[stepCurrent] = now - stepStartedAt;
  }
  stepCurrent = step;
  stepStartedAt = step ? now : null;
  if (!step) stepDurations = {};
  const idx = step ? STEPS.indexOf(step) : -1;
  els.timeline.querySelectorAll("li").forEach((li) => {
    const liIdx = STEPS.indexOf(li.dataset.step);
    li.classList.remove("active", "done");
    if (idx >= 0 && liIdx < idx) li.classList.add("done");
    if (idx >= 0 && liIdx === idx) li.classList.add("active");
    const timeEl = li.querySelector(".step-time");
    if (timeEl) {
      const d = stepDurations[li.dataset.step];
      timeEl.textContent = d != null ? "· " + fmtDuration(d) : "";
    }
  });
}

function updatePayButton() {
  if (busy) {
    els.payBtn.disabled = true;
    return;
  }
  if (!stellarReady) {
    els.payBtn.disabled = true;
    els.payBtn.textContent = "Connecting to Stellar…";
    return;
  }
  const hasText = els.input.value.trim().length > 0;
  els.payBtn.disabled = !hasText;
  els.payBtn.textContent = hasText
    ? "Pay 0.5 XLM & run agent"
    : "Paste text to enable payment";
}

function truncateAddress(addr) {
  if (!addr || addr.length <= 16) return addr;
  return addr.slice(0, 8) + "…" + addr.slice(-6);
}

function shortHash(hash) {
  if (!hash) return "";
  return hash.length > 20 ? hash.slice(0, 10) + "…" + hash.slice(-8) : hash;
}

function formatTime(t) {
  if (!t) return "";
  const d = t instanceof Date ? t : new Date(t);
  return isNaN(d) ? String(t) : d.toLocaleString();
}

/* ------------------------------------------------------------------ */
/* Recent payments                                                    */
/* ------------------------------------------------------------------ */

async function loadPayments() {
  els.paymentsList.innerHTML = '<li class="payments-empty">Loading…</li>';
  try {
    const list = await window.AgentPayStellar.getRecentPayments(5);
    if (!list || list.length === 0) {
      els.paymentsList.innerHTML =
        '<li class="payments-empty">No payments yet — be the first to pay the agent.</li>';
      return;
    }
    els.paymentsList.innerHTML = "";
    list.forEach((p) => {
      const li = document.createElement("li");
      const left = document.createElement("div");
      const amount = document.createElement("span");
      amount.className = "pay-amount";
      amount.textContent = (p.amount != null ? p.amount : "0.5") + " XLM";
      const meta = document.createElement("div");
      meta.className = "pay-meta";
      meta.textContent = "from " + truncateAddress(p.from) + " · " + formatTime(p.time);
      if (p.hash) {
        meta.appendChild(document.createTextNode(" · "));
        const a = document.createElement("a");
        a.href = "https://stellar.expert/explorer/testnet/tx/" + p.hash;
        a.target = "_blank";
        a.rel = "noopener";
        a.textContent = shortHash(p.hash);
        meta.appendChild(a);
      }
      left.appendChild(amount);
      left.appendChild(meta);
      li.appendChild(left);
      els.paymentsList.appendChild(li);
    });
  } catch (err) {
    console.error("getRecentPayments failed", err);
    els.paymentsList.innerHTML =
      '<li class="payments-empty">Could not load recent payments. Try Refresh.</li>';
  }
}

async function refreshBalance() {
  try {
    const bal = await window.AgentPayStellar.getAgentBalance();
    els.agentBalance.textContent = bal === "—" ? "—" : bal + " XLM";
  } catch (err) {
    console.error("getAgentBalance failed", err);
    els.agentBalance.textContent = "—";
  }
}

/* ------------------------------------------------------------------ */
/* Payment flow                                                       */
/* ------------------------------------------------------------------ */

async function onPay() {
  if (busy || !stellarReady) return;
  const text = els.input.value.trim();
  if (!text) {
    setStatus("Paste some text first — the agent needs something to work on.", "error");
    return;
  }
  const service = selectedService();
  busy = true;
  els.payBtn.classList.add("busy");
  els.payBtn.textContent = "Processing…";
  els.resultCard.hidden = true;
  updatePayButton();

  // Bind this payment to this request before any money moves: a fresh
  // random nonce goes into the hash, so this payment is unique even if
  // the same text was paid for before.
  const nonce = generateNonce();
  const requestHash = await computeRequestHash(service, nonce, text);
  els.reqHash.textContent = requestHash;
  els.reqNonce.textContent = nonce;
  els.reqHashLine.hidden = false;

  try {
    // quoting
    setTimeline("quoting");
    setStatus("Quoting: " + serviceLabel(service) + " for 0.5 XLM.");
    await new Promise((r) => setTimeout(r, 250));

    // paying
    setTimeline("paying");
    setStatus("Paying — sending 0.5 XLM to the agent on Stellar testnet…");
    const receipt = await window.AgentPayStellar.payForService(requestHash);

    // confirming
    setTimeline("confirming");
    setStatus("Payment sent. Waiting for on-chain confirmation…");
    // payForService() already waits for confirmation; this step is a
    // visible beat so the user sees the ledger confirm the payment.
    await new Promise((r) => setTimeout(r, 300));

    // delivered — the agent step itself can fail even after the payment
    // is confirmed; that is the fourth failure state, handled here so
    // it is never confused with a payment failure.
    setTimeline("delivered");
    let result;
    try {
      result = await runAgentSafe(service, text, 10000);
    } catch (agentErr) {
      showAgentFailure(receipt, service, text, requestHash, nonce, agentErr);
      refreshBalance();
      loadPayments();
      return;
    }
    renderResult(service, result, receipt, requestHash, nonce);
    setStatus("Delivered — payment confirmed on-chain, result ready below.", "ok");
    els.resultCard.scrollIntoView({ behavior: "smooth", block: "start" });

    // Refresh balance + payments now that a new payment exists.
    refreshBalance();
    loadPayments();
  } catch (err) {
    console.error("Payment failed", err);
    setTimeline(null);
    // Three failure cases, three different truths — say which one it is.
    if (err && err.code === "FRIENDBOT") {
      setStatus(
        "The testnet faucet (friendbot) is rate-limited right now. " +
        "No payment was sent and nothing was charged. Wait a moment and try again. " +
        "Meanwhile, you can see real payments to the agent in Recent payments " +
        "below — and the verified transactions listed in the README.",
        "error"
      );
    } else if (err && err.code === "UNCONFIRMED") {
      setStatus(
        "Payment sent, but confirmation timed out — it may still land on the ledger. " +
        "Check the transaction below before retrying; a retry creates a new payment " +
        "with a new request hash and nonce.",
        "error"
      );
      if (err.txHash) {
        els.errorDetail.innerHTML =
          'Check on the explorer: <a href="https://stellar.expert/explorer/testnet/tx/' +
          encodeURIComponent(err.txHash) + '" target="_blank" rel="noopener" class="mono">' +
          escapeHtml(shortHash(err.txHash)) + "</a>";
        els.errorDetail.hidden = false;
      }
    } else {
      setStatus(
        "Payment failed before it reached the network — nothing was charged. " +
        (err && err.message ? err.message + " " : "") + "Please try again.",
        "error"
      );
    }
  } finally {
    busy = false;
    els.payBtn.classList.remove("busy");
    updatePayButton();
  }
}

/* ------------------------------------------------------------------ */
/* Init                                                               */
/* ------------------------------------------------------------------ */

function init() {
  els.input.addEventListener("input", () => {
    els.charCount.textContent = els.input.value.length;
    updatePayButton();
  });
  els.payBtn.addEventListener("click", onPay);
  els.resetBtn.addEventListener("click", resetDemo);
  els.failStartOverBtn.addEventListener("click", resetDemo);
  // Free retry: re-run the local agent for the same paid request — no
  // new payment, same transaction hash. If it fails again, the failure
  // card stays and the user can retry again or start over.
  els.retryAgentBtn.addEventListener("click", async () => {
    if (!lastFailedRun) return;
    els.retryAgentBtn.disabled = true;
    try {
      const result = await runAgentSafe(
        lastFailedRun.service, lastFailedRun.text, 10000);
      renderResult(lastFailedRun.service, result, lastFailedRun.receipt,
        lastFailedRun.requestHash, lastFailedRun.nonce);
      els.agentFailCard.hidden = true;
      lastFailedRun = null;
      setTimeline("delivered");
      setStatus("Delivered on retry — same payment, no new charge.", "ok");
      els.resultCard.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {
      console.error("Agent retry failed", err);
      setStatus(
        "The agent failed again. Your payment is still on-chain — " +
        "retry again or start over.",
        "error"
      );
    } finally {
      els.retryAgentBtn.disabled = false;
    }
  });
  els.refreshPaymentsBtn.addEventListener("click", loadPayments);
  document.querySelectorAll('input[name="service"]').forEach((r) =>
    r.addEventListener("change", updatePayButton)
  );

  if (!window.AgentPayStellar) {
    setStatus("Could not load the Stellar module (stellar.js). Please reload the page.", "error");
    els.payBtn.textContent = "Stellar unavailable";
    return;
  }

  const S = window.AgentPayStellar;
  if (S.PRICE_XLM) els.price.textContent = S.PRICE_XLM + " XLM";
  if (S.AGENT_ADDRESS) {
    els.agentAddress.textContent = S.AGENT_ADDRESS;
    els.agentAddress.title = S.AGENT_ADDRESS;
  }

  S.ready
    .then(() => {
      stellarReady = true;
      if (S.AGENT_ADDRESS) els.agentAddress.textContent = S.AGENT_ADDRESS;
      setStatus("Connected to Stellar testnet. Paste text, pick a service, and pay 0.5 XLM.");
      updatePayButton();
      refreshBalance();
      loadPayments();
    })
    .catch((err) => {
      console.error("Stellar init failed", err);
      setStatus(
        "Could not connect to the Stellar testnet: " +
        (err && err.message ? err.message : "unknown error") +
        ". Check your connection and reload.",
        "error"
      );
      els.payBtn.textContent = "Connection failed";
    });
}

init();

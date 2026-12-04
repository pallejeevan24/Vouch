const { ethers } = require("ethers");
const cfg = require("../config");

const ABI = [
  "function notarize(bytes32 docHash, string uploaderRef)",
  "function notarizeVersion(bytes32 docHash, bytes32 previousHash, string uploaderRef)",
  "function previousOf(bytes32 docHash) view returns (bytes32)",
  "function verify(bytes32 docHash) view returns (bool exists, string uploaderRef, uint64 timestamp, address notarizedBy)",
  "function totalNotarized() view returns (uint256)",
];

let contract;
function getContract() {
  if (contract) return contract;
  if (!cfg.contractAddress) throw new Error("Contract not deployed. Run the deploy script first.");
  if (!cfg.privateKey) throw new Error("RELAYER_PRIVATE_KEY/PRIVATE_KEY missing. Set it in server/.env for local dev or in Render env vars for production.");
  const provider = new ethers.JsonRpcProvider(cfg.rpcUrl);
  const wallet = new ethers.Wallet(cfg.privateKey, provider);
  contract = new ethers.Contract(cfg.contractAddress, ABI, wallet);
  return contract;
}

function describeChainError(e) {
  const msg = [e?.shortMessage, e?.reason, e?.message, e?.info?.error?.message, e?.error?.message].filter(Boolean).join(" | ");
  if (/insufficient funds/i.test(msg)) return "Insufficient funds in relayer wallet for gas.";
  if (/NotOwner|not owner/i.test(msg)) return "Relayer wallet is not the contract owner (NotOwner).";
  if (/already notarized|DocumentExists/i.test(msg)) return "This hash is already notarized on-chain.";
  if (/nonce|replacement/i.test(msg)) return "Transaction nonce/replacement error. Retry shortly.";
  if (/ECONN|ETIMEDOUT|ENOTFOUND|network|fetch failed|SERVER_ERROR|could not detect network/i.test(msg)) return "Blockchain RPC/network error: " + msg;
  return msg || "Unknown blockchain error";
}

/** Send a notarization transaction and return immediately with txHash. */
async function sendNotarize(hashHex, uploaderRef, previousHex) {
  const c = getContract();
  try {
    const tx = previousHex
      ? await c.notarizeVersion("0x" + hashHex, "0x" + previousHex, uploaderRef)
      : await c.notarize("0x" + hashHex, uploaderRef);
    console.log(`[chain] sent tx=${tx.hash} hash=${hashHex.slice(0, 12)}...`);
    return { txHash: tx.hash };
  } catch (e) {
    const friendly = describeChainError(e);
    console.error(`[chain] sendNotarize failed hash=${hashHex.slice(0, 12)}...: ${friendly}`, e?.code || "", e?.shortMessage || e?.message || e);
    throw new Error(friendly);
  }
}

/** Wait for a sent tx to be mined and return receipt + on-chain timestamp. */
async function confirmNotarize(hashHex, txHash) {
  const c = getContract();
  try {
    const receipt = await c.runner.provider.waitForTransaction(txHash, 1, 180000);
    if (!receipt) throw new Error("Transaction confirmation timed out.");
    if (receipt.status !== 1) throw new Error("Transaction reverted on-chain.");
    const rec = await lookup(hashHex);
    console.log(`[chain] confirmed tx=${txHash} block=${receipt.blockNumber} hash=${hashHex.slice(0, 12)}...`);
    return { txHash: receipt.hash, blockNumber: receipt.blockNumber, timestamp: rec.timestamp };
  } catch (e) {
    const friendly = describeChainError(e);
    console.error(`[chain] confirmNotarize failed tx=${txHash} hash=${hashHex.slice(0, 12)}...: ${friendly}`, e?.code || "", e?.shortMessage || e?.message || e);
    throw new Error(friendly);
  }
}

/** Backward-compatible: send + wait. */
async function notarize(hashHex, uploaderRef, previousHex) {
  const sent = await sendNotarize(hashHex, uploaderRef, previousHex);
  return confirmNotarize(hashHex, sent.txHash);
}

/** Read-only lookup; free and trustless. */
async function lookup(hashHex) {
  const r = await getContract().verify("0x" + hashHex);
  if (!r.exists) return { exists: false };
  return { exists: true, uploaderRef: r.uploaderRef, timestamp: Number(r.timestamp), notarizedBy: r.notarizedBy };
}

/** Version chain, newest first. Read straight from the contract. */
async function history(hashHex, max = 25) {
  const c = getContract();
  const out = [];
  let cur = hashHex.toLowerCase();
  for (let i = 0; i < max && cur; i++) {
    const r = await c.verify("0x" + cur);
    if (!r.exists) break;
    out.push({ hash: cur, timestamp: Number(r.timestamp) });
    const prev = await c.previousOf("0x" + cur);
    cur = /^0x0+$/.test(prev) ? null : prev.slice(2).toLowerCase();
  }
  return out;
}

module.exports = { notarize, sendNotarize, confirmNotarize, lookup, history };

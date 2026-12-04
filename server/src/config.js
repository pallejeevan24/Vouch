try { require("dotenv").config(); } catch (_) { /* dotenv optional: env vars can come from the shell */ }
const fs = require("fs");
const path = require("path");

let deployed = {};
try {
  deployed = JSON.parse(fs.readFileSync(path.join(__dirname, "../deployment.json"), "utf8"));
} catch (_) { /* not deployed yet */ }

const rpcUrl = process.env.CHAIN_RPC_URL || process.env.RPC_URL || "http://127.0.0.1:8545";
const privateKey = process.env.RELAYER_PRIVATE_KEY || process.env.PRIVATE_KEY;
const contractAddress = process.env.CONTRACT_ADDRESS || deployed.address;
const isLocalRpc = /127\.0\.0\.1|localhost/.test(rpcUrl);

module.exports = {
  port: process.env.PORT || 5000,
  mongoUri: process.env.MONGO_URI || "mongodb://127.0.0.1:27017/vouch",
  jwtSecret: process.env.JWT_SECRET || "dev_secret_change_me",
  clientUrl: process.env.CLIENT_URL || "http://localhost:5173",
  rpcUrl,
  privateKey,
  contractAddress,
  network: process.env.NETWORK || deployed.network || "unknown",
  maxFileBytes: 10 * 1024 * 1024,
  // Public, key-free RPC exposed to browsers for independent verification.
  // Defaults to the local RPC in development; set explicitly for public networks.
  publicRpcUrl: process.env.PUBLIC_RPC_URL || (isLocalRpc ? rpcUrl : ""),
  explorerTxUrl: process.env.EXPLORER_TX_URL || "",
  refSecret: process.env.REF_SECRET || process.env.JWT_SECRET || "dev_secret_change_me", // keys the per-document on-chain references
  allowPrivateUrls: process.env.ALLOW_PRIVATE_URLS === "true", // dev only: lets links point at localhost
};

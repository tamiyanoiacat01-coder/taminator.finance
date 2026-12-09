import axios from 'axios';
import express from 'express';
import cryptos from './cryptos.js';
import db from './db.js';
import {
  decodeAbiString,
  decodeAbiUint,
  fetchDexScreenerTokenPairs,
  fetchGeckoTerminalToken,
  getCachedTokenMeta,
  isValidPlatformAddress,
  normalizeAddress,
  sanitizeLogoUrl,
  setCachedTokenMeta,
} from './tokenLookup.js';

const router = express.Router({ mergeParams: true });

const PAGE_LIMIT = 15;

const EVM_CHAIN_IDS = {
  ethereum: 1,
  optimism: 10,
  'binance-smart-chain': 56,
  polygon: 137,
  arbitrum: 42161,
  'avalanche-c-chain': 43114,
  base: 8453,
};

const BLOCKSCOUT_BASES = {
  ethereum: 'https://eth.blockscout.com/api/v2',
  optimism: 'https://optimism.blockscout.com/api/v2',
  'ethereum-classic': 'https://etc.blockscout.com/api/v2',
};

const ROUTESCAN_CHAIN_IDS = {
  ethereum: 1,
  'avalanche-c-chain': 43114,
};

const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

const EVM_RPCS = {
  ethereum: [
    'https://ethereum-rpc.publicnode.com',
    'https://eth.llamarpc.com',
  ],
  'ethereum-classic': [
    'https://etc.rivet.link',
  ],
  'binance-smart-chain': [
    'https://bsc-rpc.publicnode.com',
    'https://bsc-dataseed1.binance.org',
    'https://bsc-dataseed2.binance.org',
  ],
  polygon: [
    'https://polygon-bor-rpc.publicnode.com',
  ],
  arbitrum: [
    'https://arbitrum-one-rpc.publicnode.com',
  ],
  optimism: [
    'https://optimism-rpc.publicnode.com',
  ],
  'avalanche-c-chain': [
    'https://avalanche-c-chain-rpc.publicnode.com',
  ],
  base: [
    'https://base-rpc.publicnode.com',
  ],
  fantom: [
    'https://fantom-rpc.publicnode.com',
  ],
  sonic: [
    'https://rpc.soniclabs.com',
  ],
};

const ESPLORA_BASES = {
  bitcoin: 'https://mempool.space/api',
  litecoin: 'https://litecoinspace.org/api',
};

const ESPLORA_MIRRORS = {
  bitcoin: ['https://mempool.space/api', 'https://blockstream.info/api'],
  litecoin: ['https://litecoinspace.org/api'],
};

const BLOCKCYPHER_CHAINS = {
  bitcoin: 'btc/main',
  litecoin: 'ltc/main',
  dogecoin: 'doge/main',
  dash: 'dash/main',
};

const SOLANA_RPCS = [
  'https://api.mainnet-beta.solana.com',
  'https://solana-rpc.publicnode.com',
];

const SUI_RPC = 'https://fullnode.mainnet.sui.io:443';
const RIPPLE_RPC = 'https://s1.ripple.com:51234/';
const STELLAR_HORIZON = 'https://horizon.stellar.org';
const TRONGRID_BASE = 'https://api.trongrid.io';
const TONCENTER_V2 = 'https://toncenter.com/api/v2';
const TONCENTER_V3 = 'https://toncenter.com/api/v3';
const KOIOS_BASE = 'https://api.koios.rest/api/v1';
const KASPA_API = 'https://api.kaspa.org';
const BCH_HASKOIN = 'https://api.blockchain.info/haskoin-store/bch';

const ALLOWED_EVM_RPC_METHODS = new Set([
  'eth_blockNumber',
  'eth_call',
  'eth_chainId',
  'eth_estimateGas',
  'eth_feeHistory',
  'eth_gasPrice',
  'eth_getBalance',
  'eth_getBlockByHash',
  'eth_getBlockByNumber',
  'eth_getCode',
  'eth_getLogs',
  'eth_getStorageAt',
  'eth_getTransactionByHash',
  'eth_getTransactionCount',
  'eth_getTransactionReceipt',
  'eth_maxPriorityFeePerGas',
  'eth_sendRawTransaction',
  'net_version',
]);

// Short-lived in-memory caches to keep paginated & multi-token requests fast and respectful of upstreams
const metamaskCache = new Map(); // key: `${chainId}:${addr}` -> { items, nextCursor, hasNextPage, unprocessed, expiresAt }
const esploraTipCache = new Map(); // key: platform -> { height, expiresAt }
const esploraTxCache = new Map(); // key: `${platform}:${txid}` -> raw confirmed esplora tx
const esploraAddrCache = new Map(); // key: `${platform}:${addr}` -> { payload, expiresAt }
const tronNowBlockCache = { height: 0, expiresAt: 0 };

function cacheEsploraTx(platform, tx) {
  if (!tx?.txid || !tx?.status?.confirmed) return;
  if (esploraTxCache.size >= 800) {
    const firstKey = esploraTxCache.keys().next().value;
    if (firstKey) esploraTxCache.delete(firstKey);
  }
  esploraTxCache.set(`${platform}:${tx.txid}`, tx);
}

async function esploraGet(platform, path, timeout = 4500) {
  const bases = ESPLORA_MIRRORS[platform] || (ESPLORA_BASES[platform] ? [ESPLORA_BASES[platform]] : []);
  if (!bases.length) throw new Error(`No Esplora mirror for ${platform}`);
  if (bases.length === 1) {
    const { data } = await axios.get(`${bases[0]}${path}`, { timeout });
    return data;
  }
  return Promise.any(
    bases.map(async (base) => {
      const { data } = await axios.get(`${base}${path}`, { timeout });
      return data;
    })
  );
}

async function fetchEsploraTx(platform, txid) {
  const key = `${platform}:${txid}`;
  const cached = esploraTxCache.get(key);
  if (cached) return cached;
  const data = await esploraGet(platform, `/tx/${txid}`, 6000);
  cacheEsploraTx(platform, data);
  return data;
}

async function evmRpcDetailed(platform, method, params = [], id = 1) {
  const rpcList = EVM_RPCS[platform];
  if (!rpcList?.length) {
    return { error: { code: -32601, message: `Unsupported EVM platform: ${platform}` } };
  }
  let lastError = null;
  for (const rpcUrl of rpcList) {
    try {
      const { data } = await axios.post(
        rpcUrl,
        { jsonrpc: '2.0', id, method, params },
        { timeout: 8000 }
      );
      if (data && ('result' in data || 'error' in data)) {
        return data;
      }
    } catch (err) {
      lastError = err?.response?.data?.error || { code: -32603, message: err?.message || 'RPC request failed' };
    }
  }
  return { error: lastError || { code: -32603, message: 'All RPC endpoints failed' } };
}

async function evmRpc(platform, method, params = []) {
  const res = await evmRpcDetailed(platform, method, params);
  return res?.result ?? null;
}

async function hydrateEvmTx(platform, txHash, latestBlockNum = null, fallbackTs = null) {
  try {
    const [tx, receipt, latestHex] = await Promise.all([
      evmRpc(platform, 'eth_getTransactionByHash', [txHash]),
      evmRpc(platform, 'eth_getTransactionReceipt', [txHash]),
      latestBlockNum === null ? evmRpc(platform, 'eth_blockNumber') : Promise.resolve(null),
    ]);
    if (!tx) return null;
    const latest = latestBlockNum ?? (latestHex ? BigInt(latestHex) : 0n);
    const txBlock = tx.blockNumber ? BigInt(tx.blockNumber) : null;
    const confirmations = txBlock !== null && latest >= txBlock ? Number(latest - txBlock + 1n) : 0;

    let timestamp = fallbackTs || Math.floor(Date.now() / 1000);
    if (tx.blockNumber) {
      const blk = await evmRpc(platform, 'eth_getBlockByNumber', [tx.blockNumber, false]);
      if (blk?.timestamp) timestamp = Number(BigInt(blk.timestamp));
    }

    const input = tx.input || '0x';
    return {
      _id: tx.hash.toLowerCase(),
      to: (tx.to || '').toLowerCase(),
      from: (tx.from || '').toLowerCase(),
      value: tx.value ? BigInt(tx.value).toString() : '0',
      gas: tx.gas ? BigInt(tx.gas).toString() : '21000',
      gasUsed: receipt?.gasUsed ? BigInt(receipt.gasUsed).toString() : undefined,
      gasPrice: (receipt?.effectiveGasPrice || tx.gasPrice)
        ? BigInt(receipt?.effectiveGasPrice || tx.gasPrice).toString()
        : '1000000000',
      maxFeePerGas: tx.maxFeePerGas ? BigInt(tx.maxFeePerGas).toString() : undefined,
      maxPriorityFeePerGas: tx.maxPriorityFeePerGas ? BigInt(tx.maxPriorityFeePerGas).toString() : undefined,
      nonce: tx.nonce ? Number(BigInt(tx.nonce)) : 0,
      input,
      confirmations,
      status: receipt ? (receipt.status === '0x1') : null,
      timestamp,
      action: input !== '0x' ? 'smartContractCall' : 'transfer',
    };
  } catch {
    return null;
  }
}

async function fetchMetamaskRaw(platform, address, minItemsNeeded = 20, maxNewFetches = 3) {
  const chainId = EVM_CHAIN_IDS[platform];
  if (!chainId || !/^0x[a-fA-F0-9]{40}$/.test(address)) {
    return { items: [], hasMoreUpstream: false, unprocessed: true };
  }
  const cacheKey = `${chainId}:${address}`;
  let entry = metamaskCache.get(cacheKey);
  if (!entry || entry.expiresAt <= Date.now()) {
    entry = {
      items: [],
      seenHashes: new Set(),
      nextCursor: null,
      hasNextPage: true,
      unprocessed: false,
      expiresAt: Date.now() + 25 * 1000,
    };
    metamaskCache.set(cacheKey, entry);
  }

  let fetches = 0;
  while (
    entry.items.length < minItemsNeeded
    && entry.hasNextPage
    && !entry.unprocessed
    && fetches < maxNewFetches
  ) {
    fetches += 1;
    try {
      const url = `https://accounts.api.cx.metamask.io/v1/accounts/${address}/transactions`;
      const params = { networks: String(chainId) };
      if (entry.nextCursor) params.cursor = entry.nextCursor;
      const { data } = await axios.get(url, { params, timeout: 6000 });
      const unprocessed = Array.isArray(data?.unprocessedNetworks) && data.unprocessedNetworks.length > 0;
      if (unprocessed && entry.items.length === 0) {
        entry.unprocessed = true;
      }
      const list = Array.isArray(data?.data) ? data.data : [];
      for (const tx of list) {
        const hash = (tx.hash || '').toLowerCase();
        if (!hash || entry.seenHashes.has(hash)) continue;
        entry.seenHashes.add(hash);
        entry.items.push(tx);
      }
      entry.hasNextPage = Boolean(data?.pageInfo?.hasNextPage && data?.pageInfo?.cursor && list.length > 0);
      entry.nextCursor = data?.pageInfo?.cursor || null;
      if (list.length === 0) {
        entry.hasNextPage = false;
      }
    } catch {
      entry.hasNextPage = false;
      break;
    }
  }

  return {
    items: entry.items,
    hasMoreUpstream: entry.hasNextPage && !entry.unprocessed,
    unprocessed: entry.unprocessed,
  };
}

function mapMetamaskNativeTx(item, address, latestBlockNum) {
  const hash = (item.hash || '').toLowerCase();
  if (!hash) return null;
  const from = (item.from || '').toLowerCase();
  const to = (item.to || '').toLowerCase();
  const rawVal = BigInt(item.value || '0');
  const ts = item.timestamp ? Math.floor(new Date(item.timestamp).getTime() / 1000) : Math.floor(Date.now() / 1000);
  const blockNum = item.blockNumber ? BigInt(item.blockNumber) : null;
  const confirmations = blockNum !== null && latestBlockNum > 0n && latestBlockNum >= blockNum
    ? Number(latestBlockNum - blockNum + 1n)
    : 12;
  const gasPrice = String(item.effectiveGasPrice || item.gasPrice || '1000000000');
  const gasUsed = item.gasUsed !== undefined ? String(item.gasUsed) : undefined;
  const gas = String(item.gas || item.gasUsed || '21000');

  let nativeIn = 0n;
  let nativeInFrom = '';
  for (const vt of item.valueTransfers || []) {
    if (vt.transferType === 'normal' || vt.transferType === 'internal') {
      const vtTo = (vt.to || '').toLowerCase();
      const vtFrom = (vt.from || '').toLowerCase();
      if (vtTo === address && vtFrom !== address) {
        nativeIn += BigInt(vt.amount || '0');
        if (!nativeInFrom) nativeInFrom = vtFrom;
      }
    }
  }

  // If user initiated the tx
  if (from === address) {
    // Contract/DEX swap where user received native coin internally (e.g. token -> BNB)
    if (rawVal === 0n && nativeIn > 0n) {
      return {
        _id: hash,
        from: nativeInFrom || to,
        to: address,
        value: nativeIn.toString(),
        gas,
        gasUsed,
        gasPrice,
        nonce: Number(item.nonce ?? 0),
        input: item.methodId || '0x',
        confirmations,
        status: !item.isError,
        timestamp: ts,
        action: 'transfer',
      };
    }
    return {
      _id: hash,
      from,
      to,
      value: rawVal.toString(),
      gas,
      gasUsed,
      gasPrice,
      nonce: Number(item.nonce ?? 0),
      input: item.methodId && item.methodId !== '0x' ? item.methodId : (rawVal === 0n ? '0x00' : '0x'),
      confirmations,
      status: !item.isError,
      timestamp: ts,
      action: item.transactionCategory === 'TRANSFER' || (rawVal > 0n && (!item.methodId || item.methodId === '0x'))
        ? 'transfer'
        : 'smartContractCall',
    };
  }

  // Initiated by someone else: keep direct native transfer OR internal native receive
  if (to === address && rawVal > 0n) {
    return {
      _id: hash,
      from,
      to: address,
      value: rawVal.toString(),
      gas,
      gasUsed,
      gasPrice,
      nonce: Number(item.nonce ?? 0),
      input: item.methodId || '0x',
      confirmations,
      status: !item.isError,
      timestamp: ts,
      action: 'transfer',
    };
  }

  if (nativeIn > 0n) {
    return {
      _id: hash,
      from: nativeInFrom || from,
      to: address,
      value: nativeIn.toString(),
      gas,
      gasUsed,
      gasPrice,
      nonce: Number(item.nonce ?? 0),
      input: '0x',
      confirmations,
      status: !item.isError,
      timestamp: ts,
      action: 'transfer',
    };
  }

  return null;
}

async function fetchBlockscoutNativeTxs(bsBase, address) {
  const results = [];
  try {
    const [txRes, intRes] = await Promise.allSettled([
      axios.get(`${bsBase}/addresses/${address}/transactions`, { timeout: 6000 }),
      axios.get(`${bsBase}/addresses/${address}/internal-transactions`, { timeout: 6000 }),
    ]);

    if (txRes.status === 'fulfilled') {
      for (const item of txRes.value?.data?.items || []) {
        const id = (item.hash || '').toLowerCase();
        if (!id) continue;
        const ts = item.timestamp ? Math.floor(new Date(item.timestamp).getTime() / 1000) : Math.floor(Date.now() / 1000);
        results.push({
          _id: id,
          to: (item.to?.hash || '').toLowerCase(),
          from: (item.from?.hash || '').toLowerCase(),
          value: String(item.value ?? '0'),
          gas: String(item.gas_limit ?? '21000'),
          gasUsed: item.gas_used ? String(item.gas_used) : undefined,
          gasPrice: String(item.gas_price ?? '1000000000'),
          maxFeePerGas: item.max_fee_per_gas ? String(item.max_fee_per_gas) : undefined,
          maxPriorityFeePerGas: item.max_priority_fee_per_gas ? String(item.max_priority_fee_per_gas) : undefined,
          nonce: Number(item.nonce ?? 0),
          input: item.raw_input || '0x',
          confirmations: Number(item.confirmations ?? 12),
          status: item.status === 'ok' ? true : (item.status === 'error' ? false : null),
          timestamp: ts,
          action: item.raw_input && item.raw_input !== '0x' ? 'smartContractCall' : 'transfer',
        });
      }
    }

    if (intRes.status === 'fulfilled') {
      for (const item of intRes.value?.data?.items || []) {
        const id = (item.transaction_hash || '').toLowerCase();
        const to = (item.to?.hash || '').toLowerCase();
        const from = (item.from?.hash || '').toLowerCase();
        const val = String(item.value ?? '0');
        if (!id || to !== address || val === '0') continue;
        const ts = item.timestamp ? Math.floor(new Date(item.timestamp).getTime() / 1000) : Math.floor(Date.now() / 1000);
        results.push({
          _id: id,
          to,
          from,
          value: val,
          gas: String(item.gas_limit ?? '21000'),
          gasPrice: '1000000000',
          nonce: 0,
          input: '0x',
          confirmations: 12,
          status: item.success !== false,
          timestamp: ts,
          action: 'transfer',
        });
      }
    }
  } catch {
    // ignore blockscout failure
  }
  return results;
}

async function fetchRoutescanNativeTxs(chainId, address, page = 1) {
  const results = [];
  try {
    const baseUrl = `https://api.routescan.io/v2/network/mainnet/evm/${chainId}/etherscan/api`;
    const [txRes, intRes] = await Promise.allSettled([
      axios.get(baseUrl, {
        params: { module: 'account', action: 'txlist', address, page, offset: 30, sort: 'desc' },
        timeout: 6000,
      }),
      axios.get(baseUrl, {
        params: { module: 'account', action: 'txlistinternal', address, page, offset: 30, sort: 'desc' },
        timeout: 6000,
      }),
    ]);

    if (txRes.status === 'fulfilled' && Array.isArray(txRes.value?.data?.result)) {
      for (const item of txRes.value.data.result) {
        const id = (item.hash || '').toLowerCase();
        if (!id) continue;
        results.push({
          _id: id,
          to: (item.to || '').toLowerCase(),
          from: (item.from || '').toLowerCase(),
          value: String(item.value ?? '0'),
          gas: String(item.gas ?? '21000'),
          gasUsed: item.gasUsed ? String(item.gasUsed) : undefined,
          gasPrice: String(item.gasPrice ?? '1000000000'),
          nonce: Number(item.nonce ?? 0),
          input: item.input || '0x',
          confirmations: Number(item.confirmations ?? 12),
          status: item.isError === '1' || item.txreceipt_status === '0' ? false : true,
          timestamp: Number(item.timeStamp || Math.floor(Date.now() / 1000)),
          action: item.input && item.input !== '0x' ? 'smartContractCall' : 'transfer',
        });
      }
    }

    if (intRes.status === 'fulfilled' && Array.isArray(intRes.value?.data?.result)) {
      for (const item of intRes.value.data.result) {
        const id = (item.hash || item.transactionHash || '').toLowerCase();
        const to = (item.to || '').toLowerCase();
        const from = (item.from || '').toLowerCase();
        const val = String(item.value ?? '0');
        if (!id || to !== address || val === '0') continue;
        results.push({
          _id: id,
          to,
          from,
          value: val,
          gas: String(item.gas ?? '21000'),
          gasUsed: item.gasUsed ? String(item.gasUsed) : undefined,
          gasPrice: '1000000000',
          nonce: 0,
          input: '0x',
          confirmations: 12,
          status: item.isError !== '1',
          timestamp: Number(item.timeStamp || Math.floor(Date.now() / 1000)),
          action: 'transfer',
        });
      }
    }
  } catch {
    // ignore routescan failure
  }
  return results;
}

async function fetchEvmLogsTokenTransfers(platform, token, address, latestBlockNum, maxChunks = 6, chunkSize = 40000n) {
  const txs = [];
  const seenKeys = new Set();
  const paddedAddr = `0x${address.slice(2).padStart(64, '0')}`;
  const ranges = [];
  let cursorBlock = latestBlockNum;
  const effectiveChunk = platform === 'binance-smart-chain' ? chunkSize : 10000n;

  for (let i = 0; i < maxChunks && cursorBlock > 0n; i += 1) {
    const fromBlock = cursorBlock > effectiveChunk ? cursorBlock - effectiveChunk : 0n;
    ranges.push({
      fromBlock: `0x${fromBlock.toString(16)}`,
      toBlock: i === 0 ? 'latest' : `0x${cursorBlock.toString(16)}`,
    });
    if (fromBlock === 0n) break;
    cursorBlock = fromBlock - 1n;
  }

  const chunkResults = await Promise.allSettled(
    ranges.map(({ fromBlock, toBlock }) =>
      Promise.all([
        evmRpc(platform, 'eth_getLogs', [{
          fromBlock,
          toBlock,
          address: token,
          topics: [TRANSFER_TOPIC, paddedAddr],
        }]),
        evmRpc(platform, 'eth_getLogs', [{
          fromBlock,
          toBlock,
          address: token,
          topics: [TRANSFER_TOPIC, null, paddedAddr],
        }]),
      ])
    )
  );

  const rawLogs = [];
  for (const res of chunkResults) {
    if (res.status !== 'fulfilled') continue;
    const [outLogs, inLogs] = res.value;
    if (Array.isArray(outLogs)) rawLogs.push(...outLogs);
    if (Array.isArray(inLogs)) rawLogs.push(...inLogs);
  }

  // Sort newest blocks first and hydrate unique block timestamps in parallel
  rawLogs.sort((a, b) => Number(BigInt(b.blockNumber || '0x0') - BigInt(a.blockNumber || '0x0')));
  const uniqueBlocks = [...new Set(rawLogs.slice(0, 40).map((l) => l.blockNumber).filter(Boolean))];
  const blockTimestamps = new Map();
  await Promise.allSettled(
    uniqueBlocks.map(async (blkHex) => {
      const blk = await evmRpc(platform, 'eth_getBlockByNumber', [blkHex, false]);
      if (blk?.timestamp) blockTimestamps.set(blkHex, Number(BigInt(blk.timestamp)));
    })
  );

  for (const log of rawLogs.slice(0, 40)) {
    const txHash = (log.transactionHash || '').toLowerCase();
    const key = `${txHash}:${log.logIndex || ''}`;
    if (!txHash || seenKeys.has(key)) continue;
    seenKeys.add(key);
    const fromTopic = log.topics?.[1];
    const toTopic = log.topics?.[2];
    if (!fromTopic || !toTopic) continue;
    const value = log.data && log.data !== '0x' ? BigInt(log.data).toString() : '0';
    if (value === '0') continue;
    const logBlock = log.blockNumber ? BigInt(log.blockNumber) : latestBlockNum;
    txs.push({
      txId: txHash,
      token,
      from: `0x${fromTopic.slice(-40).toLowerCase()}`,
      to: `0x${toTopic.slice(-40).toLowerCase()}`,
      value,
      gasUsed: '60000',
      gasPrice: '1000000000',
      confirmations: latestBlockNum >= logBlock ? Number(latestBlockNum - logBlock + 1n) : 1,
      timestamp: blockTimestamps.get(log.blockNumber) || Math.floor(Date.now() / 1000),
      action: 'tokenTransfer',
    });
  }
  return txs;
}

// ---------------- ESPLORA / BITCOIN-LIKE HELPERS ----------------

async function getEsploraTipHeight(platform) {
  const cached = esploraTipCache.get(platform);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.height;
  }
  if (!ESPLORA_BASES[platform]) return 0;
  try {
    const data = await esploraGet(platform, '/blocks/tip/height', 5000);
    const height = Number(data) || 0;
    esploraTipCache.set(platform, { height, expiresAt: Date.now() + 20 * 1000 });
    return height;
  } catch {
    return cached?.height || 0;
  }
}

function mapEsploraTx(tx, tipHeight) {
  const confirmed = Boolean(tx.status?.confirmed);
  const blockHeight = Number(tx.status?.block_height || 0);
  const confirmations = confirmed && tipHeight >= blockHeight && blockHeight > 0
    ? (tipHeight - blockHeight + 1)
    : (confirmed ? 6 : 0);
  const isCoinbase = Array.isArray(tx.vin) && tx.vin.some((v) => v.is_coinbase);
  const vin = isCoinbase
    ? []
    : (tx.vin || []).map((v) => ({
      addr: v.prevout?.scriptpubkey_address || '',
      valueSat: Number(v.prevout?.value || 0),
      sequence: Number(v.sequence ?? 4294967295),
      vout: Number(v.vout ?? 0),
      txid: v.txid || '',
    }));
  const mappedVouts = (tx.vout || [])
    .map((v, idx) => ({
      valueSat: Number(v.value || 0),
      vout: idx,
      scriptPubKey: {
        addresses: v.scriptpubkey_address ? [v.scriptpubkey_address] : [],
      },
    }))
    .filter((v) => v.scriptPubKey.addresses.length > 0);

  return {
    txid: tx.txid,
    confirmations,
    time: Number(tx.status?.block_time || Math.floor(Date.now() / 1000)),
    fees: Number(tx.fee || 0) / 1e8,
    coinbase: isCoinbase,
    vin,
    vout: mappedVouts.length
      ? mappedVouts
      : [{ valueSat: 0, vout: 0, scriptPubKey: { addresses: [''] } }],
  };
}

function mapBlockcypherTx(tx) {
  const confirmations = Number(tx.confirmations || 0);
  const timeIso = tx.confirmed || tx.received;
  const time = timeIso ? Math.floor(new Date(timeIso).getTime() / 1000) : Math.floor(Date.now() / 1000);
  const vin = (tx.inputs || [])
    .filter((i) => !i.coinbase)
    .map((i) => ({
      addr: i.addresses?.[0] || '',
      valueSat: Number(i.output_value || 0),
      sequence: Number(i.sequence ?? 4294967295),
      vout: Number(i.output_index ?? 0),
      txid: i.prev_hash || '',
    }));
  const vout = (tx.outputs || [])
    .map((o, idx) => ({
      valueSat: Number(o.value || 0),
      vout: idx,
      scriptPubKey: { addresses: o.addresses?.length ? [o.addresses[0]] : [] },
    }))
    .filter((o) => o.scriptPubKey.addresses.length > 0);
  return {
    txid: tx.hash,
    confirmations,
    time,
    fees: Number(tx.fees || 0) / 1e8,
    coinbase: (tx.inputs || []).some((i) => Boolean(i.coinbase)),
    vin,
    vout: vout.length ? vout : [{ valueSat: 0, vout: 0, scriptPubKey: { addresses: [''] } }],
  };
}

function mapHaskoinTx(tx, tipHeight) {
  const height = Number(tx.block?.height || 0);
  const confirmed = height > 0;
  const confirmations = confirmed ? Math.max(1, tipHeight ? (tipHeight - height + 1) : 6) : 0;
  const isCoinbase = Boolean(tx.inputs?.some((i) => i.coinbase));
  const vin = isCoinbase
    ? []
    : (tx.inputs || []).map((i) => ({
      addr: i.address || '',
      valueSat: Number(i.value || 0),
      sequence: Number(i.sequence ?? 4294967295),
      vout: Number(i.output ?? 0),
      txid: i.txid || '',
    }));
  const vout = (tx.outputs || [])
    .map((o, idx) => ({
      valueSat: Number(o.value || 0),
      vout: idx,
      scriptPubKey: { addresses: o.address ? [o.address] : [] },
    }))
    .filter((o) => o.scriptPubKey.addresses.length > 0);
  return {
    txid: tx.txid,
    confirmations,
    time: Number(tx.time || Math.floor(Date.now() / 1000)),
    fees: Number(tx.fee || 0) / 1e8,
    coinbase: isCoinbase,
    vin,
    vout: vout.length ? vout : [{ valueSat: 0, vout: 0, scriptPubKey: { addresses: [''] } }],
  };
}

// ---------------- SOLANA & SUI RPC HELPERS ----------------

async function solanaRpc(method, params = []) {
  for (const url of SOLANA_RPCS) {
    try {
      const { data } = await axios.post(url, { jsonrpc: '2.0', id: 1, method, params }, { timeout: 7000 });
      if (data && 'result' in data) return data.result;
    } catch {
      // try next rpc
    }
  }
  return null;
}

async function suiRpc(method, params = []) {
  try {
    const { data } = await axios.post(SUI_RPC, { jsonrpc: '2.0', id: 1, method, params }, { timeout: 7000 });
    return data?.result ?? null;
  } catch {
    return null;
  }
}

async function rippleRpc(method, paramObj = {}) {
  try {
    const { data } = await axios.post(RIPPLE_RPC, { method, params: [paramObj] }, { timeout: 7000 });
    return data?.result ?? null;
  } catch {
    return null;
  }
}

async function getTronCurrentBlockNumber() {
  if (tronNowBlockCache.expiresAt > Date.now() && tronNowBlockCache.height > 0) {
    return tronNowBlockCache.height;
  }
  try {
    const { data } = await axios.post(`${TRONGRID_BASE}/wallet/getnowblock`, {}, { timeout: 5000 });
    const height = Number(data?.block_header?.raw_data?.number || 0);
    if (height > 0) {
      tronNowBlockCache.height = height;
      tronNowBlockCache.expiresAt = Date.now() + 10 * 1000;
    }
    return height;
  } catch {
    return tronNowBlockCache.height || 0;
  }
}

// ---------------- TRANSACTION BROADCAST ----------------

router.post('/api/v1/tx/send', async (req, res) => {
  const platform = req.params.platform;
  const rawtx = typeof req.body?.rawtx === 'string' ? req.body.rawtx.trim() : '';
  if (!rawtx) {
    return res.status(400).json({ error: 'Invalid raw transaction' });
  }

  // Bitcoin / Litecoin / Dogecoin / Dash
  if (ESPLORA_BASES[platform]) {
    try {
      const cleanHex = rawtx.startsWith('0x') ? rawtx.slice(2) : rawtx;
      const { data: txId } = await axios.post(`${ESPLORA_BASES[platform]}/tx`, cleanHex, {
        headers: { 'Content-Type': 'text/plain' },
        timeout: 8000,
      });
      return res.json({ txId: String(txId).trim() });
    } catch (err) {
      return res.status(400).json({ error: err?.response?.data || err?.message || 'Broadcast failed' });
    }
  }
  if (BLOCKCYPHER_CHAINS[platform]) {
    try {
      const cleanHex = rawtx.startsWith('0x') ? rawtx.slice(2) : rawtx;
      const { data } = await axios.post(`https://api.blockcypher.com/v1/${BLOCKCYPHER_CHAINS[platform]}/txs/push`, {
        tx: cleanHex,
      }, { timeout: 8000 });
      return res.json({ txId: data?.tx?.hash });
    } catch (err) {
      return res.status(400).json({ error: err?.response?.data?.error || err?.message || 'Broadcast failed' });
    }
  }
  if (platform === 'ripple') {
    const result = await rippleRpc('submit', { tx_blob: rawtx });
    if (result?.tx_json?.hash && ['tesSUCCESS', 'terQUEUED'].includes(result.engine_result)) {
      return res.json({ hash: result.tx_json.hash });
    }
    return res.status(400).json({
      error: result?.engine_result_message || 'Submit failed',
      resultCode: result?.engine_result,
    });
  }
  if (platform === 'stellar') {
    try {
      const body = new URLSearchParams({ tx: rawtx });
      const { data } = await axios.post(`${STELLAR_HORIZON}/transactions`, body.toString(), {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: 8000,
      });
      return res.json({ txId: data?.hash });
    } catch (err) {
      return res.status(400).json({ error: err?.response?.data?.detail || err?.message || 'Broadcast failed' });
    }
  }

  // EVM platforms
  if (!/^0x[a-fA-F0-9]+$/.test(rawtx)) {
    return res.status(400).json({ error: 'Invalid raw transaction hex' });
  }
  const rpcRes = await evmRpcDetailed(platform, 'eth_sendRawTransaction', [rawtx]);
  if (rpcRes?.error) {
    return res.status(400).json({ error: rpcRes.error.message || 'Broadcast failed' });
  }
  const txId = rpcRes.result;
  // Index broadcasted transaction asynchronously so History reflects it immediately
  (async () => {
    try {
      const tx = await evmRpc(platform, 'eth_getTransactionByHash', [txId]);
      const input = tx?.input || '0x';
      const to = (tx?.to || '').toLowerCase();
      const from = (tx?.from || '').toLowerCase();
      let token;
      let tokenTo;
      let tokenValue;
      // Decode standard ERC20 transfer(address,uint256)
      if (input.startsWith('0xa9059cbb') && input.length >= 138) {
        token = to;
        tokenTo = `0x${input.slice(34, 74).toLowerCase()}`;
        tokenValue = BigInt(`0x${input.slice(74, 138)}`).toString();
      }
      await db.collection('tx_index').updateOne(
        { _id: `${platform}:${txId.toLowerCase()}` },
        {
          $set: {
            platform,
            txId: txId.toLowerCase(),
            from,
            to,
            token,
            tokenTo,
            tokenValue,
            timestamp: Math.floor(Date.now() / 1000),
          },
        },
        { upsert: true }
      );
    } catch {
      // ignore background indexing errors
    }
  })();
  return res.json({ txId });
});

router.post('/api/v1/rpc', async (req, res) => {
  const method = typeof req.body?.method === 'string' ? req.body.method : '';
  const params = Array.isArray(req.body?.params) ? req.body.params : [];
  const id = req.body?.id ?? 1;
  if (!ALLOWED_EVM_RPC_METHODS.has(method)) {
    return res.status(400).json({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `RPC method not allowed: ${method}` },
    });
  }
  const rpcRes = await evmRpcDetailed(req.params.platform, method, params, id);
  if (rpcRes?.error) {
    return res.json({ jsonrpc: '2.0', id, error: rpcRes.error });
  }
  return res.json({ jsonrpc: '2.0', id, result: rpcRes.result });
});

// ---------------- BITCOIN-LIKE ENDPOINTS ----------------

router.get('/api/v1/addrs/:addresses', async (req, res) => {
  const platform = req.params.platform;
  const addresses = (req.params.addresses || '').split(',').map((a) => a.trim()).filter(Boolean);
  if (!addresses.length) return res.json([]);

  if (ESPLORA_BASES[platform]) {
    const now = Date.now();
    const outMap = new Map();
    const uncached = [];
    for (const addrStr of addresses) {
      const hit = esploraAddrCache.get(`${platform}:${addrStr}`);
      if (hit && hit.expiresAt > now) {
        outMap.set(addrStr, hit.payload);
      } else {
        uncached.push(addrStr);
      }
    }

    // Fetch uncached addresses with bounded concurrency (5) racing mempool + blockstream via esploraGet
    for (let i = 0; i < uncached.length; i += 5) {
      const batch = uncached.slice(i, i + 5);
      const batchResults = await Promise.all(batch.map(async (addrStr) => {
        try {
          const info = await esploraGet(platform, `/address/${addrStr}`, 4500);
          const txCount = Number(info?.chain_stats?.tx_count || 0) + Number(info?.mempool_stats?.tx_count || 0);
          let txs = [];
          if (txCount > 0) {
            txs = await esploraGet(platform, `/address/${addrStr}/txs`, 5000);
            if (Array.isArray(txs)) {
              for (const t of txs) cacheEsploraTx(platform, t);
            }
          }
          const chainFunded = Number(info?.chain_stats?.funded_txo_sum || 0);
          const chainSpent = Number(info?.chain_stats?.spent_txo_sum || 0);
          const memFunded = Number(info?.mempool_stats?.funded_txo_sum || 0);
          const memSpent = Number(info?.mempool_stats?.spent_txo_sum || 0);
          const payload = {
            addrStr,
            balance: (chainFunded - chainSpent) / 1e8,
            unconfirmedBalance: (memFunded - memSpent) / 1e8,
            txApperances: Number(info?.chain_stats?.tx_count || 0),
            unconfirmedTxApperances: Number(info?.mempool_stats?.tx_count || 0),
            transactions: Array.isArray(txs) ? txs.map((t) => t.txid).filter(Boolean) : [],
          };
          esploraAddrCache.set(`${platform}:${addrStr}`, { payload, expiresAt: Date.now() + 20 * 1000 });
          return payload;
        } catch {
          return {
            addrStr,
            balance: 0,
            unconfirmedBalance: 0,
            txApperances: 0,
            unconfirmedTxApperances: 0,
            transactions: [],
          };
        }
      }));
      for (const item of batchResults) outMap.set(item.addrStr, item);
    }

    return res.json(addresses.map((addrStr) => outMap.get(addrStr) || {
      addrStr,
      balance: 0,
      unconfirmedBalance: 0,
      txApperances: 0,
      unconfirmedTxApperances: 0,
      transactions: [],
    }));
  }

  if (platform === 'bitcoin-cash') {
    const results = await Promise.all(addresses.map(async (addrStr) => {
      try {
        const [{ data: bal }, { data: txs }] = await Promise.all([
          axios.get(`${BCH_HASKOIN}/address/${addrStr}/balance`, { timeout: 6000 }),
          axios.get(`${BCH_HASKOIN}/address/${addrStr}/transactions`, { params: { limit: 50 }, timeout: 6000 }),
        ]);
        const txList = Array.isArray(txs) ? txs : [];
        return {
          addrStr,
          balance: Number(bal?.confirmed || 0) / 1e8,
          unconfirmedBalance: Number(bal?.unconfirmed || 0) / 1e8,
          txApperances: Number(bal?.txs || txList.length),
          unconfirmedTxApperances: 0,
          transactions: txList.map((t) => t.txid || t).filter(Boolean),
        };
      } catch {
        return {
          addrStr,
          balance: 0,
          unconfirmedBalance: 0,
          txApperances: 0,
          unconfirmedTxApperances: 0,
          transactions: [],
        };
      }
    }));
    return res.json(results);
  }

  if (BLOCKCYPHER_CHAINS[platform]) {
    const chain = BLOCKCYPHER_CHAINS[platform];
    const results = await Promise.all(addresses.map(async (addrStr) => {
      try {
        const { data } = await axios.get(`https://api.blockcypher.com/v1/${chain}/addrs/${addrStr}`, {
          params: { limit: 50 },
          timeout: 6000,
        });
        const refs = [...(data?.txrefs || []), ...(data?.unconfirmed_txrefs || [])];
        const txIds = [...new Set(refs.map((r) => r.tx_hash).filter(Boolean))];
        return {
          addrStr,
          balance: Number(data?.balance || 0) / 1e8,
          unconfirmedBalance: Number(data?.unconfirmed_balance || 0) / 1e8,
          txApperances: Number(data?.n_tx || 0),
          unconfirmedTxApperances: Number(data?.unconfirmed_n_tx || 0),
          transactions: txIds,
        };
      } catch {
        return {
          addrStr,
          balance: 0,
          unconfirmedBalance: 0,
          txApperances: 0,
          unconfirmedTxApperances: 0,
          transactions: [],
        };
      }
    }));
    return res.json(results);
  }

  return res.json(addresses.map((addrStr) => ({
    addrStr,
    balance: 0,
    unconfirmedBalance: 0,
    txApperances: 0,
    unconfirmedTxApperances: 0,
    transactions: [],
  })));
});

router.get('/api/v1/addrs/:addresses/utxo', async (req, res) => {
  const platform = req.params.platform;
  const addresses = (req.params.addresses || '').split(',').map((a) => a.trim()).filter(Boolean);
  if (!addresses.length) return res.json([]);

  if (ESPLORA_BASES[platform]) {
    const base = ESPLORA_BASES[platform];
    const tipHeight = await getEsploraTipHeight(platform);
    const utxos = [];
    await Promise.all(addresses.map(async (addr) => {
      try {
        const { data } = await axios.get(`${base}/address/${addr}/utxo`, { timeout: 6000 });
        for (const u of Array.isArray(data) ? data : []) {
          const confirmed = Boolean(u.status?.confirmed);
          const confs = confirmed && tipHeight >= Number(u.status?.block_height || 0)
            ? (tipHeight - Number(u.status.block_height) + 1)
            : (confirmed ? 6 : 0);
          utxos.push({
            address: addr,
            confirmations: confs,
            txid: u.txid,
            satoshis: Number(u.value || 0),
            vout: Number(u.vout || 0),
            coinbase: false,
          });
        }
      } catch {
        // ignore address utxo failure
      }
    }));
    return res.json(utxos);
  }

  if (platform === 'bitcoin-cash') {
    const utxos = [];
    await Promise.all(addresses.map(async (addr) => {
      try {
        const { data } = await axios.get(`${BCH_HASKOIN}/address/${addr}/unspent`, { timeout: 6000 });
        for (const u of Array.isArray(data) ? data : []) {
          utxos.push({
            address: addr,
            confirmations: u.block?.height ? 6 : 0,
            txid: u.txid,
            satoshis: Number(u.value || 0),
            vout: Number(u.index || 0),
            coinbase: false,
          });
        }
      } catch {
        // ignore
      }
    }));
    return res.json(utxos);
  }

  if (BLOCKCYPHER_CHAINS[platform]) {
    const chain = BLOCKCYPHER_CHAINS[platform];
    const utxos = [];
    await Promise.all(addresses.map(async (addr) => {
      try {
        const { data } = await axios.get(`https://api.blockcypher.com/v1/${chain}/addrs/${addr}`, {
          params: { unspentOnly: true },
          timeout: 6000,
        });
        for (const u of [...(data?.txrefs || []), ...(data?.unconfirmed_txrefs || [])]) {
          utxos.push({
            address: addr,
            confirmations: Number(u.confirmations || 0),
            txid: u.tx_hash,
            satoshis: Number(u.value || 0),
            vout: Number(u.tx_output_n || 0),
            coinbase: false,
          });
        }
      } catch {
        // ignore
      }
    }));
    return res.json(utxos);
  }

  return res.json([]);
});

router.get('/api/v1/txs/:ids/confirmations', async (req, res) => {
  const platform = req.params.platform;
  const ids = (req.params.ids || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!ids.length) return res.json([]);

  if (ESPLORA_BASES[platform]) {
    const base = ESPLORA_BASES[platform];
    const tipHeight = await getEsploraTipHeight(platform);
    const out = await Promise.all(ids.map(async (txid) => {
      try {
        const tx = await fetchEsploraTx(platform, txid);
        const confirmed = Boolean(tx?.status?.confirmed);
        const blockHeight = Number(tx?.status?.block_height || 0);
        const confirmations = confirmed && tipHeight >= blockHeight && blockHeight > 0
          ? (tipHeight - blockHeight + 1)
          : (confirmed ? 6 : 0);
        return {
          txid,
          confirmations,
          time: Number(tx?.status?.block_time || Math.floor(Date.now() / 1000)),
        };
      } catch {
        return { txid, confirmations: 1, time: Math.floor(Date.now() / 1000) };
      }
    }));
    return res.json(out);
  }

  if (platform === 'bitcoin-cash') {
    const out = await Promise.all(ids.map(async (txid) => {
      try {
        const { data: tx } = await axios.get(`${BCH_HASKOIN}/transaction/${txid}`, { timeout: 6000 });
        return {
          txid,
          confirmations: tx?.block?.height ? 6 : 0,
          time: Number(tx?.time || Math.floor(Date.now() / 1000)),
        };
      } catch {
        return { txid, confirmations: 1, time: Math.floor(Date.now() / 1000) };
      }
    }));
    return res.json(out);
  }

  if (BLOCKCYPHER_CHAINS[platform]) {
    const chain = BLOCKCYPHER_CHAINS[platform];
    const out = await Promise.all(ids.map(async (txid) => {
      try {
        const { data: tx } = await axios.get(`https://api.blockcypher.com/v1/${chain}/txs/${txid}`, { timeout: 6000 });
        const timeIso = tx?.confirmed || tx?.received;
        return {
          txid,
          confirmations: Number(tx?.confirmations || 0),
          time: timeIso ? Math.floor(new Date(timeIso).getTime() / 1000) : Math.floor(Date.now() / 1000),
        };
      } catch {
        return { txid, confirmations: 1, time: Math.floor(Date.now() / 1000) };
      }
    }));
    return res.json(out);
  }

  return res.json(ids.map((txid) => ({ txid, confirmations: 1, time: Math.floor(Date.now() / 1000) })));
});

router.get('/api/v1/txs/:ids', async (req, res) => {
  const platform = req.params.platform;
  const ids = (req.params.ids || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!ids.length) return res.json([]);

  if (ESPLORA_BASES[platform]) {
    const base = ESPLORA_BASES[platform];
    const tipHeight = await getEsploraTipHeight(platform);
    const txs = (await Promise.all(ids.map(async (txid) => {
      try {
        const data = await fetchEsploraTx(platform, txid);
        return data ? mapEsploraTx(data, tipHeight) : null;
      } catch {
        return null;
      }
    }))).filter(Boolean);
    return res.json(txs);
  }

  if (platform === 'bitcoin-cash') {
    const txs = (await Promise.all(ids.map(async (txid) => {
      try {
        const { data } = await axios.get(`${BCH_HASKOIN}/transaction/${txid}`, { timeout: 7000 });
        return mapHaskoinTx(data, 0);
      } catch {
        return null;
      }
    }))).filter(Boolean);
    return res.json(txs);
  }

  if (BLOCKCYPHER_CHAINS[platform]) {
    const chain = BLOCKCYPHER_CHAINS[platform];
    const txs = (await Promise.all(ids.map(async (txid) => {
      try {
        const { data } = await axios.get(`https://api.blockcypher.com/v1/${chain}/txs/${txid}`, { timeout: 7000 });
        return mapBlockcypherTx(data);
      } catch {
        return null;
      }
    }))).filter(Boolean);
    return res.json(txs);
  }

  return res.json([]);
});

router.get('/api/v1/fees', (req, res) => {
  res.json({ marginalFee: '5000' });
});

router.get('/api/v1/consensus', (req, res) => {
  res.json({ branchId: '0xc2d6d0b4' });
});

// ---------------- EVM ENDPOINTS ----------------

router.get('/api/v1/addr/:address/balance', async (req, res) => {
  const platform = req.params.platform;
  const address = req.params.address;
  const hexBal = await evmRpc(platform, 'eth_getBalance', [address, 'latest']);
  const balance = hexBal ? BigInt(hexBal).toString() : '0';
  res.json({ balance, confirmedBalance: balance });
});

router.get('/api/v1/token/:token/:address/balance', async (req, res) => {
  const { platform, token, address } = req.params;
  let balance = '0';
  if (/^0x[a-fA-F0-9]{40}$/.test(token) && /^0x[a-fA-F0-9]{40}$/.test(address)) {
    const padded = address.slice(2).toLowerCase().padStart(64, '0');
    const hexBal = await evmRpc(platform, 'eth_call', [{ to: token, data: `0x70a08231${padded}` }, 'latest']);
    if (hexBal && hexBal !== '0x') {
      try {
        balance = BigInt(hexBal).toString();
      } catch { /* fallback 0 */ }
    }
  }
  res.json({ balance, confirmedBalance: balance });
});

router.get('/api/v1/tx/:id', async (req, res) => {
  const platform = req.params.platform;
  const id = req.params.id;

  if (platform === 'ripple') {
    const r = await rippleRpc('tx', { transaction: id });
    if (!r || r.status !== 'success') return res.status(404).json({ error: 'Transaction not found' });
    const amountDrops = typeof r.Amount === 'string' ? r.Amount : '0';
    return res.json({
      id: r.hash,
      from: r.Account || '',
      to: r.Destination || '',
      amount: (Number(amountDrops) / 1e6).toString(),
      fee: (Number(r.Fee || '12') / 1e6).toString(),
      timestamp: r.date ? new Date((r.date + 946684800) * 1000).toISOString() : new Date().toISOString(),
      status: r.meta?.TransactionResult === 'tesSUCCESS',
      toCurrency: typeof r.Amount === 'string' ? 'XRP' : '',
      destinationTag: r.DestinationTag,
      invoiceId: r.InvoiceID,
    });
  }

  if (platform === 'stellar') {
    try {
      const [{ data: tx }, { data: ops }] = await Promise.all([
        axios.get(`${STELLAR_HORIZON}/transactions/${id}`, { timeout: 6000 }),
        axios.get(`${STELLAR_HORIZON}/transactions/${id}/operations`, { timeout: 6000 }),
      ]);
      const operations = (ops?._embedded?.records || [])
        .filter((op) => (op.type === 'payment' && op.asset_type === 'native') || op.type === 'create_account')
        .map((op) => ({
          destination: op.to || op.account || '',
          amount: String(op.amount || op.starting_balance || '0'),
        }));
      return res.json({
        tx: {
          id: tx.hash,
          from: tx.source_account,
          fee: (Number(tx.fee_charged || 100) / 1e7).toFixed(7),
          timestamp: tx.created_at,
          status: Boolean(tx.successful),
          memo: tx.memo,
          cursor: tx.paging_token,
          operations,
        },
      });
    } catch {
      return res.status(404).json({ error: 'Transaction not found' });
    }
  }

  if (platform === 'cardano') {
    try {
      const { data } = await axios.post(`${KOIOS_BASE}/tx_info`, { _tx_hashes: [id] }, { timeout: 7000 });
      const t = data?.[0];
      if (!t) return res.status(404).json({ error: 'Transaction not found' });
      return res.json({
        hash: t.tx_hash,
        fee: String(t.fee || '0'),
        includedAt: Number(t.tx_timestamp || Math.floor(Date.now() / 1000)),
        confirmations: 10,
        inputs: (t.inputs || []).map((i) => ({ address: i.payment_addr?.bech32 || '', value: String(i.value || '0') })),
        outputs: (t.outputs || []).map((o) => ({ address: o.payment_addr?.bech32 || '', value: String(o.value || '0') })),
      });
    } catch {
      return res.status(404).json({ error: 'Transaction not found' });
    }
  }

  const tx = await hydrateEvmTx(platform, id);
  if (!tx) {
    return res.status(404).json({ error: 'Transaction not found' });
  }
  return res.json(tx);
});

router.get('/api/v1/addr/:address/txs', async (req, res) => {
  const { platform } = req.params;
  const address = String(req.params.address || '').toLowerCase();
  const page = Math.max(1, parseInt(req.query.cursor, 10) || 1);
  const limit = PAGE_LIMIT;
  const needed = page * limit;
  const seen = new Map();

  if (!/^0x[a-fA-F0-9]{40}$/.test(address)) {
    return res.json({ txs: [], limit });
  }

  const latestHex = await evmRpc(platform, 'eth_blockNumber');
  const latestBlockNum = latestHex ? BigInt(latestHex) : 0n;

  // 1. MetaMask Accounts API (supports Ethereum, Optimism, BSC, Polygon, Arbitrum, Avalanche, Base)
  let mmHasMore = false;
  if (EVM_CHAIN_IDS[platform]) {
    const mm = await fetchMetamaskRaw(platform, address, needed + 5, 3);
    mmHasMore = mm.hasMoreUpstream;
    for (const item of mm.items) {
      const mapped = mapMetamaskNativeTx(item, address, latestBlockNum);
      if (mapped && !seen.has(mapped._id)) {
        seen.set(mapped._id, mapped);
      }
    }
  }

  // 2. Blockscout v2 (Ethereum, Optimism, Ethereum Classic — merges & covers unprocessed addresses)
  const bsBase = BLOCKSCOUT_BASES[platform];
  if (bsBase && seen.size < needed) {
    const bsItems = await fetchBlockscoutNativeTxs(bsBase, address);
    for (const item of bsItems) {
      if (!seen.has(item._id)) {
        seen.set(item._id, item);
      }
    }
  }

  // 3. Routescan fallback (Ethereum, Avalanche C-Chain)
  const rsChain = ROUTESCAN_CHAIN_IDS[platform];
  if (rsChain && seen.size < needed) {
    const rsItems = await fetchRoutescanNativeTxs(rsChain, address, page);
    for (const item of rsItems) {
      if (!seen.has(item._id)) {
        seen.set(item._id, item);
      }
    }
  }

  // 4. Always merge recently broadcasted transactions from local tx_index
  try {
    const indexed = await db.collection('tx_index')
      .find({
        platform,
        $or: [{ from: address }, { to: address }],
      }, { sort: { timestamp: -1 }, limit: 25 })
      .toArray();
    if (indexed.length) {
      const toHydrate = indexed.filter((entry) => !seen.has(entry.txId));
      const hydrated = await Promise.all(
        toHydrate.map((entry) => hydrateEvmTx(platform, entry.txId, latestBlockNum, entry.timestamp))
      );
      for (const tx of hydrated) {
        if (tx && !seen.has(tx._id)) seen.set(tx._id, tx);
      }
    }
  } catch {
    // ignore index lookup errors
  }

  const sorted = [...seen.values()].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  const start = (page - 1) * limit;
  const pageTxs = sorted.slice(start, start + limit);
  const effectiveHasMore = sorted.length > start + limit || (mmHasMore && pageTxs.length >= limit);
  // cs-evm-wallet computes hasMore = txs.length >= limit
  const effectiveLimit = effectiveHasMore ? limit : Math.max(pageTxs.length + 1, limit);
  res.json({ txs: pageTxs, limit: effectiveLimit });
});

router.get('/api/v1/token/:token/:address/txs', async (req, res) => {
  const { platform } = req.params;
  const token = String(req.params.token || '').toLowerCase();
  const address = String(req.params.address || '').toLowerCase();
  const page = Math.max(1, parseInt(req.query.cursor, 10) || 1);
  const limit = PAGE_LIMIT;
  const needed = page * limit;
  const txs = [];
  const seenKeys = new Set();

  if (!/^0x[a-fA-F0-9]{40}$/.test(token) || !/^0x[a-fA-F0-9]{40}$/.test(address)) {
    return res.json({ txs: [], limit });
  }

  const latestHex = await evmRpc(platform, 'eth_blockNumber');
  const latestBlockNum = latestHex ? BigInt(latestHex) : 0n;

  // 1. MetaMask Accounts API (scans up to 5 pages of wallet history to locate token transfers)
  let mmHasMore = false;
  let mmUnprocessed = false;
  if (EVM_CHAIN_IDS[platform]) {
    const mm = await fetchMetamaskRaw(platform, address, Math.max(80, needed * 4), 5);
    mmHasMore = mm.hasMoreUpstream;
    mmUnprocessed = mm.unprocessed;
    for (const item of mm.items) {
      const txHash = (item.hash || '').toLowerCase();
      if (!txHash) continue;
      const ts = item.timestamp ? Math.floor(new Date(item.timestamp).getTime() / 1000) : Math.floor(Date.now() / 1000);
      const blockNum = item.blockNumber ? BigInt(item.blockNumber) : null;
      const confirmations = blockNum !== null && latestBlockNum > 0n && latestBlockNum >= blockNum
        ? Number(latestBlockNum - blockNum + 1n)
        : 12;
      const gasUsed = String(item.gasUsed || '60000');
      const gasPrice = String(item.effectiveGasPrice || item.gasPrice || '1000000000');

      let vtIdx = 0;
      for (const vt of item.valueTransfers || []) {
        vtIdx += 1;
        if ((vt.contractAddress || '').toLowerCase() !== token) continue;
        const vtFrom = (vt.from || '').toLowerCase();
        const vtTo = (vt.to || '').toLowerCase();
        if (vtFrom !== address && vtTo !== address) continue;
        const val = String(vt.amount || '0');
        if (val === '0') continue;
        const key = `${txHash}:${vtFrom}:${vtTo}:${val}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        txs.push({
          txId: txHash,
          token,
          from: vtFrom,
          to: vtTo,
          value: val,
          gasUsed,
          gasPrice,
          confirmations,
          status: !item.isError,
          timestamp: ts,
          action: 'tokenTransfer',
          _order: vtIdx,
        });
      }
    }
  }

  // 2. Blockscout v2 token transfers
  const bsBase = BLOCKSCOUT_BASES[platform];
  if (bsBase && txs.length < needed) {
    try {
      const { data } = await axios.get(`${bsBase}/addresses/${address}/token-transfers`, {
        params: { token },
        timeout: 6000,
      });
      for (const item of data?.items || []) {
        const txHash = (item.transaction_hash || item.tx_hash || '').toLowerCase();
        if (!txHash) continue;
        const vtFrom = (item.from?.hash || '').toLowerCase();
        const vtTo = (item.to?.hash || '').toLowerCase();
        const val = String(item.total?.value ?? '0');
        if (val === '0') continue;
        const key = `${txHash}:${vtFrom}:${vtTo}:${val}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        const ts = item.timestamp ? Math.floor(new Date(item.timestamp).getTime() / 1000) : Math.floor(Date.now() / 1000);
        txs.push({
          txId: txHash,
          token,
          to: vtTo,
          from: vtFrom,
          value: val,
          gasUsed: '60000',
          gasPrice: '1000000000',
          confirmations: 12,
          timestamp: ts,
          action: 'tokenTransfer',
        });
      }
    } catch {
      // fall through
    }
  }

  // 3. Direct RPC eth_getLogs scan (quick recent tail on MetaMask chains, deeper on RPC-only chains)
  if (txs.length < needed && latestBlockNum > 0n && page === 1) {
    const chunks = (!EVM_CHAIN_IDS[platform] || mmUnprocessed) ? 4 : 2;
    try {
      const logTxs = await fetchEvmLogsTokenTransfers(
        platform,
        token,
        address,
        latestBlockNum,
        chunks,
        40000n
      );
      for (const lt of logTxs) {
        const key = `${lt.txId}:${lt.from}:${lt.to}:${lt.value}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        txs.push(lt);
      }
    } catch {
      // ignore log scan failures
    }
  }

  // 4. Local tx_index for newly broadcasted token transfers
  try {
    const indexed = await db.collection('tx_index')
      .find({
        platform,
        token,
        $or: [{ from: address }, { tokenTo: address }],
      }, { sort: { timestamp: -1 }, limit: 20 })
      .toArray();
    for (const entry of indexed) {
      if (!entry.tokenValue || entry.tokenValue === '0') continue;
      const key = `${entry.txId}:${entry.from}:${entry.tokenTo}:${entry.tokenValue}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      txs.push({
        txId: entry.txId,
        token,
        from: entry.from,
        to: entry.tokenTo,
        value: entry.tokenValue,
        gasUsed: '60000',
        gasPrice: '1000000000',
        confirmations: 1,
        timestamp: entry.timestamp || Math.floor(Date.now() / 1000),
        action: 'tokenTransfer',
      });
    }
  } catch {
    // ignore
  }

  txs.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  const start = (page - 1) * limit;
  const pageTxs = txs.slice(start, start + limit);
  const effectiveHasMore = txs.length > start + limit || (mmHasMore && pageTxs.length >= limit);
  const effectiveLimit = effectiveHasMore ? limit : Math.max(pageTxs.length + 1, limit);
  res.json({ txs: pageTxs, limit: effectiveLimit });
});

router.get('/api/v1/addr/:address/txsCount', async (req, res) => {
  const { platform, address } = req.params;
  const hexCount = await evmRpc(platform, 'eth_getTransactionCount', [address, 'latest']);
  const count = hexCount ? Number(BigInt(hexCount)) : 0;
  res.json({ count });
});

router.get('/api/v1/gasPrice', async (req, res) => {
  const platform = req.params.platform;
  if (platform === 'sui') {
    const price = await suiRpc('suix_getReferenceGasPrice');
    return res.json({ price: price ? String(price) : '1000' });
  }
  const hexPrice = await evmRpc(platform, 'eth_gasPrice');
  const price = hexPrice ? BigInt(hexPrice).toString() : '1000000000';
  res.json({ price });
});

router.get('/api/v1/gasFees', async (req, res) => {
  const hexPrice = await evmRpc(req.params.platform, 'eth_gasPrice');
  const base = hexPrice ? BigInt(hexPrice) : 1000000000n;
  const priority = 1000000000n;
  res.json({
    maxFeePerGas: (base * 2n + priority).toString(),
    maxPriorityFeePerGas: priority.toString(),
  });
});

router.get('/api/v1/estimateAdditionalFee', (req, res) => {
  res.json('0');
});

router.get('/api/v1/addr/:address/staking', (req, res) => {
  res.json({
    staked: '0',
    apr: 0,
    minStakeAmount: '100000000000000000',
    activationPeriod: 0,
    unstakingPeriod: 0,
  });
});

router.get('/api/v1/addr/:address/pendingRequests', (req, res) => {
  res.json({ staking: '0', unstaking: '0', readyForClaim: '0' });
});

// ---------------- SOLANA ENDPOINTS ----------------

router.get('/api/v2/account/:account/info', async (req, res) => {
  const result = await solanaRpc('getAccountInfo', [req.params.account, { encoding: 'base64' }]);
  if (!result) return res.json({ exists: false, balance: '0' });
  return res.json({
    exists: Boolean(result.value),
    balance: String(result.value?.lamports ?? 0),
  });
});

router.get('/api/v2/token/:token/:account/info', async (req, res) => {
  const { token, account } = req.params;
  const result = await solanaRpc('getTokenAccountsByOwner', [
    account,
    { mint: token },
    { encoding: 'jsonParsed' },
  ]);
  const item = result?.value?.[0];
  if (!item) return res.json({ exists: false, balance: '0' });
  const amount = item.account?.data?.parsed?.info?.tokenAmount?.amount || '0';
  return res.json({
    exists: true,
    balance: String(amount),
    owner: item.account?.owner,
  });
});

router.get('/api/v2/account/:account/transactions', async (req, res) => {
  const account = req.params.account;
  const limit = Math.min(20, Math.max(1, parseInt(req.query.limit, 10) || 10));
  const opts = { limit };
  if (req.query.before) opts.before = String(req.query.before);
  const sigs = await solanaRpc('getSignaturesForAddress', [account, opts]);
  if (!Array.isArray(sigs) || !sigs.length) return res.json([]);
  const txs = (await Promise.all(
    sigs.map((s) => solanaRpc('getTransaction', [s.signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }]))
  )).filter(Boolean);
  return res.json(txs);
});

router.get('/api/v2/tx/:id', async (req, res) => {
  const tx = await solanaRpc('getTransaction', [req.params.id, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }]);
  if (!tx) return res.status(404).json({ error: 'Transaction not found' });
  return res.json(tx);
});

router.get('/api/v2/latestBlockhash', async (req, res) => {
  const r = await solanaRpc('getLatestBlockhash');
  if (r?.value) return res.json(r.value);
  return res.json({ blockhash: '11111111111111111111111111111111', lastValidBlockHeight: 0 });
});

router.post('/api/v2/feeForMessage', async (req, res) => {
  const r = await solanaRpc('getFeeForMessage', [req.body?.message]);
  return res.json({ fee: r?.value ?? 5000 });
});

router.get('/api/v2/minimumBalanceForRentExemptAccount', async (req, res) => {
  const size = Number(req.query.size) || 0;
  const rent = await solanaRpc('getMinimumBalanceForRentExemption', [size]);
  return res.json({ rent: String(rent ?? 890880) });
});

router.post('/api/v2/tx/submit', async (req, res) => {
  const tx = req.body?.transaction;
  const sig = await solanaRpc('sendTransaction', [tx, { encoding: 'base64' }]);
  if (!sig) return res.status(400).json({ error: 'Broadcast failed' });
  return res.json(sig);
});

// ---------------- RIPPLE, STELLAR, TRON ACCOUNT & TXS ENDPOINTS ----------------

router.get('/api/v1/account/:address', async (req, res) => {
  const { platform, address } = req.params;
  if (platform === 'tron') {
    try {
      const { data } = await axios.get(`${TRONGRID_BASE}/v1/accounts/${address}`, { timeout: 6000 });
      const acct = data?.data?.[0];
      return res.json({
        balance: Number(acct?.balance || 0),
        address,
      });
    } catch {
      return res.json({ balance: 0 });
    }
  }
  if (platform === 'ripple') {
    const r = await rippleRpc('account_info', { account: address, ledger_index: 'validated' });
    const data = r?.account_data;
    if (!data) {
      return res.json({ sequence: 0, balance: '0', isActive: false });
    }
    return res.json({
      sequence: Number(data.Sequence || 0),
      balance: (Number(data.Balance || 0) / 1e6).toString(),
      isActive: true,
    });
  }
  if (platform === 'stellar') {
    try {
      const { data } = await axios.get(`${STELLAR_HORIZON}/accounts/${address}`, { timeout: 6000 });
      const nativeBal = (data?.balances || []).find((b) => b.asset_type === 'native');
      return res.json({
        sequence: String(data?.sequence || '0'),
        balance: String(nativeBal?.balance || '0'),
        isActive: true,
      });
    } catch {
      return res.json({ sequence: '0', balance: '0', isActive: false });
    }
  }
  return res.json({ sequence: '0', balance: '0', isActive: false });
});

router.get('/api/v1/account/:address/txs', async (req, res) => {
  const { platform, address } = req.params;
  const limit = PAGE_LIMIT;

  if (platform === 'ripple') {
    try {
      const params = { account: address, limit: 25 };
      const r = await rippleRpc('account_tx', params);
      const txs = [];
      let pastCursor = !req.query.start;
      for (const item of r?.transactions || []) {
        const tx = item.tx || item.tx_json || item;
        const id = tx.hash || item.hash;
        if (!id) continue;
        if (!pastCursor) {
          if (id === req.query.start) pastCursor = true;
          continue;
        }
        if (tx.TransactionType !== 'Payment') continue;
        const amtField = item.meta?.delivered_amount || tx.Amount || tx.DeliverMax;
        if (typeof amtField !== 'string') continue;
        txs.push({
          id,
          from: tx.Account || '',
          to: tx.Destination || '',
          amount: (Number(amtField) / 1e6).toString(),
          fee: (Number(tx.Fee || '12') / 1e6).toString(),
          timestamp: tx.date ? new Date((tx.date + 946684800) * 1000).toISOString() : new Date().toISOString(),
          status: item.meta?.TransactionResult === 'tesSUCCESS',
          toCurrency: 'XRP',
          destinationTag: tx.DestinationTag,
          invoiceId: tx.InvoiceID,
        });
        if (txs.length >= limit) break;
      }
      return res.json({ txs, limit });
    } catch {
      return res.json({ txs: [], limit });
    }
  }

  if (platform === 'stellar') {
    try {
      const { data } = await axios.get(`${STELLAR_HORIZON}/accounts/${address}/payments`, {
        params: {
          limit,
          order: 'desc',
          cursor: req.query.cursor || undefined,
          join: 'transactions',
        },
        timeout: 6000,
      });
      const txs = [];
      for (const rec of data?._embedded?.records || []) {
        if (rec.type !== 'payment' && rec.type !== 'create_account') continue;
        if (rec.type === 'payment' && rec.asset_type !== 'native') continue;
        const txMeta = rec.transaction || {};
        txs.push({
          id: rec.transaction_hash,
          from: rec.from || rec.funder || txMeta.source_account || '',
          fee: (Number(txMeta.fee_charged || 100) / 1e7).toFixed(7),
          timestamp: rec.created_at,
          status: rec.transaction_successful !== false,
          memo: txMeta.memo,
          cursor: rec.paging_token,
          operations: [{
            destination: rec.to || rec.account || '',
            amount: String(rec.amount || rec.starting_balance || '0'),
          }],
        });
      }
      return res.json({ txs, limit });
    } catch {
      return res.json({ txs: [], limit });
    }
  }

  res.json({ txs: [], limit: 10 });
});

router.get('/api/v1/fee', async (req, res) => {
  if (req.params.platform === 'ripple') {
    const r = await rippleRpc('fee', {});
    const drops = r?.drops?.open_ledger_fee || r?.drops?.minimum_fee || '12';
    return res.json({ fee: (Number(drops) / 1e6).toString() });
  }
  res.json({ fee: req.params.platform === 'stellar' ? '0.0000100' : '0.000012' });
});

router.get('/api/v1/ledger', async (req, res) => {
  try {
    const { data } = await axios.get(`${STELLAR_HORIZON}/ledgers`, {
      params: { order: 'desc', limit: 1 },
      timeout: 5000,
    });
    const ledger = data?._embedded?.records?.[0];
    return res.json({
      baseFee: (Number(ledger?.base_fee_in_stroops || 100) / 1e7).toFixed(7),
      baseReserve: (Number(ledger?.base_reserve_in_stroops || 5000000) / 1e7).toFixed(7),
    });
  } catch {
    return res.json({ baseFee: '0.0000100', baseReserve: '0.5000000' });
  }
});

router.get('/api/v1/ledgerVersion', async (req, res) => {
  if (req.params.platform === 'ripple') {
    const r = await rippleRpc('ledger_current', {});
    return res.json({ maxLedgerVersion: Number(r?.ledger_current_index || 0) + 20 });
  }
  res.json({ maxLedgerVersion: 0 });
});

// ---------------- TRON ENDPOINTS ----------------

router.get('/api/v1/account/:address/balance', async (req, res) => {
  try {
    const { data } = await axios.get(`${TRONGRID_BASE}/v1/accounts/${req.params.address}`, { timeout: 6000 });
    const bal = data?.data?.[0]?.balance || '0';
    return res.json({ balance: String(bal) });
  } catch {
    return res.json({ balance: '0' });
  }
});

router.get('/api/v1/account/:address/trc20/:token/balance', async (req, res) => {
  try {
    const { address, token } = req.params;
    const { data } = await axios.get(`${TRONGRID_BASE}/v1/accounts/${address}`, { timeout: 6000 });
    const trc20List = data?.data?.[0]?.trc20 || [];
    let balance = '0';
    for (const obj of trc20List) {
      if (obj && token in obj) {
        balance = String(obj[token]);
        break;
      }
    }
    return res.json({ balance });
  } catch {
    return res.json({ balance: '0' });
  }
});

router.get('/api/v1/account/:address/transactions', async (req, res) => {
  try {
    const [{ data }, nowBlock] = await Promise.all([
      axios.get(`${TRONGRID_BASE}/v1/accounts/${req.params.address}/transactions`, {
        params: {
          limit: req.query.limit || PAGE_LIMIT,
          fingerprint: req.query.fingerprint || undefined,
        },
        timeout: 7000,
      }),
      getTronCurrentBlockNumber(),
    ]);
    const list = (data?.data || []).map((tx) => ({
      ...tx,
      confirmations: nowBlock && tx.blockNumber ? Math.max(1, nowBlock - Number(tx.blockNumber) + 1) : 25,
    }));
    return res.json({ data: list, meta: data?.meta || {} });
  } catch {
    return res.json({ data: [], meta: {} });
  }
});

router.get('/api/v1/account/:address/trc20/:token/transactions', async (req, res) => {
  try {
    const { address, token } = req.params;
    const { data } = await axios.get(`${TRONGRID_BASE}/v1/accounts/${address}/transactions/trc20`, {
      params: {
        contract_address: token,
        limit: req.query.limit || PAGE_LIMIT,
        fingerprint: req.query.fingerprint || undefined,
      },
      timeout: 7000,
    });
    return res.json({ data: data?.data || [], meta: data?.meta || {} });
  } catch {
    return res.json({ data: [], meta: {} });
  }
});

router.get('/api/v1/account/:address/resources', async (req, res) => {
  try {
    const { data } = await axios.post(`${TRONGRID_BASE}/wallet/getaccountresource`, {
      address: req.params.address,
      visible: true,
    }, { timeout: 5000 });
    return res.json(data || {});
  } catch {
    return res.json({});
  }
});

router.get('/api/v1/latestblock', async (req, res) => {
  try {
    const { data } = await axios.post(`${TRONGRID_BASE}/wallet/getnowblock`, {}, { timeout: 5000 });
    return res.json({
      blockID: data?.blockID || '0',
      number: data?.block_header?.raw_data?.number || 0,
      timestamp: data?.block_header?.raw_data?.timestamp || Date.now(),
      block_header: data?.block_header,
    });
  } catch {
    return res.json({
      blockID: '0',
      number: 0,
      timestamp: Date.now(),
    });
  }
});

router.get('/api/v1/chainparameters', (req, res) => {
  res.json({});
});

// ---------------- TONCOIN ENDPOINTS ----------------

router.get('/api/v1/getWalletInformation', async (req, res) => {
  try {
    const { data } = await axios.get(`${TONCENTER_V2}/getWalletInformation`, {
      params: { address: req.query.address },
      timeout: 6000,
    });
    return res.json(data);
  } catch {
    return res.json({ ok: true, result: { balance: '0', account_state: 'uninitialized', seqno: 0 } });
  }
});

router.get('/api/v1/getJettonWalletAddress', async (req, res) => {
  try {
    const { address, jetton } = req.query;
    const { data } = await axios.get(`${TONCENTER_V3}/jetton/wallets`, {
      params: { owner_address: address, jetton_address: jetton, limit: 1 },
      timeout: 6000,
    });
    const jw = data?.jetton_wallets?.[0]?.address || '';
    return res.json({ ok: true, result: { address: jw } });
  } catch {
    return res.json({ ok: true, result: { address: '' } });
  }
});

router.get('/api/v1/getJettonData', async (req, res) => {
  try {
    const { address } = req.query;
    if (!address) return res.json({ ok: true, result: { balance: '0' } });
    const { data } = await axios.get(`${TONCENTER_V3}/jetton/wallets`, {
      params: { address, limit: 1 },
      timeout: 6000,
    });
    const bal = data?.jetton_wallets?.[0]?.balance || '0';
    return res.json({ ok: true, result: { balance: String(bal) } });
  } catch {
    return res.json({ ok: true, result: { balance: '0' } });
  }
});

router.get('/api/v1/getTransactions', async (req, res) => {
  try {
    const params = {
      address: req.query.address,
      limit: req.query.limit || PAGE_LIMIT,
    };
    if (req.query.lt) params.lt = req.query.lt;
    if (req.query.hash) params.hash = req.query.hash;
    const { data } = await axios.get(`${TONCENTER_V2}/getTransactions`, {
      params,
      timeout: 7000,
    });
    return res.json(data);
  } catch {
    return res.json({ ok: true, result: [] });
  }
});

router.post('/api/v1/sendBoc', async (req, res) => {
  try {
    const { data } = await axios.post(`${TONCENTER_V2}/sendBoc`, { boc: req.body?.boc }, { timeout: 7000 });
    return res.json(data);
  } catch (err) {
    return res.status(400).json({ ok: false, error: err?.message || 'Broadcast failed' });
  }
});

// ---------------- CARDANO & KASPA ENDPOINTS ----------------

router.get('/api/v1/parameters', (req, res) => {
  res.json({ min_fee_a: 44, min_fee_b: 155381, coins_per_utxo_size: '4310', coinsPerUtxoWord: '34482' });
});

router.get('/api/v1/addresses/:address/utxos', async (req, res) => {
  const { platform, address } = req.params;
  if (platform === 'cardano') {
    try {
      const { data } = await axios.post(`${KOIOS_BASE}/address_utxos`, {
        _addresses: [address],
      }, { timeout: 6000 });
      const utxos = (Array.isArray(data) ? data : []).map((u) => ({
        txId: u.tx_hash,
        tx_hash: u.tx_hash,
        index: Number(u.tx_index || 0),
        value: String(u.value || '0'),
        address,
        tokens: [],
        confirmations: 10,
      }));
      return res.json(utxos);
    } catch {
      return res.json([]);
    }
  }
  if (platform === 'kaspa') {
    try {
      const { data } = await axios.get(`${KASPA_API}/addresses/${address}/utxos`, { timeout: 6000 });
      return res.json(Array.isArray(data) ? data : []);
    } catch {
      return res.json([]);
    }
  }
  res.json([]);
});

router.get('/api/v1/addresses/:address/transactions', async (req, res) => {
  const { platform, address } = req.params;
  if (platform === 'kaspa') {
    try {
      const { data } = await axios.get(`${KASPA_API}/addresses/${address}/full-transactions`, {
        params: { limit: 50, resolve_previous_outpoints: 'light' },
        timeout: 7000,
      });
      return res.json(Array.isArray(data) ? data : []);
    } catch {
      return res.json([]);
    }
  }
  if (platform === 'cardano') {
    try {
      const page = Number(req.query.page) || 0;
      const count = Number(req.query.count) || PAGE_LIMIT;
      const { data: txList } = await axios.post(`${KOIOS_BASE}/address_txs`, {
        _addresses: [address],
      }, { timeout: 6000 });
      const slice = (Array.isArray(txList) ? txList : []).slice(page * count, (page + 1) * count);
      if (!slice.length) return res.json([]);
      const { data: txInfos } = await axios.post(`${KOIOS_BASE}/tx_info`, {
        _tx_hashes: slice.map((t) => t.tx_hash),
      }, { timeout: 7000 });
      const mapped = (Array.isArray(txInfos) ? txInfos : []).map((t) => ({
        hash: t.tx_hash,
        fee: String(t.fee || '0'),
        includedAt: Number(t.tx_timestamp || Math.floor(Date.now() / 1000)),
        confirmations: 10,
        inputs: (t.inputs || []).map((i) => ({ address: i.payment_addr?.bech32 || '', value: String(i.value || '0') })),
        outputs: (t.outputs || []).map((o) => ({ address: o.payment_addr?.bech32 || '', value: String(o.value || '0') })),
      }));
      return res.json(mapped);
    } catch {
      return res.json([]);
    }
  }
  res.json([]);
});

// ---------------- SUI ENDPOINTS ----------------

router.get('/api/v1/token/:token/:address/objects', async (req, res) => {
  try {
    const { token, address } = req.params;
    const result = await suiRpc('suix_getCoins', [
      address,
      token,
      req.query.cursor || null,
      Number(req.query.limit) || PAGE_LIMIT,
    ]);
    return res.json(result || { data: [], hasNextPage: false, nextCursor: null });
  } catch {
    return res.json({ data: [], hasNextPage: false, nextCursor: null });
  }
});

router.get('/api/v1/address/:address/transactions', async (req, res) => {
  try {
    const address = req.params.address;
    const limit = Number(req.query.limit) || PAGE_LIMIT;
    const [fromRes, toRes] = await Promise.all([
      suiRpc('suix_queryTransactionBlocks', [
        { filter: { FromAddress: address }, options: { showInput: true, showEffects: true, showBalanceChanges: true } },
        req.query.cursor || null,
        limit,
        true,
      ]),
      suiRpc('suix_queryTransactionBlocks', [
        { filter: { ToAddress: address }, options: { showInput: true, showEffects: true, showBalanceChanges: true } },
        req.query.cursor || null,
        limit,
        true,
      ]),
    ]);
    const seen = new Map();
    for (const block of [...(fromRes?.data || []), ...(toRes?.data || [])]) {
      if (!block?.digest || seen.has(block.digest)) continue;
      const gasUsed = block.effects?.gasUsed;
      const fee = gasUsed
        ? (BigInt(gasUsed.computationCost || 0) + BigInt(gasUsed.storageCost || 0) - BigInt(gasUsed.storageRebate || 0)).toString()
        : '0';
      const balanceChanges = (block.balanceChanges || []).map((bc) => ({
        coinType: bc.coinType,
        owner: bc.owner?.AddressOwner || '',
        amount: String(Math.abs(Number(bc.amount || 0))),
      }));
      seen.set(block.digest, {
        id: block.digest,
        sender: block.transaction?.data?.sender || '',
        status: block.effects?.status?.status === 'success' ? 'SUCCESS' : 'FAILURE',
        timestamp: String(block.timestampMs || Date.now()),
        fee: BigInt(fee) < 0n ? '0' : fee,
        balanceChanges,
      });
    }
    const transactions = [...seen.values()].sort((a, b) => Number(b.timestamp) - Number(a.timestamp));
    return res.json({
      transactions: transactions.slice(0, limit),
      hasMore: Boolean(fromRes?.hasNextPage || toRes?.hasNextPage),
      cursor: fromRes?.nextCursor || toRes?.nextCursor || null,
    });
  } catch {
    return res.json({ transactions: [], hasMore: false, cursor: null });
  }
});

// ---------------- KASPA ENDPOINTS ----------------

router.get('/api/v1/addresses/:addresses/active', async (req, res) => {
  const addresses = (req.params.addresses || '').split(',').map((a) => a.trim()).filter(Boolean);
  try {
    const { data } = await axios.post(`${KASPA_API}/addresses/active`, { addresses }, { timeout: 6000 });
    if (Array.isArray(data)) return res.json(data);
  } catch {
    // ignore
  }
  res.json(addresses.map((address) => ({ address, active: false })));
});

router.get('/api/v1/info/feerates', (req, res) => {
  res.json([
    { name: 'minimum', value: '1' },
    { name: 'default', value: '1' },
    { name: 'fastest', value: '2' },
  ]);
});

async function resolveEvmToken(platform, address) {
  const [nameHex, symbolHex, decimalsHex, gt, dsPairs] = await Promise.all([
    evmRpc(platform, 'eth_call', [{ to: address, data: '0x06fdde03' }, 'latest']).catch(() => null),
    evmRpc(platform, 'eth_call', [{ to: address, data: '0x95d89b41' }, 'latest']).catch(() => null),
    evmRpc(platform, 'eth_call', [{ to: address, data: '0x313ce567' }, 'latest']).catch(() => null),
    fetchGeckoTerminalToken(platform, address),
    fetchDexScreenerTokenPairs(platform, address),
  ]);

  const dsToken = dsPairs.find((p) => normalizeAddress(platform, p?.baseToken?.address) === address.toLowerCase());
  const name = decodeAbiString(nameHex) || gt?.name || dsToken?.baseToken?.name || '';
  const symbol = decodeAbiString(symbolHex) || gt?.symbol || dsToken?.baseToken?.symbol || '';
  const rpcDecimals = decodeAbiUint(decimalsHex);
  const decimals = rpcDecimals ?? gt?.decimals ?? (name || symbol ? 18 : undefined);
  const logo = gt?.logo || sanitizeLogoUrl(dsToken?.info?.imageUrl);

  if ((!symbol && !name) || decimals === undefined) return null;
  return {
    name: name || symbol,
    symbol: symbol || name,
    decimals,
    ...(logo ? { logo } : {}),
  };
}

async function resolveSolanaToken(address) {
  const [acct, gt, dsPairs, jup] = await Promise.all([
    solanaRpc('getAccountInfo', [address, { encoding: 'jsonParsed' }]).catch(() => null),
    fetchGeckoTerminalToken('solana', address),
    fetchDexScreenerTokenPairs('solana', address),
    axios.get(`https://tokens.jup.ag/token/${encodeURIComponent(address)}`, { timeout: 4500 })
      .then((r) => r.data)
      .catch(() => null),
  ]);

  const parsed = acct?.value?.data?.parsed;
  const program = acct?.value?.data?.program;
  const isValidMint = Boolean(
    parsed?.type === 'mint'
    && (program === 'spl-token' || program === 'spl-token-2022')
  );
  const onChainDecimals = isValidMint && Number.isInteger(Number(parsed?.info?.decimals))
    ? Number(parsed.info.decimals)
    : undefined;

  // Check Token-2022 embedded metadata extension if present
  const extMeta = Array.isArray(parsed?.info?.extensions)
    ? parsed.info.extensions.find((e) => e?.extension === 'tokenMetadata')?.state
    : null;

  const dsToken = dsPairs.find((p) => p?.baseToken?.address === address);
  let name = extMeta?.name || gt?.name || dsToken?.baseToken?.name || jup?.name || '';
  let symbol = extMeta?.symbol || gt?.symbol || dsToken?.baseToken?.symbol || jup?.symbol || '';
  const decimals = onChainDecimals ?? gt?.decimals ?? (Number.isInteger(Number(jup?.decimals)) ? Number(jup.decimals) : undefined);
  const logo = gt?.logo || sanitizeLogoUrl(dsToken?.info?.imageUrl) || sanitizeLogoUrl(jup?.logoURI);

  if (!isValidMint && (!name && !symbol)) {
    return null;
  }
  if (decimals === undefined) {
    return null;
  }
  if (!name && !symbol && isValidMint) {
    const short = address.slice(0, 6);
    name = `SPL ${short}`;
    symbol = short.toUpperCase();
  }
  return {
    name: String(name || symbol).trim(),
    symbol: String(symbol || name).trim(),
    decimals,
    ...(logo ? { logo } : {}),
  };
}

async function triggerTronConstant(contractAddress, selector) {
  try {
    const { data } = await axios.post(`${TRONGRID_BASE}/wallet/triggerconstantcontract`, {
      owner_address: 'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb',
      contract_address: contractAddress,
      function_selector: selector,
      visible: true,
    }, { timeout: 5500 });
    if (data?.result?.result && Array.isArray(data.constant_result) && data.constant_result[0]) {
      return `0x${data.constant_result[0]}`;
    }
    return null;
  } catch {
    return null;
  }
}

async function resolveTronToken(address) {
  const [nameHex, symbolHex, decimalsHex, gt, dsPairs] = await Promise.all([
    triggerTronConstant(address, 'name()'),
    triggerTronConstant(address, 'symbol()'),
    triggerTronConstant(address, 'decimals()'),
    fetchGeckoTerminalToken('tron', address),
    fetchDexScreenerTokenPairs('tron', address),
  ]);
  const dsToken = dsPairs.find((p) => p?.baseToken?.address === address);
  const name = decodeAbiString(nameHex) || gt?.name || dsToken?.baseToken?.name || '';
  const symbol = decodeAbiString(symbolHex) || gt?.symbol || dsToken?.baseToken?.symbol || '';
  const rpcDecimals = decodeAbiUint(decimalsHex);
  const decimals = rpcDecimals ?? gt?.decimals ?? (name || symbol ? 6 : undefined);
  const logo = gt?.logo || sanitizeLogoUrl(dsToken?.info?.imageUrl);
  if ((!symbol && !name) || decimals === undefined) return null;
  return {
    name: name || symbol,
    symbol: symbol || name,
    decimals,
    ...(logo ? { logo } : {}),
  };
}

async function resolveSuiToken(address) {
  const [meta, supply, gt, dsPairs] = await Promise.all([
    suiRpc('suix_getCoinMetadata', [address]).catch(() => null),
    suiRpc('suix_getTotalSupply', [address]).catch(() => null),
    fetchGeckoTerminalToken('sui', address),
    fetchDexScreenerTokenPairs('sui', address),
  ]);
  const dsToken = dsPairs.find((p) => p?.baseToken?.address === address);
  const parts = address.split('::');
  const typeSymbol = parts[2] ? parts[2].replace(/[^A-Za-z0-9_]/g, '').slice(0, 16) : '';
  const name = meta?.name || gt?.name || dsToken?.baseToken?.name || (supply ? typeSymbol : '');
  const symbol = meta?.symbol || gt?.symbol || dsToken?.baseToken?.symbol || (supply ? typeSymbol : '');
  const decimals = Number.isInteger(Number(meta?.decimals))
    ? Number(meta.decimals)
    : (gt?.decimals ?? (supply ? 9 : undefined));
  const logo = sanitizeLogoUrl(meta?.iconUrl) || gt?.logo || sanitizeLogoUrl(dsToken?.info?.imageUrl);
  if ((!symbol && !name) || decimals === undefined) return null;
  return {
    name: name || symbol,
    symbol: symbol || name,
    decimals,
    ...(logo ? { logo } : {}),
  };
}

async function resolveToncoinToken(address) {
  const [tcRes, tonApiRes, gt, dsPairs] = await Promise.all([
    axios.get(`${TONCENTER_V3}/jetton/masters`, { params: { address }, timeout: 5500 })
      .then((r) => r.data?.jetton_masters?.[0])
      .catch(() => null),
    axios.get(`https://tonapi.io/v2/jettons/${encodeURIComponent(address)}`, { timeout: 5500 })
      .then((r) => r.data?.metadata)
      .catch(() => null),
    fetchGeckoTerminalToken('toncoin', address),
    fetchDexScreenerTokenPairs('toncoin', address),
  ]);

  let uriMeta = null;
  const content = tcRes?.jetton_content;
  if (content?.uri && !content?.symbol && !tonApiRes?.symbol && /^https?:\/\//i.test(content.uri)) {
    uriMeta = await axios.get(content.uri, { timeout: 4000 }).then((r) => r.data).catch(() => null);
  }

  const dsToken = dsPairs.find((p) => p?.baseToken?.address === address);
  const name = tonApiRes?.name || content?.name || uriMeta?.name || gt?.name || dsToken?.baseToken?.name || '';
  const symbol = tonApiRes?.symbol || content?.symbol || uriMeta?.symbol || gt?.symbol || dsToken?.baseToken?.symbol || '';
  const rawDec = tonApiRes?.decimals ?? content?.decimals ?? uriMeta?.decimals ?? gt?.decimals;
  const decimals = rawDec !== undefined && Number.isInteger(Number(rawDec))
    ? Number(rawDec)
    : (name || symbol ? 9 : undefined);
  const logo = sanitizeLogoUrl(tonApiRes?.image)
    || sanitizeLogoUrl(content?.image)
    || sanitizeLogoUrl(uriMeta?.image)
    || gt?.logo
    || sanitizeLogoUrl(dsToken?.info?.imageUrl);

  if ((!symbol && !name) || decimals === undefined) return null;
  return {
    name: name || symbol,
    symbol: symbol || name,
    decimals,
    ...(logo ? { logo } : {}),
  };
}

export async function resolveTokenMetadata(platform, rawAddress) {
  const address = normalizeAddress(platform, rawAddress);
  if (!isValidPlatformAddress(platform, address)) {
    return null;
  }
  const cached = getCachedTokenMeta(platform, address);
  if (cached) return cached;

  let result = null;
  if (EVM_RPCS[platform]) {
    result = await resolveEvmToken(platform, address);
  } else if (platform === 'solana') {
    result = await resolveSolanaToken(address);
  } else if (platform === 'tron') {
    result = await resolveTronToken(address);
  } else if (platform === 'sui') {
    result = await resolveSuiToken(address);
  } else if (platform === 'toncoin') {
    result = await resolveToncoinToken(address);
  }

  if (result) {
    setCachedTokenMeta(platform, address, result);
  }
  return result;
}

// Token metadata endpoint for custom token lookup (EVM, Tron, Sui, Toncoin)
router.get('/api/v1/token/:address', async (req, res) => {
  const { platform, address } = req.params;
  const meta = await resolveTokenMetadata(platform, address);
  if (!meta) {
    return res.status(404).json({ error: 'Token not found' });
  }
  return res.json(meta);
});

// Solana custom token metadata endpoint
router.get('/api/v2/token/:address', async (req, res) => {
  const { platform, address } = req.params;
  const meta = await resolveTokenMetadata(platform || 'solana', address);
  if (!meta) {
    return res.status(404).json({ error: 'Token not found' });
  }
  return res.json(meta);
});

router.all('*', (req, res) => {
  res.status(501).json({ error: `Node operation not configured for ${req.params.platform}` });
});

export default router;

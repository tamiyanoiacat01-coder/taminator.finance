import { hex } from '@scure/base';

export const EVM_CHAINS = [
  {
    chainId: 56,
    hexChainId: '0x38',
    platform: 'binance-smart-chain',
    cryptoId: 'binance-coin@binance-smart-chain',
    name: 'BNB Smart Chain',
    shortName: 'BSC',
    symbol: 'BNB',
    decimals: 18,
  },
  {
    chainId: 1,
    hexChainId: '0x1',
    platform: 'ethereum',
    cryptoId: 'ethereum@ethereum',
    name: 'Ethereum',
    shortName: 'ETH',
    symbol: 'ETH',
    decimals: 18,
  },
  {
    chainId: 137,
    hexChainId: '0x89',
    platform: 'polygon',
    cryptoId: 'polygon@polygon',
    name: 'Polygon',
    shortName: 'Polygon',
    symbol: 'POL',
    decimals: 18,
  },
  {
    chainId: 42161,
    hexChainId: '0xa4b1',
    platform: 'arbitrum',
    cryptoId: 'ethereum@arbitrum',
    name: 'Arbitrum One',
    shortName: 'Arbitrum',
    symbol: 'ETH',
    decimals: 18,
  },
  {
    chainId: 10,
    hexChainId: '0xa',
    platform: 'optimism',
    cryptoId: 'ethereum@optimism',
    name: 'OP Mainnet',
    shortName: 'Optimism',
    symbol: 'ETH',
    decimals: 18,
  },
  {
    chainId: 8453,
    hexChainId: '0x2105',
    platform: 'base',
    cryptoId: 'ethereum@base',
    name: 'Base',
    shortName: 'Base',
    symbol: 'ETH',
    decimals: 18,
  },
  {
    chainId: 43114,
    hexChainId: '0xa86a',
    platform: 'avalanche-c-chain',
    cryptoId: 'avalanche@avalanche-c-chain',
    name: 'Avalanche C-Chain',
    shortName: 'Avalanche',
    symbol: 'AVAX',
    decimals: 18,
  },
  {
    chainId: 146,
    hexChainId: '0x92',
    platform: 'sonic',
    cryptoId: 'sonic@sonic',
    name: 'Sonic',
    shortName: 'Sonic',
    symbol: 'S',
    decimals: 18,
  },
  {
    chainId: 250,
    hexChainId: '0xfa',
    platform: 'fantom',
    cryptoId: 'fantom@fantom',
    name: 'Fantom',
    shortName: 'Fantom',
    symbol: 'FTM',
    decimals: 18,
  },
  {
    chainId: 61,
    hexChainId: '0x3d',
    platform: 'ethereum-classic',
    cryptoId: 'ethereum-classic@ethereum-classic',
    name: 'Ethereum Classic',
    shortName: 'ETC',
    symbol: 'ETC',
    decimals: 18,
  },
];

export const DEFAULT_EVM_CHAIN_ID = 56; // BNB Smart Chain

export function parseChainId(value) {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^0x[0-9a-f]+$/i.test(trimmed)) {
      return parseInt(trimmed, 16);
    }
    if (/^\d+$/.test(trimmed)) {
      return parseInt(trimmed, 10);
    }
  }
  return null;
}

export function getChainById(chainIdInput) {
  const num = parseChainId(chainIdInput);
  if (!num) return undefined;
  return EVM_CHAINS.find((c) => c.chainId === num);
}

export function extractSiteOrigin(rawUrl) {
  try {
    return new URL(rawUrl).origin;
  } catch {
    return rawUrl || 'Unknown site';
  }
}

export function rpcError(code, message, data) {
  const err = { code, message };
  if (data !== undefined) err.data = data;
  return err;
}

export function formatBigIntUnits(rawValue, decimals = 18, maxFractionDigits = 6) {
  let val = 0n;
  try {
    val = typeof rawValue === 'bigint' ? rawValue : BigInt(rawValue || 0);
  } catch {
    return '0';
  }
  if (val === 0n) return '0';
  const neg = val < 0n;
  const abs = neg ? -val : val;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  const rem = abs % base;
  if (rem === 0n) {
    return `${neg ? '-' : ''}${whole.toString()}`;
  }
  const fracStr = rem
    .toString()
    .padStart(decimals, '0')
    .slice(0, maxFractionDigits)
    .replace(/0+$/, '');
  return `${neg ? '-' : ''}${whole.toString()}${fracStr ? `.${fracStr}` : ''}`;
}

export function decodePersonalSignMessage(msg) {
  if (typeof msg !== 'string') return '';
  if (msg.startsWith('0x') && msg.length > 2 && msg.length % 2 === 0 && /^0x[0-9a-fA-F]+$/.test(msg)) {
    try {
      const bytes = hex.decode(msg.slice(2));
      const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      // Only show decoded text if it contains mostly printable characters
      if (!/[\x00-\x08\x0e-\x1f]/.test(decoded)) {
        return decoded;
      }
    } catch {
      // fall through to raw hex
    }
  }
  return msg;
}

export function describeTxCalldata(dataHex) {
  if (!dataHex || dataHex === '0x') {
    return 'Native Coin Transfer';
  }
  const selector = String(dataHex).slice(0, 10).toLowerCase();
  const KNOWN_SELECTORS = {
    '0x095ea7b3': 'Token Approval (ERC-20 / BEP-20 approve)',
    '0xa9059cbb': 'Token Transfer (ERC-20 / BEP-20 transfer)',
    '0x23b872dd': 'Token TransferFrom',
    '0xd0e30db0': 'Wrap Native Coin (deposit)',
    '0x2e1a7d4d': 'Unwrap Native Coin (withdraw)',
    '0x38ed1739': 'DEX Swap (swapExactTokensForTokens)',
    '0x7ff36ab5': 'DEX Swap (swapExactETHForTokens)',
    '0x18cbafe5': 'DEX Swap (swapExactTokensForETH)',
    '0x5c11d795': 'DEX Swap (swapExactTokensForTokensSupportingFeeOnTransferTokens)',
    '0xb6f9de95': 'DEX Swap (swapExactETHForTokensSupportingFeeOnTransferTokens)',
    '0x791ac947': 'DEX Swap (swapExactTokensForETHSupportingFeeOnTransferTokens)',
    '0xe8e33700': 'Add Liquidity',
    '0xf305d719': 'Add Liquidity (Native)',
    '0xbaa2abde': 'Remove Liquidity',
    '0x02751cec': 'Remove Liquidity (Native)',
    '0xac9650d8': 'Multicall Transaction',
    '0x5ae401dc': 'DEX Multicall Swap',
  };
  return KNOWN_SELECTORS[selector] || `Smart Contract Call (${selector})`;
}

export async function callEvmRpc(platform, method, params = []) {
  const response = await fetch(`/api/node/${encodeURIComponent(platform)}/api/v1/rpc`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params }),
  });
  const payload = await response.json();
  if (payload?.error) {
    const err = new Error(payload.error.message || 'RPC error');
    err.code = payload.error.code || -32603;
    err.data = payload.error.data;
    throw err;
  }
  return payload?.result;
}

export function needsSeedToInitializeChain(account, chainId) {
  const chain = getChainById(chainId);
  if (!chain) return false;
  if (account.hasWallet(chain.cryptoId)) return false;
  return !account.clientStorage.hasPublicKey(chain.platform);
}

export async function ensureEvmWallet(account, chainId, walletSeed) {
  const chain = getChainById(chainId);
  if (!chain) {
    throw rpcError(4902, `Unsupported chain ID: ${chainId}`);
  }
  let wallet = account.wallet(chain.cryptoId);
  if (!wallet) {
    const crypto = account.cryptoDB.get(chain.cryptoId);
    if (!crypto) {
      throw rpcError(4902, `Network ${chain.name} is not available`);
    }
    await account.addWallet(crypto, walletSeed);
    wallet = account.wallet(chain.cryptoId);
  }
  if (!wallet) {
    throw rpcError(4100, `Could not initialize ${chain.name} wallet`);
  }
  return wallet;
}

export async function prepareTxPreview(chain, wallet, txParams = {}) {
  const from = wallet.address;
  const to = txParams.to || '';
  const data = txParams.data || '0x';
  let valueWei = 0n;
  try {
    valueWei = txParams.value ? BigInt(txParams.value) : 0n;
  } catch {
    valueWei = 0n;
  }

  let gasLimit = null;
  if (txParams.gas || txParams.gasLimit) {
    try {
      gasLimit = BigInt(txParams.gas || txParams.gasLimit);
    } catch {
      gasLimit = null;
    }
  }

  let gasPriceWei = null;
  try {
    const hexGasPrice = await callEvmRpc(chain.platform, 'eth_gasPrice', []);
    if (hexGasPrice) gasPriceWei = BigInt(hexGasPrice);
  } catch {
    gasPriceWei = null;
  }

  if (!gasLimit) {
    try {
      const estHex = await callEvmRpc(chain.platform, 'eth_estimateGas', [{
        from,
        ...(to ? { to } : {}),
        ...(valueWei > 0n ? { value: `0x${valueWei.toString(16)}` } : {}),
        ...(data && data !== '0x' ? { data } : {}),
      }]);
      if (estHex) {
        const estimated = BigInt(estHex);
        // Add 20% gas buffer for DEX swap safety
        gasLimit = (estimated * 120n) / 100n;
        if (gasLimit < 21000n) gasLimit = 21000n;
      }
    } catch {
      gasLimit = data && data !== '0x' ? wallet.gasLimitSmartContract : 21000n;
    }
  }

  if (!gasLimit) {
    gasLimit = data && data !== '0x' ? wallet.gasLimitSmartContract : 21000n;
  }
  if (!gasPriceWei) {
    gasPriceWei = 1000000000n;
  }

  const feeWei = gasLimit * gasPriceWei;
  return {
    from,
    to,
    valueWei,
    valueFormatted: `${formatBigIntUnits(valueWei, chain.decimals, 6)} ${chain.symbol}`,
    gasLimit,
    gasLimitFormatted: gasLimit.toString(),
    feeFormatted: `${formatBigIntUnits(feeWei, chain.decimals, 6)} ${chain.symbol}`,
    actionLabel: describeTxCalldata(data),
    hasData: Boolean(data && data !== '0x'),
    dataHex: data,
    normalizedTx: {
      from,
      to,
      value: `0x${valueWei.toString(16)}`,
      data,
      gas: `0x${gasLimit.toString(16)}`,
    },
  };
}

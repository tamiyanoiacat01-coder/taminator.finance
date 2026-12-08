import crypto from 'node:crypto';
import axios from 'axios';

const NATIVE_TOKEN_KYBER = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';
const NATIVE_TOKEN_LIFI = '0x0000000000000000000000000000000000000000';
const DUMMY_EVM_ADDRESS = '0x7fe33da42015b2876e16a3d5b3cd34a0b7c80874';
const PANCAKE_V2_ROUTER = '0x10ED43C718714eb63d5aA57B78B54704E256024E';
const MAX_UINT256_HEX = 'f'.repeat(64);

const EVM_CHAINS = {
  'binance-smart-chain': {
    chainId: 56,
    kyberChain: 'bsc',
    wrapped: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c',
    pancakeRouter: PANCAKE_V2_ROUTER,
    explorerTx: 'https://bscscan.com/tx/',
    rpcs: [
      'https://bsc-rpc.publicnode.com',
      'https://bsc-dataseed1.binance.org',
      'https://bsc-dataseed2.binance.org',
    ],
  },
  ethereum: {
    chainId: 1,
    kyberChain: 'ethereum',
    wrapped: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
    explorerTx: 'https://etherscan.io/tx/',
    rpcs: [
      'https://ethereum-rpc.publicnode.com',
      'https://eth.llamarpc.com',
    ],
  },
  polygon: {
    chainId: 137,
    kyberChain: 'polygon',
    wrapped: '0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270',
    explorerTx: 'https://polygonscan.com/tx/',
    rpcs: [
      'https://polygon-bor-rpc.publicnode.com',
    ],
  },
  arbitrum: {
    chainId: 42161,
    kyberChain: 'arbitrum',
    wrapped: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1',
    explorerTx: 'https://arbiscan.io/tx/',
    rpcs: [
      'https://arbitrum-one-rpc.publicnode.com',
    ],
  },
  optimism: {
    chainId: 10,
    kyberChain: 'optimism',
    wrapped: '0x4200000000000000000000000000000000000006',
    explorerTx: 'https://optimistic.etherscan.io/tx/',
    rpcs: [
      'https://optimism-rpc.publicnode.com',
    ],
  },
  base: {
    chainId: 8453,
    kyberChain: 'base',
    wrapped: '0x4200000000000000000000000000000000000006',
    explorerTx: 'https://basescan.org/tx/',
    rpcs: [
      'https://base-rpc.publicnode.com',
    ],
  },
  'avalanche-c-chain': {
    chainId: 43114,
    kyberChain: 'avalanche',
    wrapped: '0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7',
    explorerTx: 'https://snowtrace.io/tx/',
    rpcs: [
      'https://avalanche-c-chain-rpc.publicnode.com',
    ],
  },
};

const EXOLIX_NETWORK_MAP = {
  bitcoin: 'BTC',
  litecoin: 'LTC',
  dogecoin: 'DOGE',
  'bitcoin-cash': 'BCH',
  dash: 'DASH',
  zcash: 'ZEC',
  monero: 'XMR',
  ethereum: 'ETH',
  'binance-smart-chain': 'BSC',
  polygon: 'MATIC',
  arbitrum: 'ARBITRUM',
  optimism: 'OPTIMISM',
  base: 'BASE',
  'avalanche-c-chain': 'AVAXC',
  fantom: 'FTM',
  sonic: 'S',
  solana: 'SOL',
  tron: 'TRX',
  ripple: 'XRP',
  stellar: 'XLM',
  toncoin: 'TON',
  cardano: 'ADA',
  sui: 'SUI',
  kaspa: 'KAS',
  eos: 'EOS',
};

const EXOLIX_SYMBOL_OVERRIDES = {
  'polygon@polygon': 'POL',
  'avalanche@avalanche-c-chain': 'AVAX',
  'binance-coin@binance-smart-chain': 'BNB',
};

function parseUnits(amountStr, decimals) {
  const str = String(amountStr ?? '').trim();
  if (!/^\d+(\.\d+)?$/.test(str)) {
    throw new Error('AmountError');
  }
  const [intPart, fracPart = ''] = str.split('.');
  const dec = Number(decimals) || 0;
  const paddedFrac = fracPart.slice(0, dec).padEnd(dec, '0');
  const combined = `${intPart}${paddedFrac}`.replace(/^0+(?=\d)/, '');
  return BigInt(combined || '0');
}

function formatUnits(valueBigInt, decimals) {
  const dec = Number(decimals) || 0;
  const v = BigInt(valueBigInt);
  if (dec === 0) return v.toString();
  const str = v.toString().padStart(dec + 1, '0');
  const intPart = str.slice(0, str.length - dec);
  const fracPart = str.slice(str.length - dec).replace(/0+$/, '');
  return fracPart ? `${intPart}.${fracPart}` : intPart;
}

function pad32(hexWithoutPrefix) {
  return hexWithoutPrefix.toLowerCase().replace(/^0x/, '').padStart(64, '0');
}

function encodeUint256(val) {
  return BigInt(val).toString(16).padStart(64, '0');
}

function encodeAddress(addr) {
  return pad32(addr);
}

async function evmRpc(platform, method, params = []) {
  const chain = EVM_CHAINS[platform];
  if (!chain?.rpcs?.length) return null;
  for (const rpcUrl of chain.rpcs) {
    try {
      const { data } = await axios.post(
        rpcUrl,
        { jsonrpc: '2.0', id: 1, method, params },
        { timeout: 8000 }
      );
      if (data && 'result' in data && !data.error) {
        return data.result;
      }
    } catch {
      // try next RPC
    }
  }
  return null;
}

async function checkErc20Allowance(platform, tokenAddress, ownerAddress, spenderAddress) {
  if (!/^0x[a-fA-F0-9]{40}$/.test(tokenAddress) || !/^0x[a-fA-F0-9]{40}$/.test(ownerAddress)) {
    return 0n;
  }
  const data = `0xdd62ed3e${encodeAddress(ownerAddress)}${encodeAddress(spenderAddress)}`;
  const res = await evmRpc(platform, 'eth_call', [{ to: tokenAddress, data }, 'latest']);
  if (!res || res === '0x') return 0n;
  try {
    return BigInt(res);
  } catch {
    return 0n;
  }
}

function buildApproveTx(tokenAddress, spenderAddress, ownerAddress) {
  return {
    from: ownerAddress,
    to: tokenAddress,
    value: '0',
    data: `0x095ea7b3${encodeAddress(spenderAddress)}${MAX_UINT256_HEX}`,
    gas: '85000',
  };
}

function addGasBuffer(rawGas, fallback = 320000n) {
  try {
    const base = rawGas ? BigInt(rawGas) : fallback;
    const buffered = (base * 130n) / 100n;
    return (buffered > 220000n ? buffered : 220000n).toString();
  } catch {
    return fallback.toString();
  }
}

async function kyberGetRoute({ platform, fromCrypto, toCrypto, amountWei }) {
  const chain = EVM_CHAINS[platform];
  if (!chain) return null;
  const tokenIn = fromCrypto.type === 'coin' ? NATIVE_TOKEN_KYBER : fromCrypto.address;
  const tokenOut = toCrypto.type === 'coin' ? NATIVE_TOKEN_KYBER : toCrypto.address;
  if (!tokenIn || !tokenOut) return null;

  const { data } = await axios.get(
    `https://aggregator-api.kyberswap.com/${chain.kyberChain}/api/v1/routes`,
    {
      params: {
        tokenIn,
        tokenOut,
        amountIn: amountWei.toString(),
      },
      headers: {
        'x-client-id': 'taminator-wallet',
      },
      timeout: 8000,
    }
  );
  const summary = data?.data?.routeSummary;
  if (!summary?.amountOut) return null;
  return {
    dexEngine: 'kyberswap',
    amountOutWei: BigInt(summary.amountOut),
    routeSummary: summary,
    routerAddress: data?.data?.routerAddress,
    gas: addGasBuffer(summary.gas, 320000n),
  };
}

async function kyberBuildRoute({ platform, routeSummary, sender, recipient }) {
  const chain = EVM_CHAINS[platform];
  const { data } = await axios.post(
    `https://aggregator-api.kyberswap.com/${chain.kyberChain}/api/v1/route/build`,
    {
      routeSummary,
      sender,
      recipient,
      slippageTolerance: 250, // 2.5%
      enableGasEstimation: false,
    },
    {
      headers: {
        'x-client-id': 'taminator-wallet',
      },
      timeout: 8000,
    }
  );
  if (!data?.data?.data || !data?.data?.routerAddress) {
    throw new Error(data?.message || 'Unable to build swap transaction');
  }
  return {
    routerAddress: data.data.routerAddress,
    data: data.data.data,
    value: data.data.transactionValue ? BigInt(data.data.transactionValue).toString() : '0',
    gas: addGasBuffer(data.data.gas, 350000n),
    amountOutWei: BigInt(data.data.amountOut || routeSummary.amountOut),
  };
}

function encodeGetAmountsOut(amountInWei, path) {
  // selector 0xd06ca61f: getAmountsOut(uint256,address[])
  return [
    '0xd06ca61f',
    encodeUint256(amountInWei),
    encodeUint256(64n), // offset to path array
    encodeUint256(BigInt(path.length)),
    ...path.map(encodeAddress),
  ].join('');
}

function decodeLastUint256FromDynamicArray(hexResult) {
  if (!hexResult || hexResult === '0x' || hexResult.length < 194) return null;
  const clean = hexResult.slice(2);
  const lenHex = clean.slice(64, 128);
  const count = Number(BigInt(`0x${lenHex}`));
  if (!count || clean.length < 128 + count * 64) return null;
  const lastWord = clean.slice(128 + (count - 1) * 64, 128 + count * 64);
  return BigInt(`0x${lastWord}`);
}

async function pancakeV2Estimate({ fromCrypto, toCrypto, amountWei }) {
  const chain = EVM_CHAINS['binance-smart-chain'];
  const addrIn = fromCrypto.type === 'coin' ? chain.wrapped : fromCrypto.address;
  const addrOut = toCrypto.type === 'coin' ? chain.wrapped : toCrypto.address;
  if (!addrIn || !addrOut || addrIn.toLowerCase() === addrOut.toLowerCase()) return null;

  const candidatePaths = [];
  if (fromCrypto.type === 'coin' || toCrypto.type === 'coin') {
    candidatePaths.push([addrIn, addrOut]);
  } else {
    candidatePaths.push([addrIn, addrOut]);
    candidatePaths.push([addrIn, chain.wrapped, addrOut]);
  }

  let best = null;
  for (const path of candidatePaths) {
    const callData = encodeGetAmountsOut(amountWei, path);
    const res = await evmRpc('binance-smart-chain', 'eth_call', [
      { to: chain.pancakeRouter, data: callData },
      'latest',
    ]);
    const amountOutWei = decodeLastUint256FromDynamicArray(res);
    if (amountOutWei && amountOutWei > 0n && (!best || amountOutWei > best.amountOutWei)) {
      best = {
        dexEngine: 'pancakev2',
        amountOutWei,
        path,
        routerAddress: chain.pancakeRouter,
        gas: '280000',
      };
    }
  }
  return best;
}

function encodePancakeSwapTx({ fromCrypto, toCrypto, amountInWei, minAmountOutWei, path, recipient }) {
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 1200);
  if (fromCrypto.type === 'coin') {
    // swapExactETHForTokensSupportingFeeOnTransferTokens(uint amountOutMin, address[] path, address to, uint deadline) -> 0xb6f9de95
    const data = [
      '0xb6f9de95',
      encodeUint256(minAmountOutWei),
      encodeUint256(128n),
      encodeAddress(recipient),
      encodeUint256(deadline),
      encodeUint256(BigInt(path.length)),
      ...path.map(encodeAddress),
    ].join('');
    return {
      routerAddress: PANCAKE_V2_ROUTER,
      data,
      value: amountInWei.toString(),
      gas: '320000',
    };
  }
  if (toCrypto.type === 'coin') {
    // swapExactTokensForETHSupportingFeeOnTransferTokens(uint amountIn, uint amountOutMin, address[] path, address to, uint deadline) -> 0x791ac947
    const data = [
      '0x791ac947',
      encodeUint256(amountInWei),
      encodeUint256(minAmountOutWei),
      encodeUint256(160n),
      encodeAddress(recipient),
      encodeUint256(deadline),
      encodeUint256(BigInt(path.length)),
      ...path.map(encodeAddress),
    ].join('');
    return {
      routerAddress: PANCAKE_V2_ROUTER,
      data,
      value: '0',
      gas: '340000',
    };
  }
  // swapExactTokensForTokensSupportingFeeOnTransferTokens(uint amountIn, uint amountOutMin, address[] path, address to, uint deadline) -> 0x5c11d795
  const data = [
    '0x5c11d795',
    encodeUint256(amountInWei),
    encodeUint256(minAmountOutWei),
    encodeUint256(160n),
    encodeAddress(recipient),
    encodeUint256(deadline),
    encodeUint256(BigInt(path.length)),
    ...path.map(encodeAddress),
  ].join('');
  return {
    routerAddress: PANCAKE_V2_ROUTER,
    data,
    value: '0',
    gas: '360000',
  };
}

async function lifiGetQuote({ fromCrypto, toCrypto, amountWei, fromAddress, toAddress }) {
  const fromChain = EVM_CHAINS[fromCrypto.platform];
  const toChain = EVM_CHAINS[toCrypto.platform];
  if (!fromChain || !toChain) return null;

  const fromToken = fromCrypto.type === 'coin' ? NATIVE_TOKEN_LIFI : fromCrypto.address;
  const toToken = toCrypto.type === 'coin' ? NATIVE_TOKEN_LIFI : toCrypto.address;
  if (!fromToken || !toToken) return null;

  const params = {
    fromChain: fromChain.chainId,
    toChain: toChain.chainId,
    fromToken,
    toToken,
    fromAmount: amountWei.toString(),
    fromAddress: /^0x[a-fA-F0-9]{40}$/.test(fromAddress || '') ? fromAddress : DUMMY_EVM_ADDRESS,
    slippage: 0.025,
  };
  if (/^0x[a-fA-F0-9]{40}$/.test(toAddress || '')) {
    params.toAddress = toAddress;
  }

  const { data } = await axios.get('https://li.quest/v1/quote', {
    params,
    timeout: 12000,
  });
  if (!data?.estimate?.toAmount || !data?.transactionRequest?.to) return null;
  return {
    dexEngine: 'lifi',
    amountOutWei: BigInt(data.estimate.toAmount),
    approvalAddress: data.estimate.approvalAddress || data.transactionRequest.to,
    gas: addGasBuffer(data.transactionRequest.gasLimit, 420000n),
    quote: data,
  };
}

function toExolixCrypto(cryptoObj) {
  if (!cryptoObj || cryptoObj.custom) return null;
  const network = EXOLIX_NETWORK_MAP[cryptoObj.platform];
  if (!network) return null;
  const code = EXOLIX_SYMBOL_OVERRIDES[cryptoObj._id] || cryptoObj.symbol;
  if (!code) return null;
  return { code, network };
}

async function exolixEstimate({ fromCrypto, toCrypto, amountStr }) {
  const fromExo = toExolixCrypto(fromCrypto);
  const toExo = toExolixCrypto(toCrypto);
  if (!fromExo || !toExo) return null;

  try {
    const { data } = await axios.get('https://exolix.com/api/v2/rate', {
      params: {
        coinFrom: fromExo.code,
        networkFrom: fromExo.network,
        coinTo: toExo.code,
        networkTo: toExo.network,
        amount: amountStr,
        rateType: 'float',
      },
      timeout: 8000,
    });
    if (data?.toAmount > 0) {
      return {
        provider: 'direct',
        mode: 'exolix',
        result: String(data.toAmount),
      };
    }
    return null;
  } catch (err) {
    const errData = err?.response?.data;
    if (errData?.minAmount !== undefined && Number(amountStr) < Number(errData.minAmount)) {
      return { error: 'SmallAmountError', amount: String(errData.minAmount) };
    }
    if (errData?.maxAmount !== undefined && Number(amountStr) > Number(errData.maxAmount)) {
      return { error: 'BigAmountError', amount: String(errData.maxAmount) };
    }
    return null;
  }
}

export async function estimateSwap({ fromCrypto, toCrypto, amountStr, fromAddress }) {
  if (!fromCrypto || !toCrypto) {
    return [];
  }

  let amountWei;
  try {
    amountWei = parseUnits(amountStr, fromCrypto.decimals);
  } catch {
    return { error: 'AmountError' };
  }
  if (amountWei <= 0n) {
    return { error: 'AmountError' };
  }

  const sameEvmChain = Boolean(
    EVM_CHAINS[fromCrypto.platform] && fromCrypto.platform === toCrypto.platform
  );
  const bothEvmChains = Boolean(
    EVM_CHAINS[fromCrypto.platform] && EVM_CHAINS[toCrypto.platform]
  );

  // 1. Same-chain EVM DEX (KyberSwap primary, PancakeSwap V2 fallback on BSC)
  if (sameEvmChain) {
    try {
      const kyber = await kyberGetRoute({
        platform: fromCrypto.platform,
        fromCrypto,
        toCrypto,
        amountWei,
      });
      if (kyber && kyber.amountOutWei > 0n) {
        return [{
          provider: 'direct',
          mode: 'dex',
          dexEngine: 'kyberswap',
          result: formatUnits(kyber.amountOutWei, toCrypto.decimals),
          routeSummary: kyber.routeSummary,
          routerAddress: kyber.routerAddress,
          gas: kyber.gas,
        }];
      }
    } catch {
      // fall through to PancakeSwap V2 / LI.FI
    }

    if (fromCrypto.platform === 'binance-smart-chain') {
      try {
        const pancake = await pancakeV2Estimate({ fromCrypto, toCrypto, amountWei });
        if (pancake && pancake.amountOutWei > 0n) {
          return [{
            provider: 'direct',
            mode: 'dex',
            dexEngine: 'pancakev2',
            result: formatUnits(pancake.amountOutWei, toCrypto.decimals),
            path: pancake.path,
            routerAddress: pancake.routerAddress,
            gas: pancake.gas,
          }];
        }
      } catch {
        // fall through
      }
    }

    try {
      const lifi = await lifiGetQuote({
        fromCrypto,
        toCrypto,
        amountWei,
        fromAddress,
      });
      if (lifi && lifi.amountOutWei > 0n) {
        return [{
          provider: 'direct',
          mode: 'dex',
          dexEngine: 'lifi',
          result: formatUnits(lifi.amountOutWei, toCrypto.decimals),
          routerAddress: lifi.approvalAddress,
          gas: lifi.gas,
        }];
      }
    } catch {
      // no route found
    }

    return [];
  }

  // 2. Cross-chain EVM via LI.FI
  if (bothEvmChains) {
    try {
      const lifi = await lifiGetQuote({
        fromCrypto,
        toCrypto,
        amountWei,
        fromAddress,
      });
      if (lifi && lifi.amountOutWei > 0n) {
        return [{
          provider: 'direct',
          mode: 'dex',
          dexEngine: 'lifi',
          result: formatUnits(lifi.amountOutWei, toCrypto.decimals),
          routerAddress: lifi.approvalAddress,
          gas: lifi.gas,
        }];
      }
    } catch {
      // fall back to Exolix if standard coins
    }
  }

  // 3. Cross-chain instant swap via Exolix
  const exo = await exolixEstimate({ fromCrypto, toCrypto, amountStr });
  if (exo?.error) {
    return exo;
  }
  if (exo) {
    return [exo];
  }

  return [];
}

export async function createSwapTransaction({
  fromCrypto,
  toCrypto,
  amountStr,
  address,
  extraId,
  refundAddress,
  estimation,
}) {
  if (!fromCrypto || !toCrypto) {
    throw new Error('Unsupported crypto pair');
  }

  const amountWei = parseUnits(amountStr, fromCrypto.decimals);
  if (amountWei <= 0n) {
    throw new Error('Invalid amount');
  }

  const sameEvmChain = Boolean(
    EVM_CHAINS[fromCrypto.platform] && fromCrypto.platform === toCrypto.platform
  );
  const bothEvmChains = Boolean(
    EVM_CHAINS[fromCrypto.platform] && EVM_CHAINS[toCrypto.platform]
  );

  // DEX mode (KyberSwap / PancakeV2 / LI.FI)
  if ((sameEvmChain || (bothEvmChains && estimation?.dexEngine === 'lifi')) && estimation?.mode !== 'exolix') {
    const sender = /^0x[a-fA-F0-9]{40}$/.test(refundAddress || '') ? refundAddress : address;
    const recipient = /^0x[a-fA-F0-9]{40}$/.test(address || '') ? address : sender;

    let built = null;
    let approvalTarget = null;
    let amountExpectedTo = estimation?.result || '0';

    if (sameEvmChain && (!estimation?.dexEngine || estimation.dexEngine === 'kyberswap')) {
      try {
        let routeSummary = estimation?.routeSummary;
        if (!routeSummary) {
          const fresh = await kyberGetRoute({
            platform: fromCrypto.platform,
            fromCrypto,
            toCrypto,
            amountWei,
          });
          routeSummary = fresh?.routeSummary;
        }
        if (routeSummary) {
          const kyberTx = await kyberBuildRoute({
            platform: fromCrypto.platform,
            routeSummary,
            sender,
            recipient,
          });
          approvalTarget = kyberTx.routerAddress;
          amountExpectedTo = formatUnits(kyberTx.amountOutWei, toCrypto.decimals);
          built = {
            from: sender,
            to: kyberTx.routerAddress,
            data: kyberTx.data,
            value: kyberTx.value,
            gas: kyberTx.gas,
          };
        }
      } catch {
        // try PancakeV2 or LI.FI fallback below
      }
    }

    if (!built && fromCrypto.platform === 'binance-smart-chain' && sameEvmChain) {
      const pancake = await pancakeV2Estimate({ fromCrypto, toCrypto, amountWei });
      if (pancake) {
        const minOut = (pancake.amountOutWei * 97n) / 100n;
        const pTx = encodePancakeSwapTx({
          fromCrypto,
          toCrypto,
          amountInWei: amountWei,
          minAmountOutWei: minOut > 0n ? minOut : 1n,
          path: pancake.path,
          recipient,
        });
        approvalTarget = pTx.routerAddress;
        amountExpectedTo = formatUnits(pancake.amountOutWei, toCrypto.decimals);
        built = {
          from: sender,
          to: pTx.routerAddress,
          data: pTx.data,
          value: pTx.value,
          gas: pTx.gas,
        };
      }
    }

    if (!built && bothEvmChains) {
      const lifi = await lifiGetQuote({
        fromCrypto,
        toCrypto,
        amountWei,
        fromAddress: sender,
        toAddress: recipient,
      });
      if (lifi?.quote?.transactionRequest) {
        const tr = lifi.quote.transactionRequest;
        approvalTarget = lifi.approvalAddress;
        amountExpectedTo = formatUnits(lifi.amountOutWei, toCrypto.decimals);
        built = {
          from: sender,
          to: tr.to,
          data: tr.data,
          value: tr.value ? BigInt(tr.value).toString() : '0',
          gas: lifi.gas,
        };
      }
    }

    if (built) {
      let approveTx;
      if (fromCrypto.type === 'token' && approvalTarget) {
        const allowance = await checkErc20Allowance(
          fromCrypto.platform,
          fromCrypto.address,
          sender,
          approvalTarget
        );
        if (allowance < amountWei) {
          approveTx = buildApproveTx(fromCrypto.address, approvalTarget, sender);
        }
      }
      return {
        id: `dex_${crypto.randomUUID()}`,
        mode: 'dex',
        platform: fromCrypto.platform,
        approveTx,
        tx: built,
        amountExpectedFrom: amountStr,
        amountExpectedTo,
      };
    }
  }

  // Exolix cross-chain instant swap
  const fromExo = toExolixCrypto(fromCrypto);
  const toExo = toExolixCrypto(toCrypto);
  if (!fromExo || !toExo) {
    throw new Error('This swap pair is currently unavailable');
  }

  const payload = {
    coinFrom: fromExo.code,
    networkFrom: fromExo.network,
    coinTo: toExo.code,
    networkTo: toExo.network,
    amount: Number(amountStr),
    withdrawalAddress: address,
    withdrawalExtraId: extraId || '',
    rateType: 'float',
  };
  if (refundAddress) {
    payload.refundAddress = refundAddress;
  }

  const { data } = await axios.post('https://exolix.com/api/v2/transactions', payload, {
    timeout: 12000,
  });
  if (!data?.id || !data?.depositAddress) {
    throw new Error(data?.error || 'Unable to create swap order');
  }

  return {
    id: `exolix_${data.id}`,
    mode: 'exolix',
    depositAddress: data.depositAddress,
    extraId: data.depositExtraId || undefined,
    amountExpectedFrom: String(data.amount ?? amountStr),
    amountExpectedTo: String(data.amountTo ?? '0'),
    trackUrl: `https://exolix.com/transaction/${data.id}`,
  };
}

export function validateSwapAddress({ cryptoObj, address }) {
  if (!address || typeof address !== 'string') return false;
  const addr = address.trim();
  const platform = cryptoObj?.platform;

  if (!platform) return false;

  if ([
    'ethereum',
    'ethereum-classic',
    'binance-smart-chain',
    'polygon',
    'arbitrum',
    'optimism',
    'base',
    'avalanche-c-chain',
    'fantom',
    'sonic',
  ].includes(platform)) {
    return /^0x[a-fA-F0-9]{40}$/.test(addr);
  }

  switch (platform) {
    case 'bitcoin':
      return /^(bc1[a-zA-HJ-NP-Z0-9]{25,87}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/.test(addr);
    case 'litecoin':
      return /^(ltc1[a-zA-HJ-NP-Z0-9]{25,87}|[LM3][a-km-zA-HJ-NP-Z1-9]{25,34})$/.test(addr);
    case 'dogecoin':
      return /^[DA9][a-km-zA-HJ-NP-Z1-9]{25,34}$/.test(addr);
    case 'bitcoin-cash':
      return /^((bitcoincash:)?[qp][a-z0-9]{41}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/i.test(addr);
    case 'dash':
      return /^[X7][a-km-zA-HJ-NP-Z1-9]{25,34}$/.test(addr);
    case 'zcash':
      return /^(t1|t3|zs1|u1)[a-zA-HJ-NP-Z0-9]{25,210}$/.test(addr);
    case 'monero':
      return /^[48][0-9AB][1-9A-HJ-NP-Za-km-z]{93,104}$/.test(addr);
    case 'solana':
      return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr);
    case 'tron':
      return /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(addr);
    case 'ripple':
      return /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(addr);
    case 'stellar':
      return /^G[A-Z2-7]{55}$/.test(addr);
    case 'toncoin':
      return /^([UE]Q[A-Za-z0-9_-]{46}|0:[a-fA-F0-9]{64})$/.test(addr);
    case 'cardano':
      return /^(addr1[a-z0-9]{50,120}|[DA][a-zA-Z0-9]{50,110})$/.test(addr);
    case 'sui':
      return /^0x[a-fA-F0-9]{64}$/.test(addr);
    case 'kaspa':
      return /^(kaspa:)?[a-z0-9]{61,63}$/.test(addr);
    case 'eos':
      return /^[a-z1-5.]{1,12}$/.test(addr);
    default:
      return addr.length >= 12;
  }
}

function mapExolixStatus(status) {
  switch (status) {
    case 'wait':
      return 'waiting';
    case 'confirmation':
      return 'confirming';
    case 'exchanging':
      return 'exchanging';
    case 'sending':
      return 'sending';
    case 'success':
      return 'finished';
    case 'overdue':
      return 'overdue';
    case 'refunded':
      return 'refunded';
    default:
      return 'failed';
  }
}

export async function getSwapTransactions(ids = []) {
  const results = [];
  for (const id of ids) {
    if (!id?.startsWith('exolix_')) continue;
    const realId = id.slice('exolix_'.length);
    try {
      const { data } = await axios.get(`https://exolix.com/api/v2/transactions/${encodeURIComponent(realId)}`, {
        timeout: 6000,
      });
      if (data?.id) {
        results.push({
          id,
          status: mapExolixStatus(data.status),
          amountFrom: String(data.amount ?? '0'),
          amountTo: String(data.amountTo ?? '0'),
          payoutAddress: data.withdrawalAddress,
          payoutHash: data.hashOut?.hash,
          refundHash: data.refundHash,
          trackUrl: `https://exolix.com/transaction/${data.id}`,
        });
      }
    } catch {
      // ignore transient poll failures
    }
  }
  return results;
}

<script>
import CsButton from '../components/CsButton.vue';
import CsDappConfirmModal from '../components/CsDappConfirmModal.vue';
import CsFormInput from '../components/CsForm/CsFormInput.vue';
import CsListItem from '../components/CsListItem.vue';
import CsListItems from '../components/CsListItems.vue';
import CsNavbar from '../components/CsNavbar.vue';
import CsNavbarButton from '../components/CsNavbarButton.vue';
import MainLayout from '../layouts/MainLayout.vue';
import {
  DEFAULT_EVM_CHAIN_ID,
  EVM_CHAINS,
  callEvmRpc,
  decodePersonalSignMessage,
  ensureEvmWallet,
  extractSiteOrigin,
  getChainById,
  needsSeedToInitializeChain,
  parseChainId,
  prepareTxPreview,
  rpcError,
} from '../lib/account/DappBridge.js';

import ArrowLeftIcon from '../assets/svg/arrowLeft.svg';
import ChevronRightIcon from '../assets/svg/chevronRight.svg';
import HomeIcon from '../assets/svg/home.svg';
import RefreshIcon from '../assets/svg/refresh.svg';
import SearchIcon from '../assets/svg/search.svg';

const BOOKMARKS = [
  {
    name: 'TamiSwap',
    description: 'BNB Smart Chain DEX · Connect directly with Taminator Wallet',
    url: 'https://tamiswap.finance/',
    logo: '/assets/aistudio/cyber_cat_transparent_5d1d5e79.png',
  },
  {
    name: 'Google',
    description: 'Search the web',
    url: 'https://www.google.com/',
  },
  {
    name: 'DuckDuckGo',
    description: 'Privacy web search',
    url: 'https://duckduckgo.com/',
  },
  {
    name: 'CoinMarketCap',
    description: 'Crypto prices & market caps',
    url: 'https://coinmarketcap.com/',
  },
  {
    name: 'CoinPaprika',
    description: 'Cryptocurrency prices, market caps & charts',
    url: 'https://coinpaprika.com/',
  },
  {
    name: 'SushiSwap',
    description: 'Decentralized multi-chain token swap',
    url: 'https://www.sushi.com/swap',
  },
  {
    name: 'Aave',
    description: 'Decentralized lending & borrowing',
    url: 'https://app.aave.com/',
  },
  {
    name: 'TradingView',
    description: 'Live crypto price charts & market analysis',
    url: 'https://www.tradingview.com/symbols/BTCUSD/',
  },
  {
    name: 'Blockscout',
    description: 'Ethereum & EVM blockchain explorer',
    url: 'https://eth.blockscout.com/',
  },
];

const READONLY_RPC_METHODS = new Set([
  'eth_blockNumber',
  'eth_call',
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
]);

export default {
  components: {
    ArrowLeftIcon,
    ChevronRightIcon,
    CsButton,
    CsDappConfirmModal,
    CsFormInput,
    CsListItem,
    CsListItems,
    CsNavbar,
    CsNavbarButton,
    HomeIcon,
    MainLayout,
    RefreshIcon,
    SearchIcon,
  },
  data() {
    return {
      address: '',
      activeUrl: '',
      historyStack: [],
      historyIndex: -1,
      reloadNonce: 0,
      isLoading: false,
      bookmarks: BOOKMARKS,
      chains: EVM_CHAINS,
      activeChainId: DEFAULT_EVM_CHAIN_ID,
      connectedOrigins: [],
      pendingModal: null,
      modalQueue: [],
      isModalSubmitting: false,
      modalError: '',
      blockedSite: null,
      copiedLink: false,
    };
  },
  computed: {
    activeChain() {
      return getChainById(this.activeChainId) || EVM_CHAINS[0];
    },
    currentSiteOrigin() {
      return this.activeUrl ? extractSiteOrigin(this.activeUrl) : '';
    },
    isSiteConnected() {
      return Boolean(this.currentSiteOrigin && this.connectedOrigins.includes(this.currentSiteOrigin));
    },
    activeWallet() {
      return this.$account.wallet(this.activeChain.cryptoId);
    },
    connectedAddress() {
      if (!this.isSiteConnected) return '';
      return this.activeWallet?.address || '';
    },
    shortConnectedAddress() {
      const addr = this.connectedAddress;
      if (!addr || addr.length < 12) return addr;
      return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
    },
    iframeSrc() {
      if (!this.activeUrl) return '';
      return `/api/browser/proxy?url=${encodeURIComponent(this.activeUrl)}&chainId=${encodeURIComponent(this.activeChain.hexChainId)}&_r=${this.reloadNonce}`;
    },
    safeExternalHref() {
      return this.safeHttpUrl(this.activeUrl);
    },
    canGoBack() {
      return this.historyIndex > 0;
    },
    canGoForward() {
      return this.historyIndex >= 0 && this.historyIndex < this.historyStack.length - 1;
    },
  },
  watch: {
    '$route.query.url'(newUrl) {
      if (newUrl && typeof newUrl === 'string' && newUrl !== this.activeUrl) {
        this.loadUrl(newUrl, true);
      }
    },
  },
  mounted() {
    window.addEventListener('message', this.handleFrameMessage);
    if (this.$route.query.url && typeof this.$route.query.url === 'string') {
      this.loadUrl(this.$route.query.url, true);
    }
  },
  beforeUnmount() {
    window.removeEventListener('message', this.handleFrameMessage);
    this.rejectAllPendingModals();
  },
  methods: {
    safeHttpUrl(rawUrl) {
      if (!rawUrl || typeof rawUrl !== 'string') return '';
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          return parsed.href;
        }
      } catch {
        // invalid URL
      }
      return '';
    },
    resolveTarget(input) {
      const trimmed = (input || '').trim();
      if (!trimmed) return '';
      if (/^https?:\/\//i.test(trimmed)) {
        return trimmed;
      }
      if (/^[^\s]+\.[^\s]{2,}([/:?#].*)?$/i.test(trimmed)) {
        return `https://${trimmed}`;
      }
      return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
    },
    loadUrl(target, pushHistory = true) {
      const safeTarget = this.safeHttpUrl(target);
      if (!safeTarget) {
        this.activeUrl = '';
        this.blockedSite = null;
        return;
      }
      if (pushHistory) {
        const nextStack = this.historyStack.slice(0, this.historyIndex + 1);
        if (nextStack[nextStack.length - 1] !== safeTarget) {
          nextStack.push(safeTarget);
        }
        this.historyStack = nextStack;
        this.historyIndex = nextStack.length - 1;
      }
      this.address = safeTarget;
      this.activeUrl = safeTarget;
      this.blockedSite = null;
      this.copiedLink = false;
      this.isLoading = true;
    },
    navigate(input = this.address) {
      const target = this.resolveTarget(input);
      if (!target) {
        this.goHome();
        return;
      }
      this.loadUrl(target, true);
    },
    openBookmark(url) {
      this.loadUrl(url, true);
    },
    goBack() {
      if (!this.canGoBack) return;
      this.historyIndex -= 1;
      this.loadUrl(this.historyStack[this.historyIndex], false);
    },
    goForward() {
      if (!this.canGoForward) return;
      this.historyIndex += 1;
      this.loadUrl(this.historyStack[this.historyIndex], false);
    },
    reload() {
      if (!this.activeUrl) return;
      this.blockedSite = null;
      this.reloadNonce += 1;
      this.isLoading = true;
    },
    goHome() {
      this.activeUrl = '';
      this.address = '';
      this.blockedSite = null;
      this.copiedLink = false;
      this.isLoading = false;
      this.rejectAllPendingModals();
    },
    async copyCurrentUrl(customUrl) {
      const candidate = typeof customUrl === 'string' ? customUrl : (this.blockedSite?.url || this.activeUrl);
      const url = this.safeHttpUrl(candidate);
      if (!url) return;
      try {
        await navigator.clipboard.writeText(url);
        this.copiedLink = true;
        setTimeout(() => { this.copiedLink = false; }, 2000);
      } catch {
        // clipboard unavailable
      }
    },
    handleFrameLoad() {
      this.isLoading = false;
      this.syncFrameWalletState();
    },
    postToFrame(payload) {
      const frameWindow = this.$refs.browserFrame?.contentWindow;
      if (!frameWindow) return;
      frameWindow.postMessage(payload, '*');
    },
    syncFrameWalletState(siteUrl = this.activeUrl) {
      const origin = siteUrl ? extractSiteOrigin(siteUrl) : this.currentSiteOrigin;
      const isConnected = Boolean(origin && this.connectedOrigins.includes(origin));
      const wallet = this.activeWallet;
      const accounts = isConnected && wallet?.address ? [wallet.address] : [];
      this.postToFrame({
        type: 'taminator-eth-event',
        eventName: 'syncState',
        chainId: this.activeChain.hexChainId,
        accounts,
      });
    },
    sendRpcResponse(id, result) {
      const origin = this.currentSiteOrigin;
      const isConnected = Boolean(origin && this.connectedOrigins.includes(origin));
      const accounts = isConnected && this.activeWallet?.address ? [this.activeWallet.address] : [];
      this.postToFrame({
        type: 'taminator-eth-response',
        id,
        result,
        chainId: this.activeChain.hexChainId,
        accounts,
      });
    },
    sendRpcError(id, err) {
      this.postToFrame({
        type: 'taminator-eth-response',
        id,
        error: {
          code: typeof err?.code === 'number' ? err.code : -32603,
          message: err?.message || 'Wallet request failed',
          ...(err?.data !== undefined ? { data: err.data } : {}),
        },
      });
    },
    async handleChainDropdownChange(event) {
      const nextId = Number(event.target.value);
      const chain = getChainById(nextId);
      if (!chain || chain.chainId === this.activeChainId) return;
      try {
        await this.switchToChain(chain, null);
      } catch (err) {
        if (err?.code !== 4001) {
          console.error(err);
        }
      }
    },
    disconnectCurrentSite() {
      if (!this.currentSiteOrigin) return;
      this.connectedOrigins = this.connectedOrigins.filter((item) => item !== this.currentSiteOrigin);
      this.postToFrame({
        type: 'taminator-eth-event',
        eventName: 'disconnect',
        data: { code: 4900, message: 'Disconnected by user' },
      });
    },
    async getSeedForAutoAction() {
      if (this.$account.settings.get('1faWallet')) {
        return null;
      }
      return this.$account.getNormalSecurityWalletSeed();
    },
    async resolveSeed(providedSeed) {
      if (providedSeed) return providedSeed;
      const seed = await this.getSeedForAutoAction();
      if (!seed) {
        throw rpcError(4001, 'Wallet unlock is required');
      }
      return seed;
    },
    enqueueApproval(modalConfig) {
      return new Promise((resolve, reject) => {
        const job = {
          ...modalConfig,
          resolve,
          reject,
        };
        if (!this.pendingModal) {
          this.pendingModal = job;
          this.modalError = '';
          this.isModalSubmitting = false;
        } else {
          this.modalQueue.push(job);
        }
      });
    },
    advanceApprovalQueue() {
      this.isModalSubmitting = false;
      this.modalError = '';
      if (this.modalQueue.length > 0) {
        this.pendingModal = this.modalQueue.shift();
      } else {
        this.pendingModal = null;
      }
    },
    rejectAllPendingModals() {
      if (this.pendingModal) {
        this.pendingModal.reject(rpcError(4001, 'User rejected the request.'));
        this.pendingModal = null;
      }
      while (this.modalQueue.length > 0) {
        const next = this.modalQueue.shift();
        next.reject(rpcError(4001, 'User rejected the request.'));
      }
      this.isModalSubmitting = false;
      this.modalError = '';
    },
    async handleModalConfirm(walletSeed) {
      if (!this.pendingModal || this.isModalSubmitting) return;
      this.isModalSubmitting = true;
      this.modalError = '';
      try {
        const result = await this.pendingModal.onApprove(walletSeed);
        const resolver = this.pendingModal.resolve;
        this.advanceApprovalQueue();
        resolver(result);
      } catch (err) {
        this.isModalSubmitting = false;
        this.modalError = err?.message || 'Action failed. Please try again.';
      }
    },
    handleModalReject() {
      if (!this.pendingModal || this.isModalSubmitting) return;
      const rejecter = this.pendingModal.reject;
      this.advanceApprovalQueue();
      rejecter(rpcError(4001, 'User rejected the request.'));
    },
    async switchToChain(targetChain, originForPrompt) {
      const needsInitSeed = needsSeedToInitializeChain(this.$account, targetChain.chainId);
      const is1fa = Boolean(this.$account.settings.get('1faWallet'));
      if (originForPrompt || (needsInitSeed && is1fa)) {
        return this.enqueueApproval({
          kind: 'switchChain',
          siteOrigin: originForPrompt || 'Taminator Browser',
          chainName: targetChain.name,
          chainId: targetChain.chainId,
          address: this.$account.wallet(targetChain.cryptoId)?.address || '',
          needsPin: needsInitSeed && is1fa,
          onApprove: async (pinSeed) => {
            const seed = needsInitSeed ? await this.resolveSeed(pinSeed) : undefined;
            const wallet = await ensureEvmWallet(this.$account, targetChain.chainId, seed);
            this.activeChainId = targetChain.chainId;
            this.postToFrame({
              type: 'taminator-eth-event',
              eventName: 'chainChanged',
              data: targetChain.hexChainId,
            });
            if (this.isSiteConnected && wallet?.address) {
              this.postToFrame({
                type: 'taminator-eth-event',
                eventName: 'accountsChanged',
                data: [wallet.address],
              });
            }
            return null;
          },
        });
      }

      const seed = needsInitSeed ? await this.resolveSeed(null) : undefined;
      const wallet = await ensureEvmWallet(this.$account, targetChain.chainId, seed);
      this.activeChainId = targetChain.chainId;
      this.postToFrame({
        type: 'taminator-eth-event',
        eventName: 'chainChanged',
        data: targetChain.hexChainId,
      });
      if (this.isSiteConnected && wallet?.address) {
        this.postToFrame({
          type: 'taminator-eth-event',
          eventName: 'accountsChanged',
          data: [wallet.address],
        });
      }
      return null;
    },
    async ensureOriginConnected(siteOrigin) {
      const chain = this.activeChain;
      const existingWallet = this.$account.wallet(chain.cryptoId);
      if (this.connectedOrigins.includes(siteOrigin) && existingWallet?.address) {
        return existingWallet;
      }
      const needsInitSeed = needsSeedToInitializeChain(this.$account, chain.chainId);
      const is1fa = Boolean(this.$account.settings.get('1faWallet'));
      return this.enqueueApproval({
        kind: 'connect',
        siteOrigin,
        chainName: chain.name,
        chainId: chain.chainId,
        address: existingWallet?.address || '',
        willInitializeChain: !existingWallet,
        needsPin: needsInitSeed && is1fa,
        onApprove: async (pinSeed) => {
          const seed = needsInitSeed ? await this.resolveSeed(pinSeed) : undefined;
          const wallet = await ensureEvmWallet(this.$account, chain.chainId, seed);
          if (!this.connectedOrigins.includes(siteOrigin)) {
            this.connectedOrigins = [...this.connectedOrigins, siteOrigin];
          }
          this.postToFrame({
            type: 'taminator-eth-event',
            eventName: 'connect',
            data: { chainId: chain.hexChainId },
          });
          this.postToFrame({
            type: 'taminator-eth-event',
            eventName: 'accountsChanged',
            data: [wallet.address],
          });
          return wallet;
        },
      });
    },
    async handleEthRpcRequest(payload) {
      const { id, method, params = [], siteUrl } = payload;
      const siteOrigin = extractSiteOrigin(siteUrl || this.activeUrl);
      const chain = this.activeChain;

      try {
        if (method === 'eth_chainId') {
          return this.sendRpcResponse(id, chain.hexChainId);
        }
        if (method === 'net_version') {
          return this.sendRpcResponse(id, String(chain.chainId));
        }
        if (method === 'eth_accounts') {
          const isConnected = this.connectedOrigins.includes(siteOrigin);
          const addr = isConnected ? this.activeWallet?.address : undefined;
          return this.sendRpcResponse(id, addr ? [addr] : []);
        }
        if (method === 'wallet_getPermissions') {
          const isConnected = this.connectedOrigins.includes(siteOrigin);
          return this.sendRpcResponse(id, isConnected ? [{ parentCapability: 'eth_accounts' }] : []);
        }
        if (method === 'eth_requestAccounts' || method === 'eth_enable') {
          const wallet = await this.ensureOriginConnected(siteOrigin);
          return this.sendRpcResponse(id, [wallet.address]);
        }
        if (method === 'wallet_requestPermissions') {
          await this.ensureOriginConnected(siteOrigin);
          return this.sendRpcResponse(id, [{ parentCapability: 'eth_accounts' }]);
        }
        if (method === 'wallet_switchEthereumChain' || method === 'wallet_addEthereumChain') {
          const reqChainId = parseChainId(params?.[0]?.chainId);
          const targetChain = getChainById(reqChainId);
          if (!targetChain) {
            throw rpcError(4902, `Unsupported chain ID: ${params?.[0]?.chainId ?? 'unknown'}`);
          }
          if (targetChain.chainId === this.activeChainId) {
            return this.sendRpcResponse(id, null);
          }
          await this.switchToChain(targetChain, siteOrigin);
          return this.sendRpcResponse(id, null);
        }
        if (method === 'personal_sign' || method === 'eth_sign') {
          const wallet = await this.ensureOriginConnected(siteOrigin);
          const p0 = params?.[0];
          const p1 = params?.[1];
          const rawMessage = /^0x[a-fA-F0-9]{40}$/.test(String(p0 || '')) && p1 !== undefined ? p1 : p0;
          if (typeof rawMessage !== 'string') {
            throw rpcError(-32602, 'Invalid message parameter');
          }
          const is1fa = Boolean(this.$account.settings.get('1faWallet'));
          const signature = await this.enqueueApproval({
            kind: 'signMessage',
            siteOrigin,
            chainName: chain.name,
            chainId: chain.chainId,
            address: wallet.address,
            messageText: decodePersonalSignMessage(rawMessage),
            needsPin: is1fa,
            onApprove: async (pinSeed) => {
              const seed = await this.resolveSeed(pinSeed);
              return wallet.eth_sign(rawMessage, seed);
            },
          });
          return this.sendRpcResponse(id, signature);
        }
        if (method === 'eth_signTypedData_v4' || method === 'eth_signTypedData_v3' || method === 'eth_signTypedData') {
          const wallet = await this.ensureOriginConnected(siteOrigin);
          const p0 = params?.[0];
          const p1 = params?.[1];
          const typedData = p1 !== undefined ? p1 : p0;
          let prettyText = '';
          try {
            const parsed = typeof typedData === 'string' ? JSON.parse(typedData) : typedData;
            prettyText = JSON.stringify(parsed, null, 2);
          } catch {
            prettyText = String(typedData || '');
          }
          const is1fa = Boolean(this.$account.settings.get('1faWallet'));
          const signature = await this.enqueueApproval({
            kind: 'signMessage',
            siteOrigin,
            chainName: chain.name,
            chainId: chain.chainId,
            address: wallet.address,
            messageText: prettyText,
            needsPin: is1fa,
            onApprove: async (pinSeed) => {
              const seed = await this.resolveSeed(pinSeed);
              return wallet.eth_signTypedData(typedData, seed);
            },
          });
          return this.sendRpcResponse(id, signature);
        }
        if (method === 'eth_sendTransaction') {
          const wallet = await this.ensureOriginConnected(siteOrigin);
          const txParams = params?.[0];
          if (!txParams || typeof txParams !== 'object') {
            throw rpcError(-32602, 'Invalid transaction parameters');
          }
          const txPreview = await prepareTxPreview(chain, wallet, txParams);
          const is1fa = Boolean(this.$account.settings.get('1faWallet'));
          const txHash = await this.enqueueApproval({
            kind: 'sendTransaction',
            siteOrigin,
            chainName: chain.name,
            chainId: chain.chainId,
            address: wallet.address,
            txPreview,
            needsPin: is1fa,
            onApprove: async (pinSeed) => {
              const seed = await this.resolveSeed(pinSeed);
              const hash = await wallet.eth_sendTransaction(txPreview.normalizedTx, seed);
              this.$account.emit('update');
              return hash;
            },
          });
          return this.sendRpcResponse(id, txHash);
        }
        if (READONLY_RPC_METHODS.has(method)) {
          const result = await callEvmRpc(chain.platform, method, params);
          return this.sendRpcResponse(id, result);
        }

        throw rpcError(4200, `Unsupported RPC method: ${method}`);
      } catch (err) {
        this.sendRpcError(id, err);
      }
    },
    handleFrameMessage(event) {
      const frameWindow = this.$refs.browserFrame?.contentWindow;
      if (!frameWindow || event.source !== frameWindow) return;
      const payload = event.data;
      if (!payload || typeof payload !== 'object') return;
      if (payload.type === 'taminator-browser-navigate' && typeof payload.url === 'string') {
        const safeUrl = this.safeHttpUrl(payload.url);
        if (safeUrl) {
          this.loadUrl(safeUrl, true);
        }
      } else if (payload.type === 'taminator-browser-loaded' && typeof payload.url === 'string') {
        const safeUrl = this.safeHttpUrl(payload.url);
        if (safeUrl) {
          this.address = safeUrl;
          this.blockedSite = null;
          this.isLoading = false;
          this.syncFrameWalletState(safeUrl);
        }
      } else if (payload.type === 'taminator-browser-blocked') {
        const safeUrl = this.safeHttpUrl(payload.url || this.activeUrl);
        const altUrl = this.safeHttpUrl(payload.alternative?.url);
        this.isLoading = false;
        this.blockedSite = {
          url: safeUrl || this.activeUrl,
          reason: typeof payload.reason === 'string' ? payload.reason : 'This site requires opening in a direct tab',
          alternative: altUrl && typeof payload.alternative?.label === 'string'
            ? { label: payload.alternative.label, url: altUrl }
            : null,
        };
      } else if (payload.type === 'taminator-browser-copy') {
        this.copyCurrentUrl(payload.url);
      } else if (payload.type === 'taminator-browser-back') {
        this.goBack();
      } else if (payload.type === 'taminator-eth-ready') {
        this.syncFrameWalletState(payload.url);
      } else if (payload.type === 'taminator-eth-request' && typeof payload.id === 'string' && typeof payload.method === 'string') {
        this.handleEthRpcRequest(payload);
      }
    },
  },
};
</script>

<template>
  <MainLayout
    wide
    title="Browser"
    @back="$router.push({ name: 'home' })"
  >
    <template #navbar>
      <CsNavbar
        title="Browser"
        @back="$router.push({ name: 'home' })"
      >
        <template #left>
          <CsNavbarButton
            :title="$t('Back')"
            :aria-label="$t('Back')"
            @click="$router.push({ name: 'home' })"
          >
            <ArrowLeftIcon class="rtl-mirror" />
          </CsNavbarButton>
        </template>
      </CsNavbar>
    </template>

    <div class="&">
      <form
        class="&__bar"
        @submit.prevent="navigate()"
      >
        <CsButton
          v-if="activeUrl"
          type="secondary"
          small
          :disabled="!canGoBack"
          title="Previous page"
          aria-label="Previous page"
          @click="goBack"
        >
          <ArrowLeftIcon class="rtl-mirror" />
        </CsButton>
        <CsButton
          v-if="activeUrl"
          type="secondary"
          small
          :disabled="!canGoForward"
          title="Next page"
          aria-label="Next page"
          @click="goForward"
        >
          <ChevronRightIcon class="rtl-mirror" />
        </CsButton>
        <CsButton
          v-if="activeUrl"
          type="secondary"
          small
          title="Reload"
          aria-label="Reload"
          @click="reload"
        >
          <RefreshIcon />
        </CsButton>
        <CsFormInput
          v-model="address"
          class="&__input"
          small
          clear
          :trim="false"
          placeholder="Search or enter website / dApp URL"
          @keydown.enter.prevent="navigate()"
        >
          <template #before>
            <SearchIcon />
          </template>
        </CsFormInput>
        <CsButton
          type="primary"
          small
          @click="navigate()"
        >
          Go
        </CsButton>
        <CsButton
          v-if="activeUrl"
          type="secondary"
          small
          title="Bookmarks"
          aria-label="Bookmarks"
          @click="goHome"
        >
          <HomeIcon />
        </CsButton>
      </form>

      <div
        v-if="activeUrl"
        class="&__frame-section"
      >
        <div class="&__notice">
          <div class="&__notice-left">
            <span class="&__notice-text">
              {{ isLoading ? 'Loading page...' : activeUrl }}
            </span>
          </div>
          <div class="&__notice-actions">
            <select
              class="&__chain-select"
              aria-label="Active EVM Network"
              :value="activeChainId"
              @change="handleChainDropdownChange"
            >
              <option
                v-for="item in chains"
                :key="item.chainId"
                :value="item.chainId"
              >
                {{ `${item.shortName} (${item.chainId})` }}
              </option>
            </select>
            <span
              v-if="isSiteConnected && shortConnectedAddress"
              class="&__wallet-pill"
              :title="connectedAddress"
            >
              <img
                src="/assets/aistudio/cyber_cat_transparent_5d1d5e79.png"
                class="&__wallet-pill-logo"
                alt="Taminator"
              />
              {{ shortConnectedAddress }}
            </span>
            <button
              v-if="isSiteConnected"
              type="button"
              class="&__disconnect-btn"
              @click="disconnectCurrentSite"
            >
              Disconnect
            </button>
            <a
              v-if="safeExternalHref"
              class="&__external-link"
              :href="safeExternalHref"
              target="_blank"
              rel="noopener noreferrer"
            >
              Open tab
            </a>
          </div>
        </div>
        <div
          v-if="blockedSite"
          class="&__blocked-banner"
        >
          <span class="&__blocked-text">
            {{ blockedSite.reason }}
          </span>
          <div class="&__blocked-actions">
            <button
              v-if="blockedSite.alternative"
              type="button"
              class="&__blocked-btn"
              @click="loadUrl(blockedSite.alternative.url, true)"
            >
              {{ blockedSite.alternative.label }}
            </button>
            <a
              v-if="safeExternalHref"
              class="&__blocked-btn"
              :class="{ '&__blocked-btn--secondary': Boolean(blockedSite.alternative) }"
              :href="safeExternalHref"
              target="_blank"
              rel="noopener noreferrer"
            >
              Open directly
            </a>
            <button
              type="button"
              class="&__blocked-btn &__blocked-btn--secondary"
              @click="copyCurrentUrl()"
            >
              {{ copiedLink ? 'Copied!' : 'Copy link' }}
            </button>
            <button
              v-if="canGoBack"
              type="button"
              class="&__blocked-btn &__blocked-btn--secondary"
              @click="goBack"
            >
              Back
            </button>
          </div>
        </div>
        <iframe
          ref="browserFrame"
          :key="iframeSrc"
          :src="iframeSrc"
          class="&__iframe"
          title="Taminator Web3 Browser"
          sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
          referrerpolicy="no-referrer"
          @load="handleFrameLoad"
        />
      </div>

      <template v-else>
        <CsListItems title="Explore Sites & dApps">
          <CsListItem
            v-for="item in bookmarks"
            :key="item.url"
            :title="item.name"
            :description="item.description"
            @click="openBookmark(item.url)"
          >
            <template
              v-if="item.logo"
              #before
            >
              <div class="&__bookmark-logo-wrap">
                <img
                  :src="item.logo"
                  class="&__bookmark-logo"
                  :alt="item.name"
                />
              </div>
            </template>
          </CsListItem>
        </CsListItems>
      </template>
    </div>

    <CsDappConfirmModal
      :show="Boolean(pendingModal)"
      :request="pendingModal"
      :isSubmitting="isModalSubmitting"
      :error="modalError"
      @confirm="handleModalConfirm"
      @reject="handleModalReject"
    />
  </MainLayout>
</template>

<style lang="scss">
  .#{ $filename } {
    display: flex;
    height: 100%;
    flex-direction: column;
    gap: var(--spacing-xl);

    &__bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--spacing-xs);
    }

    &__input {
      min-width: 12rem;
      flex-grow: 1;
    }

    &__frame-section {
      display: flex;
      min-height: 28rem;
      flex: 1 1 auto;
      flex-direction: column;
      gap: var(--spacing-sm);
    }

    &__notice {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      padding: var(--spacing-xs) var(--spacing-md);
      border-radius: 0.625rem;
      background-color: var(--color-secondary-light);
      gap: var(--spacing-sm);
    }

    &__notice-left {
      display: flex;
      min-width: 0;
      flex: 1 1 10rem;
      align-items: center;
    }

    &__notice-text {
      @include text-xs;
      overflow: hidden;
      max-width: 100%;
      color: var(--color-secondary);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    &__notice-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--spacing-sm);
    }

    &__chain-select {
      @include text-xs;
      @include text-bold;
      padding: 0.25rem 0.5rem;
      border: 1px solid var(--color-divider);
      border-radius: 0.375rem;
      background-color: var(--color-white);
      color: var(--color-text);
      cursor: pointer;
    }

    &__wallet-pill {
      @include text-xs;
      @include text-bold;
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
      padding: 0.25rem 0.5rem;
      border-radius: 0.375rem;
      background-color: rgba(0, 87, 255, 0.1);
      border: 1px solid rgba(0, 87, 255, 0.28);
      color: var(--color-primary);
      font-family: monospace;
    }

    &__wallet-pill-logo {
      width: 1.125rem;
      height: 1.125rem;
      object-fit: contain;
      border-radius: 50%;
    }

    &__bookmark-logo-wrap {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 2.25rem;
      height: 2.25rem;
      border-radius: 50%;
      background: radial-gradient(circle, rgba(0, 140, 255, 0.25) 0%, rgba(4, 16, 42, 0.95) 100%);
      border: 1px solid rgba(0, 102, 255, 0.45);
      flex-shrink: 0;
      overflow: hidden;
    }

    &__bookmark-logo {
      width: 1.75rem;
      height: 1.75rem;
      object-fit: contain;
    }

    &__disconnect-btn {
      @include text-xs;
      @include text-bold;
      padding: 0.25rem 0.5rem;
      border: 1px solid var(--color-divider);
      border-radius: 0.375rem;
      background: transparent;
      color: var(--color-secondary);
      cursor: pointer;
    }

    &__external-link {
      @include text-sm;
      @include text-bold;
      color: var(--color-primary);
      text-decoration: none;
    }

    &__blocked-banner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--spacing-sm);
      padding: var(--spacing-sm) var(--spacing-md);
      border-radius: 0.625rem;
      border: 1px solid rgba(56, 228, 255, 0.35);
      background-color: var(--color-secondary-light);
    }

    &__blocked-text {
      @include text-xs;
      color: var(--color-text);
    }

    &__blocked-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--spacing-xs);
    }

    &__blocked-btn {
      @include text-xs;
      @include text-bold;
      padding: 0.3rem 0.65rem;
      border-radius: 0.375rem;
      background-color: var(--color-primary);
      color: #ffffff;
      border: none;
      text-decoration: none;
      cursor: pointer;

      &--secondary {
        background-color: transparent;
        color: var(--color-text);
        border: 1px solid var(--color-divider);
      }
    }

    &__iframe {
      width: 100%;
      min-height: 26rem;
      flex: 1 1 auto;
      border: 1px solid var(--color-divider);
      border-radius: 0.625rem;
      background-color: var(--color-white);
    }
  }
</style>

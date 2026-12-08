<script>
import { Transaction } from '@coinspace/cs-common';

import BaseExchange from '../lib/exchanges/BaseExchange.js';
import { cryptoToFiat } from '../lib/helpers.js';

import CsButton from '../components/CsButton.vue';
import CsButtonGroup from '../components/CsButtonGroup.vue';
import CsCryptoLogo from '../components/CsCryptoLogo.vue';
import CsFormGroup from '../components/CsForm/CsFormGroup.vue';
import CsFormTextareaReadonly from '../components/CsForm/CsFormTextareaReadonly.vue';
import CsLoader from '../components/CsLoader.vue';
import CsNavbar from '../components/CsNavbar.vue';
import CsNavbarButton from '../components/CsNavbarButton.vue';
import CsRefreshButton from '../components/CsRefreshButton.vue';
import SmartLayout from '../layouts/SmartLayout.vue';

import ArrowDownIcon from '../assets/svg/arrowDown.svg';
import ArrowLeftIcon from '../assets/svg/arrowLeft.svg';

function shortenAddress(address) {
  if (!address || typeof address !== 'string') return '';
  if (address === 'your wallet' || address.length <= 14) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export default {
  components: {
    SmartLayout,
    CsButton,
    CsButtonGroup,
    CsCryptoLogo,
    CsFormGroup,
    CsFormTextareaReadonly,
    CsLoader,
    CsNavbar,
    CsNavbarButton,
    CsRefreshButton,
    ArrowDownIcon,
    ArrowLeftIcon,
  },
  data() {
    return {
      isLoading: false,
      isLoadingMore: false,
      hasLoaded: false,
      activeFilter: 'all',
      selectedItem: undefined,
      walletStates: [],
      seenRowKeys: new Set(),
      seenTxIds: new Set(),
      chainRows: [],
      swapRows: [],
    };
  },
  computed: {
    filters() {
      return [
        { id: 'all', label: this.$t('All') },
        { id: 'received', label: this.$t('Received') },
        { id: 'sent', label: this.$t('Sent') },
        { id: 'swaps', label: this.$t('Swaps') },
      ];
    },
    hasMore() {
      return this.walletStates.some((state) => state.hasMore && !state.error);
    },
    items() {
      const merged = [...this.chainRows, ...this.swapRows];
      merged.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      return merged;
    },
    filteredItems() {
      if (this.activeFilter === 'received') {
        return this.items.filter((item) => item.incoming);
      }
      if (this.activeFilter === 'sent') {
        return this.items.filter((item) => !item.incoming);
      }
      if (this.activeFilter === 'swaps') {
        return this.items.filter((item) => item.isSwap);
      }
      return this.items;
    },
    detailExchange() {
      const tx = this.selectedItem?.tx;
      if (!tx?.exchange) return undefined;
      const { status } = tx.exchange;
      let text;
      if (status === BaseExchange.STATUS_PENDING) {
        text = this.$t('Awaiting transaction confirmation.');
      } else if (status === BaseExchange.STATUS_EXCHANGING) {
        text = this.$t('Deposit has been received. Awaiting swap.');
      } else if (status === BaseExchange.STATUS_REQUIRED_TO_ACCEPT) {
        text = this.$t('Please accept transaction to receive funds.');
      } else if (status === BaseExchange.STATUS_HOLD) {
        text = this.$t('Please contact {exchange} to pass KYC.', {
          exchange: tx.exchange.providerInfo?.name || 'support',
        });
      } else if (status === BaseExchange.STATUS_REFUNDED) {
        text = this.$t('Swap failed and funds were refunded to your wallet.');
      } else if (status === BaseExchange.STATUS_FAILED) {
        text = this.$t('Swap failed. Please contact {exchange}.', {
          exchange: tx.exchange.providerInfo?.name || 'support',
        });
      }
      const amount = tx.incoming
        ? `${tx.exchange.amountFrom} ${tx.exchange.cryptoFrom.symbol}`
        : `${tx.exchange.amountTo} ${tx.exchange.cryptoTo.symbol}`;
      return {
        amount,
        status: text,
        to: tx.exchange.to === 'your wallet' ? this.$t('Your wallet') : tx.exchange.to,
        isStatusDanger: [
          BaseExchange.STATUS_FAILED,
          BaseExchange.STATUS_REFUNDED,
          BaseExchange.STATUS_HOLD,
        ].includes(status),
      };
    },
    detailConfirmations() {
      const tx = this.selectedItem?.tx;
      if (!tx || typeof tx.confirmations !== 'number') return '';
      if (typeof tx.minConfirmations === 'number' && tx.status === Transaction.STATUS_PENDING) {
        return `${tx.confirmations} / ${tx.minConfirmations}`;
      }
      return String(tx.confirmations);
    },
    detailFee() {
      const item = this.selectedItem;
      const tx = item?.tx;
      if (!tx || tx.incoming || tx.fee === undefined) return '';
      const feeSymbol = item.crypto.type === 'coin' ? item.crypto.symbol : item.platform.symbol;
      const l1Suffix = ['ethereum@optimism', 'ethereum@base'].includes(item.platform._id) ? ' + L1' : '';
      return `${tx.fee} ${feeSymbol}${l1Suffix}`;
    },
    detailDate() {
      if (!this.selectedItem?.timestamp) return '';
      const date = new Date(this.selectedItem.timestamp);
      if (Number.isNaN(date.getTime())) return '';
      return this.$d(date, 'short');
    },
  },
  mounted() {
    this.loadHistory();
  },
  methods: {
    async refresh() {
      if (this.isLoading || this.isLoadingMore) return;
      await this.loadHistory(true);
    },
    async loadWalletFirstPage(wallet, forceReload) {
      if (wallet.state === this.$STATE_LOADING) {
        const startedAt = Date.now();
        while (wallet.state === this.$STATE_LOADING && Date.now() - startedAt < 8000) {
          await new Promise((r) => setTimeout(r, 150));
        }
      }
      if (forceReload || (wallet.state !== this.$STATE_LOADED && wallet.state !== this.$STATE_LOADING)) {
        try {
          await wallet.load();
        } catch {
          // Account-based wallets can often query txs even if balance load failed
        }
      }
      const state = {
        wallet,
        price: undefined,
        cursor: undefined,
        hasMore: false,
        error: false,
      };
      try {
        const [data, price] = await Promise.all([
          wallet.loadTransactions(),
          this.$account.market.getPrice(wallet.crypto._id, this.$currency).catch(() => undefined),
        ]);
        state.price = price;
        state.cursor = data?.cursor;
        state.hasMore = Boolean(data?.hasMore);
        const txs = this.$account.exchanges.exchangifyTransactions(
          data?.transactions || [],
          wallet.crypto
        );
        return { state, txs };
      } catch (err) {
        console.error(`History load failed for ${wallet.crypto._id}:`, err);
        state.error = true;
        return { state, txs: [] };
      }
    },
    buildRow(wallet, tx, price) {
      const timestampMs = tx.timestamp instanceof Date
        ? tx.timestamp.getTime()
        : Number(tx.timestamp || Date.now());
      const statusText = this.formatTxStatus(tx);
      const assetLabel = wallet.crypto.type === 'token'
        ? `${wallet.crypto.symbol} (${wallet.platform.name})`
        : wallet.crypto.symbol;
      const counterparty = tx.incoming
        ? shortenAddress(tx.from)
        : shortenAddress(tx.exchange?.to || tx.to);
      const subtitleParts = [assetLabel, statusText].filter(Boolean);
      if (counterparty) {
        subtitleParts.push(tx.incoming ? `${this.$t('From')}: ${counterparty}` : `${this.$t('To')}: ${counterparty}`);
      }
      return {
        key: `${wallet.crypto._id}:${tx.id || timestampMs}:${tx.incoming ? 'in' : 'out'}:${String(tx.amount)}`,
        crypto: wallet.crypto,
        platform: wallet.platform,
        title: this.formatTxTitle(tx),
        subtitle: subtitleParts.join(' · '),
        statusText,
        amountText: `${tx.incoming ? '+' : '-'}${tx.amount} ${wallet.crypto.symbol}`,
        fiatText: price ? this.$fiat(cryptoToFiat(tx.amount, price)) : undefined,
        incoming: Boolean(tx.incoming),
        isSwap: Boolean(tx.exchange),
        timestamp: timestampMs,
        routeTo: { name: 'crypto.history', params: { cryptoId: wallet.crypto._id } },
        url: tx.url,
        tx,
        price,
      };
    },
    appendChainResults(results) {
      const added = [];
      for (const { state, txs } of results) {
        for (const tx of txs) {
          if (tx.id) this.seenTxIds.add(String(tx.id).toLowerCase());
          const row = this.buildRow(state.wallet, tx, state.price);
          if (this.seenRowKeys.has(row.key)) continue;
          this.seenRowKeys.add(row.key);
          added.push(row);
        }
      }
      if (added.length) {
        this.chainRows = [...this.chainRows, ...added];
      }
    },
    buildSwapRows() {
      const rows = [];
      for (const swap of this.$account.exchanges.getAllExchanges()) {
        const payinHash = (swap.payinHash || '').toLowerCase();
        const payoutHash = (swap.payoutHash || '').toLowerCase();
        if ((payinHash && this.seenTxIds.has(payinHash)) || (payoutHash && this.seenTxIds.has(payoutHash))) {
          continue;
        }
        const cryptoFrom = this.$account.cryptoDB.get(swap.cryptoFrom);
        const cryptoTo = this.$account.cryptoDB.get(swap.cryptoTo);
        if (!cryptoFrom || !cryptoTo) continue;
        const platform = this.$account.cryptoDB.platform(cryptoFrom.platform);
        const ts = Number(swap.timestamp || Date.now());
        const amountFrom = swap.amountFrom !== '0' && swap.amountFrom
          ? swap.amountFrom
          : (swap.amountExpectedFrom || '0');
        const amountTo = swap.amountTo !== '0' && swap.amountTo
          ? swap.amountTo
          : (swap.amountExpectedTo || '0');
        const statusText = this.formatSwapStatus(swap.status, ts);
        const walletExists = Boolean(this.$account.wallet(cryptoFrom._id));
        const syntheticTx = {
          id: swap.payinHash || swap.payoutHash || swap.id || '',
          incoming: false,
          amount: amountFrom,
          to: swap.internal ? 'your wallet' : swap.payoutAddress,
          from: swap.payinAddress,
          url: swap.trackUrl || undefined,
          exchange: {
            id: swap.id,
            trackUrl: swap.trackUrl,
            originalStatus: swap.status,
            to: swap.internal ? 'your wallet' : swap.payoutAddress,
            payoutHash: swap.payoutHash,
            refundHash: swap.refundHash,
            cryptoFrom,
            cryptoTo,
            amountFrom,
            amountTo,
          },
        };
        rows.push({
          key: `swap:${swap.id || payinHash || payoutHash || ts}`,
          crypto: cryptoFrom,
          platform,
          title: this.$t('Swapped to {symbol}', { symbol: cryptoTo.symbol }),
          subtitle: `${cryptoFrom.symbol} → ${cryptoTo.symbol} · ${statusText}`,
          statusText,
          amountText: `-${amountFrom} ${cryptoFrom.symbol}`,
          fiatText: undefined,
          incoming: false,
          isSwap: true,
          timestamp: ts,
          routeTo: walletExists
            ? { name: 'crypto.history', params: { cryptoId: cryptoFrom._id } }
            : undefined,
          url: swap.trackUrl || undefined,
          tx: syntheticTx,
        });
      }
      return rows;
    },
    async loadHistory(forceReload = false) {
      this.isLoading = true;
      this.seenRowKeys = new Set();
      this.seenTxIds = new Set();
      this.chainRows = [];
      this.walletStates = [];
      try {
        await this.$account.exchanges.loadExchanges().catch(() => {});
        const wallets = this.$account.wallets();
        const nextStates = [];
        await Promise.allSettled(
          wallets.map(async (wallet) => {
            const result = await this.loadWalletFirstPage(wallet, forceReload);
            nextStates.push(result.state);
            this.appendChainResults([result]);
          })
        );
        this.walletStates = nextStates;
        this.swapRows = this.buildSwapRows();
        this.hasLoaded = true;
      } catch (err) {
        console.error(err);
      } finally {
        this.isLoading = false;
      }
    },
    async loadMore() {
      if (this.isLoading || this.isLoadingMore) return;
      const targets = this.walletStates.filter((state) => state.hasMore && !state.error);
      if (!targets.length) return;

      this.isLoadingMore = true;
      try {
        const settled = await Promise.allSettled(
          targets.map(async (state) => {
            try {
              const data = await state.wallet.loadTransactions({ cursor: state.cursor });
              state.cursor = data?.cursor;
              state.hasMore = Boolean(data?.hasMore);
              const txs = this.$account.exchanges.exchangifyTransactions(
                data?.transactions || [],
                state.wallet.crypto
              );
              return { state, txs };
            } catch (err) {
              console.error(`Load more failed for ${state.wallet.crypto._id}:`, err);
              state.hasMore = false;
              state.error = true;
              return { state, txs: [] };
            }
          })
        );
        const batchResults = [];
        for (const res of settled) {
          if (res.status === 'fulfilled' && res.value) {
            batchResults.push(res.value);
          }
        }
        this.appendChainResults(batchResults);
        this.swapRows = this.buildSwapRows();
      } finally {
        this.isLoadingMore = false;
      }
    },
    formatTxTitle(tx) {
      if (tx.exchange) {
        if (tx.incoming) {
          return this.$t('Swapped from {symbol}', { symbol: tx.exchange.cryptoFrom.symbol });
        }
        return this.$t('Swapped to {symbol}', { symbol: tx.exchange.cryptoTo.symbol });
      }
      if (tx.incoming) return this.$t('Received');
      if (tx.action === Transaction.ACTION_TRANSFER) return this.$t('Sent');
      if (tx.action === Transaction.ACTION_TOKEN_TRANSFER) return this.$t('Token transfer');
      if (tx.action === Transaction.ACTION_STAKING) return this.$t('Staking');
      if (tx.action === Transaction.ACTION_UNSTAKING) return this.$t('Unstaking');
      if (tx.action === Transaction.ACTION_SMART_CONTRACT_CALL) return this.$t('Smart contract call');
      if (tx.action === Transaction.ACTION_CARD_DEPOSIT) return this.$t('Card deposit');
      return this.$t('Transaction');
    },
    formatTxStatus(tx) {
      if (tx.exchange) {
        const { status } = tx.exchange;
        if (status === BaseExchange.STATUS_PENDING) return this.$t('Pending');
        if (status === BaseExchange.STATUS_EXCHANGING) return this.$t('Exchanging');
        if (status === BaseExchange.STATUS_REQUIRED_TO_ACCEPT) return this.$t('Required to accept');
        if (status === BaseExchange.STATUS_HOLD) return this.$t('On hold');
        if (status === BaseExchange.STATUS_REFUNDED) return this.$t('Refunded');
        if (status === BaseExchange.STATUS_FAILED) return this.$t('Failed');
        return this.formatDate(tx.timestamp);
      }
      if (tx.status === Transaction.STATUS_PENDING) {
        return this.$t('Pending {confirmations}', {
          confirmations: `${tx.confirmations}/${tx.minConfirmations}`,
        });
      }
      if (tx.status === Transaction.STATUS_FAILED) return this.$t('Failed');
      return this.formatDate(tx.timestamp);
    },
    formatSwapStatus(status, ts) {
      if (status === 'waiting' || status === 'confirming') return this.$t('Pending');
      if (status === 'exchanging' || status === 'sending') return this.$t('Exchanging');
      if (status === 'refunded') return this.$t('Refunded');
      if (status === 'failed' || status === 'overdue' || status === 'expired') return this.$t('Failed');
      return this.formatDate(new Date(ts));
    },
    formatDate(timestamp) {
      if (!(timestamp instanceof Date) || Number.isNaN(timestamp.getTime())) return '';
      const isCurrentYear = timestamp.getFullYear() === (new Date()).getFullYear();
      return this.$d(timestamp, isCurrentYear ? 'shortCurrentYear' : 'short');
    },
    async openRow(item) {
      this.selectedItem = item;
      if (item.tx?.exchange?.providerInfo?.id) {
        try {
          const updatedTx = await this.$account.exchanges.reexchangifyTransaction(item.tx);
          if (this.selectedItem?.key === item.key) {
            this.selectedItem = { ...item, tx: updatedTx };
          }
        } catch {
          // keep cached tx details
        }
      }
    },
    handleBack() {
      if (this.selectedItem) {
        this.selectedItem = undefined;
      } else {
        this.$router.push({ name: 'home' });
      }
    },
  },
};
</script>

<template>
  <SmartLayout
    :isLoading="isLoading || isLoadingMore"
    :isLoadedAll="!hasMore || Boolean(selectedItem)"
    @loadMore="loadMore"
    @refresh="refresh"
  >
    <template #navbar>
      <CsNavbar
        :title="selectedItem ? $t('Transaction') : $t('Transaction history')"
      >
        <template #left>
          <CsNavbarButton
            :title="$t('Back')"
            :aria-label="$t('Back')"
            @click="handleBack"
          >
            <ArrowLeftIcon class="rtl-mirror" />
          </CsNavbarButton>
        </template>
        <template #right>
          <CsRefreshButton
            v-if="!selectedItem"
            :isLoading="isLoading"
            @click="refresh"
          />
        </template>
      </CsNavbar>
    </template>

    <div
      v-if="selectedItem"
      class="&__detail"
    >
      <div class="&__detail-header">
        <CsCryptoLogo
          class="&__detail-logo"
          :crypto="selectedItem.crypto"
          :platform="selectedItem.platform"
        />
        <div
          class="&__detail-amount"
          :class="{
            '&__amount--positive': selectedItem.incoming,
            '&__amount--negative': !selectedItem.incoming,
          }"
          dir="ltr"
        >
          {{ selectedItem.amountText }}
        </div>
        <div
          v-if="selectedItem.fiatText"
          class="&__detail-fiat"
          dir="ltr"
        >
          {{ selectedItem.fiatText }}
        </div>
        <div class="&__detail-status">
          {{ selectedItem.statusText }}
        </div>

        <template v-if="detailExchange">
          <ArrowDownIcon
            class="&__detail-arrow"
            :class="{ '&__detail-arrow--up': selectedItem.incoming }"
          />
          <div
            class="&__detail-amount"
            dir="ltr"
          >
            {{ detailExchange.amount }}
          </div>
          <div
            v-if="detailExchange.status"
            class="&__detail-status"
            :class="{ '&__detail-status--danger': detailExchange.isStatusDanger }"
          >
            {{ detailExchange.status }}
          </div>
        </template>
      </div>

      <CsFormGroup class="&__detail-info">
        <CsFormTextareaReadonly
          :label="$t('Asset')"
          :value="`${selectedItem.crypto.name} (${selectedItem.crypto.symbol})`"
        />
        <CsFormTextareaReadonly
          :label="$t('Blockchain')"
          :value="selectedItem.platform.name"
        />
        <CsFormTextareaReadonly
          v-if="detailDate"
          :label="$t('Date')"
          :value="detailDate"
        />
        <CsFormTextareaReadonly
          v-if="detailConfirmations"
          :label="$t('Confirmations')"
          :value="detailConfirmations"
        />
        <template v-if="detailExchange && !selectedItem.incoming">
          <CsFormTextareaReadonly
            v-if="selectedItem.tx?.exchange?.payoutHash"
            :label="$t('Output transaction ID')"
            :value="selectedItem.tx.exchange.payoutHash"
          />
          <CsFormTextareaReadonly
            v-if="selectedItem.tx?.exchange?.refundHash"
            :label="$t('Refund transaction ID')"
            :value="selectedItem.tx.exchange.refundHash"
          />
        </template>
        <CsFormTextareaReadonly
          v-if="!selectedItem.incoming && detailExchange?.to"
          :label="$t('Recipient')"
          :value="detailExchange.to"
        />
        <CsFormTextareaReadonly
          v-else-if="!selectedItem.incoming && selectedItem.tx?.to && selectedItem.tx.to !== 'your wallet'"
          :label="$t('Recipient')"
          :value="selectedItem.tx.to"
        />
        <CsFormTextareaReadonly
          v-if="selectedItem.incoming && selectedItem.tx?.from && !detailExchange"
          :label="$t('From')"
          :value="selectedItem.tx.from"
        />
        <CsFormTextareaReadonly
          v-if="detailFee"
          :label="$t('Fee')"
          :value="detailFee"
        />
        <CsFormTextareaReadonly
          v-if="selectedItem.tx?.meta?.txKey"
          :label="$t('Transaction key')"
          :value="selectedItem.tx.meta.txKey"
        />
        <CsFormTextareaReadonly
          v-if="selectedItem.tx?.id"
          :label="$t('Transaction ID')"
          :value="selectedItem.tx.id"
        />
        <CsButton
          v-if="selectedItem.url"
          type="primary-link"
          @click="$safeOpen(selectedItem.url)"
        >
          {{ $t('View in Block Explorer') }}
        </CsButton>
      </CsFormGroup>

      <CsButtonGroup>
        <CsButton
          v-if="selectedItem.routeTo"
          type="secondary"
          @click="$router.push(selectedItem.routeTo)"
        >
          {{ $t('Open {symbol}', { symbol: selectedItem.crypto.symbol }) }}
        </CsButton>
      </CsButtonGroup>
    </div>

    <div
      v-else
      class="&"
    >
      <div
        v-if="hasLoaded || items.length"
        class="&__filters"
      >
        <button
          v-for="filter in filters"
          :key="filter.id"
          type="button"
          class="&__filter"
          :class="{ '&__filter--active': activeFilter === filter.id }"
          @click="activeFilter = filter.id"
        >
          {{ filter.label }}
        </button>
      </div>

      <div
        v-if="filteredItems.length"
        class="&__list"
      >
        <div
          v-for="item in filteredItems"
          :key="item.key"
          class="&__row"
          @click="openRow(item)"
        >
          <CsCryptoLogo
            class="&__logo"
            :crypto="item.crypto"
            :platform="item.platform"
          />
          <div class="&__details">
            <div class="&__line">
              <div class="&__title">
                {{ item.title }}
              </div>
              <div
                class="&__amount"
                :class="{
                  '&__amount--positive': item.incoming,
                  '&__amount--negative': !item.incoming,
                }"
                dir="ltr"
              >
                {{ item.amountText }}
              </div>
            </div>
            <div class="&__line &__line--sub">
              <div class="&__subtitle">
                {{ item.subtitle }}
              </div>
              <div
                v-if="item.fiatText"
                class="&__fiat"
                dir="ltr"
              >
                {{ item.fiatText }}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div
        v-else-if="hasLoaded && !isLoading"
        class="&__empty"
      >
        {{ items.length ? $t('No transactions match this filter.') : $t('You do not have any transactions yet.') }}
      </div>

      <CsLoader v-if="isLoading || isLoadingMore" />

      <CsButton
        v-if="hasMore && !isLoading && !isLoadingMore"
        type="secondary"
        small
        class="&__load-more"
        @click="loadMore"
      >
        {{ $t('Load more') }}
      </CsButton>
    </div>
  </SmartLayout>
</template>

<style lang="scss">
  .#{ $filename } {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-md);

    &__filters {
      display: flex;
      flex-wrap: wrap;
      gap: var(--spacing-xs);
    }

    &__filter {
      @include text-sm;
      padding: var(--spacing-xs) var(--spacing-md);
      border-radius: 0.625rem;
      background-color: var(--color-secondary-light);
      color: var(--color-text);
      cursor: pointer;
      transition: background-color 0.15s ease-in-out, color 0.15s ease-in-out;

      @include hover {
        background-color: var(--color-secondary-light-d-5);
      }

      &--active {
        background-color: var(--color-primary-brand);
        color: var(--color-primary-button-text);

        @include hover {
          background-color: var(--color-primary-brand-d-10);
        }
      }
    }

    &__empty {
      @include text-md;
      color: var(--color-secondary);
    }

    &__list {
      display: flex;
      flex-direction: column;
      margin-right: calc(-1 * var(--spacing-sm));
      margin-left: calc(-1 * var(--spacing-sm));
      gap: var(--spacing-2xs);
    }

    &__row {
      display: flex;
      align-items: center;
      padding: var(--spacing-md) var(--spacing-sm);
      border-radius: 0.625rem;
      cursor: pointer;
      gap: var(--spacing-md);

      @include hover {
        background-color: var(--color-secondary-light);
      }

      &:active {
        background-color: var(--color-secondary-light);
      }
    }

    &__logo {
      width: var(--spacing-4xl);
      height: var(--spacing-4xl);
      flex-shrink: 0;
    }

    &__details {
      display: flex;
      min-width: 0;
      flex: 1 1 auto;
      flex-direction: column;
      gap: var(--spacing-2xs);
    }

    &__line {
      @include text-md;
      display: flex;
      justify-content: space-between;
      gap: var(--spacing-sm);

      &--sub {
        @include text-sm;
        color: var(--color-secondary);
      }
    }

    &__title {
      flex-shrink: 0;
    }

    &__subtitle {
      @include ellipsis;
      min-width: 0;
      flex: 1 1 auto;
    }

    &__amount {
      flex-shrink: 1;
      @include ellipsis;

      &--positive {
        color: var(--color-primary);
      }

      &--negative {
        color: var(--color-danger);
      }
    }

    &__fiat {
      flex-shrink: 0;
    }

    &__load-more {
      align-self: stretch;
    }

    &__detail {
      display: flex;
      flex-direction: column;
      gap: var(--spacing-xl);
    }

    &__detail-header {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--spacing-2xs);
      text-align: center;
    }

    &__detail-logo {
      width: var(--spacing-4xl);
      height: var(--spacing-4xl);
      margin-bottom: var(--spacing-xs);
    }

    &__detail-amount {
      @include text-lg;
      @include ellipsis;
      width: 100%;
    }

    &__detail-fiat {
      @include text-sm;
      @include ellipsis;
      width: 100%;
      color: var(--color-secondary);
    }

    &__detail-status {
      @include text-sm;
      color: var(--color-secondary);

      &--danger {
        color: var(--color-danger);
      }
    }

    &__detail-arrow {
      width: var(--spacing-xl);
      height: var(--spacing-xl);

      &--up {
        transform: rotate(180deg);
      }
    }

    &__detail-info {
      flex-grow: 1;
    }
  }
</style>

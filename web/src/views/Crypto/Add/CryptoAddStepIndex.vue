<script>
import Fuse from 'fuse.js/dist/fuse.basic.esm.js';
import { SeedRequiredError } from '../../../lib/account/Account.js';
import { cryptoSubtitleWithSymbol } from '../../../lib/helpers.js';
import { walletSeed } from '../../../lib/mixins.js';

import CsButton from '../../../components/CsButton.vue';
import CsButtonGroup from '../../../components/CsButtonGroup.vue';
import CsCryptoList from '../../../components/CsCryptoList.vue';
import CsFormInput from '../../../components/CsForm/CsFormInput.vue';
import CsModal from '../../../components/CsModal.vue';
import CsStep from '../../../components/CsStep.vue';
import MainLayout from '../../../layouts/MainLayout.vue';

import FilterIcon from '../../../assets/svg/filter.svg';
import PlusIcon from '../../../assets/svg/plus.svg';
import SearchIcon from '../../../assets/svg/search.svg';

function formatMicroMarketCap(mc) {
  if (!Number.isFinite(mc) || mc <= 0) return '';
  if (mc < 1000) return `MC $${Math.round(mc)}`;
  if (mc < 1e6) return `MC $${(mc / 1e3).toFixed(1)}K`;
  if (mc < 1e9) return `MC $${(mc / 1e6).toFixed(1)}M`;
  return `MC $${(mc / 1e9).toFixed(1)}B`;
}

export default {
  components: {
    MainLayout,
    CsButton,
    CsButtonGroup,
    CsCryptoList,
    CsFormInput,
    CsModal,
    FilterIcon,
    PlusIcon,
    SearchIcon,
  },
  extends: CsStep,
  mixins: [walletSeed],
  data() {
    let showModal = false;
    let selected = undefined;
    const alreadyAdded = this.$account.wallets().map((item) => item.crypto._id);
    const cryptos = this.$account.cryptoDB.all
      .filter((item) => item.supported && !item.deprecated)
      .filter((item) => !alreadyAdded.includes(item._id))
      .map((crypto) => {
        const platform = this.$account.cryptoDB.platform(crypto.platform);
        return {
          title: crypto.name,
          subtitle: cryptoSubtitleWithSymbol({ crypto, platform }),
          crypto,
          platform,
        };
      });

    const coinsList = cryptos.filter((item) => item.crypto.type === 'coin');
    const tokensList = cryptos.filter((item) => item.crypto.type === 'token');

    const coinsIndex = new Fuse(coinsList, {
      keys: ['crypto.name', 'crypto.symbol', 'crypto.address', 'crypto._id'],
      threshold: 0.4,
    });
    const tokensIndex = new Fuse(tokensList, {
      keys: ['crypto.name', 'crypto.symbol', 'crypto._id'],
      threshold: 0.5,
    });
    if (this.$route.query.cryptoId && !alreadyAdded.includes(this.$route.query.cryptoId)) {
      const crypto = this.$account.cryptoDB.get(this.$route.query.cryptoId);
      if (crypto) {
        const platform = this.$account.cryptoDB.platform(crypto.platform);
        showModal = true;
        selected = {
          crypto,
          platform,
        };
      }
    }
    return {
      query: '',
      showModal,
      selected,
      isLoading: false,
      alreadyAdded,
      coinsList,
      tokensList,
      coinsIndex,
      tokensIndex,
      remoteTokens: [],
      isSearchingRemote: false,
      searchError: undefined,
      searchTimer: null,
      searchSeq: 0,
    };
  },
  computed: {
    coins() {
      const q = this.query.trim();
      const coins = q ? this.coinsIndex.search(q).map((item) => item.item) : this.coinsList;
      if (this.storage.filterPlatform) {
        return coins.filter((item) => item.platform._id === this.storage.filterPlatform);
      }
      return coins;
    },
    tokens() {
      let tokens = this.tokensList;
      const q = this.query.trim();
      if (q) {
        const exactByAddress = this.tokensList.filter(
          (token) => token.crypto.address?.toLowerCase() === q.toLowerCase()
        );
        const exactIds = new Set(exactByAddress.map((t) => t.crypto._id));
        const fuzzy = this.tokensIndex.search(q)
          .map((item) => item.item)
          .filter((item) => !exactIds.has(item.crypto._id));
        tokens = [...exactByAddress, ...fuzzy];
      }
      if (this.storage.filterPlatform) {
        return tokens.filter((item) => item.platform._id === this.storage.filterPlatform);
      }
      return tokens;
    },
    discoveredTokens() {
      const existingIds = new Set([
        ...this.alreadyAdded,
        ...this.tokens.map((t) => t.crypto._id),
      ]);
      const items = this.remoteTokens.filter((item) => !existingIds.has(item.crypto._id));
      if (this.storage.filterPlatform) {
        return items.filter((item) => item.platform?._id === this.storage.filterPlatform);
      }
      return items;
    },
  },
  watch: {
    query() {
      this.scheduleRemoteSearch();
    },
    'storage.filterPlatform'() {
      this.scheduleRemoteSearch();
    },
  },
  beforeUnmount() {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }
  },
  methods: {
    scheduleRemoteSearch() {
      if (this.searchTimer) {
        clearTimeout(this.searchTimer);
        this.searchTimer = null;
      }
      this.searchError = undefined;
      const q = this.query.trim();
      if (q.length < 2) {
        this.searchSeq++;
        this.remoteTokens = [];
        this.isSearchingRemote = false;
        return;
      }
      this.isSearchingRemote = true;
      this.searchTimer = setTimeout(() => {
        this.runRemoteSearch(q);
      }, 300);
    },
    async runRemoteSearch(q) {
      const seq = ++this.searchSeq;
      try {
        const filterPlatformObj = this.storage.filterPlatform
          ? this.$account.cryptoDB.get(this.storage.filterPlatform)
          : null;
        const filterPlatform = filterPlatformObj?.platform || '';
        const results = await this.$account.cryptoDB.searchTokens(q, filterPlatform);
        if (seq !== this.searchSeq) return;
        this.remoteTokens = results
          .map((crypto) => {
            const platform = this.$account.cryptoDB.platform(crypto.platform);
            if (!platform || !platform.supported) return null;
            const mcLabel = formatMicroMarketCap(crypto.marketCap);
            const shortAddr = `${crypto.address.slice(0, 6)}…${crypto.address.slice(-4)}`;
            return {
              title: crypto.name,
              subtitle: `${cryptoSubtitleWithSymbol({ crypto, platform })}\xa0• ${mcLabel || shortAddr}`,
              crypto,
              platform,
            };
          })
          .filter(Boolean);
      } catch {
        if (seq === this.searchSeq) {
          this.remoteTokens = [];
        }
      } finally {
        if (seq === this.searchSeq) {
          this.isSearchingRemote = false;
        }
      }
    },
    async select(id) {
      this.searchError = undefined;
      let crypto = this.$account.cryptoDB.get(id);
      if (!crypto) {
        const discovered = this.remoteTokens.find((item) => item.crypto._id === id)?.crypto;
        if (!discovered) return;
        if (discovered.decimals === undefined || discovered.decimals === null) {
          this.isLoading = true;
          try {
            const resolved = await this.$account.getCustomTokenInfo(discovered.platform, discovered.address);
            crypto = this.$account.cryptoDB.upsert({
              ...resolved,
              ...(!resolved.logo && discovered.logo ? { logo: discovered.logo } : {}),
            });
          } catch {
            this.searchError = this.$t('Invalid contract address');
            return;
          } finally {
            this.isLoading = false;
          }
        } else {
          crypto = this.$account.cryptoDB.upsert(discovered);
        }
      }
      if (crypto.type === 'coin') {
        await this.add(crypto);
      }
      if (crypto.type === 'token') {
        const platform = this.$account.cryptoDB.platform(crypto.platform);
        if (this.alreadyAdded.includes(platform._id)) {
          await this.add(crypto);
        } else {
          this.selected = {
            crypto,
            platform,
          };
          this.showModal = true;
        }
      }
    },
    async add(crypto) {
      this.showModal = false;
      this.isLoading = true;
      try {
        await this.$account.addWallet(crypto);
        this.$router.replace({ name: 'crypto', params: { cryptoId: crypto._id } });
      } catch (err) {
        if (err instanceof SeedRequiredError) {
          await this.walletSeed(async (walletSeed) => {
            await this.$account.addWallet(crypto, walletSeed);
            this.$router.replace({ name: 'crypto', params: { cryptoId: crypto._id } });
          });
        } else {
          console.error(err);
        }
      } finally {
        this.isLoading = false;
      }
    },
  },
};
</script>

<template>
  <MainLayout
    :title="$t('Add crypto')"
    wide
  >
    <div class="&__actions">
      <div class="&__action-search">
        <CsFormInput
          v-model="query"
          class="&__action-input"
          :placeholder="$t('Search')"
          :ariaLabel="$t('Search')"
          small
          clear
        >
          <template #before>
            <SearchIcon />
          </template>
          <template #button>
            <CsButton
              small
              :type="storage.filterPlatform ? 'primary-light' : 'secondary'"
              @click="next('filterBlockchain')"
            >
              <FilterIcon />
            </CsButton>
          </template>
        </CsFormInput>
      </div>
      <div class="&__action-add-custom">
        <CsButton
          small
          type="primary-link"
          @click="next('customToken')"
        >
          <PlusIcon />
          {{ $t('Add custom token') }}
        </CsButton>
      </div>
    </div>
    <div
      v-if="searchError"
      class="&__error"
    >
      {{ searchError }}
    </div>
    <div
      v-if="coins.length === 0 && tokens.length === 0 && discoveredTokens.length === 0"
      class="&__message"
    >
      {{ isSearchingRemote ? $t('Searching new tokens...') : $t('No coins or tokens found.') }}
    </div>
    <CsCryptoList
      :header="$t('Coins')"
      class="&__list"
      :items="coins"
      :isLoading="isLoading"
      columns
      @select="select"
    />
    <CsCryptoList
      :header="$t('Tokens')"
      class="&__list"
      :class="{ '&__list--last': discoveredTokens.length === 0 }"
      :items="tokens"
      :isLoading="isLoading"
      columns
      @select="select"
    />
    <CsCryptoList
      v-if="discoveredTokens.length > 0"
      :header="$t('New & micro-cap tokens')"
      class="&__list &__list--last"
      :items="discoveredTokens"
      :isLoading="isLoading"
      columns
      @select="select"
    />
    <CsModal
      :show="showModal"
      :title="selected?.crypto?.type === 'coin' ? $t('Add coin') : $t('Add token')"
      @close="showModal = false"
    >
      <div v-if="$route.query.cryptoId">
        {{ $t('Do you want to add {crypto} to your wallet?', {
          crypto: selected.crypto.name,
        }) }}
      </div>
      <div v-if="selected.crypto.type === 'token' && !alreadyAdded.includes(selected.platform._id)">
        {{ $t("{crypto} is based on {platform}, which isn't in your wallet yet, so it will also be added.", {
          platform: selected.platform.name,
          crypto: selected.crypto.name,
        }) }}
      </div>
      <template #footer>
        <CsButtonGroup>
          <CsButton
            type="primary"
            @click="add(selected.crypto)"
          >
            {{ $t('Add') }}
          </CsButton>
          <CsButton
            type="primary-link"
            @click="showModal = false"
          >
            {{ $t('Cancel') }}
          </CsButton>
        </CsButtonGroup>
      </template>
    </CsModal>
  </MainLayout>
</template>

<style lang="scss">
  .#{ $filename } {
    &__actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      @include breakpoint(lg) {
        flex-wrap: nowrap;
      }
    }

    &__action-search {
      flex-basis: 100%;
      margin-bottom: var(--spacing-3xl);
      @include breakpoint(lg) {
        flex-basis: 50%;
        margin-bottom: 0;
      }
    }

    &__message {
      @include text-md;
    }

    &__error {
      @include text-sm;
      color: var(--color-danger);
    }

    &__action-add-custom {
      display: flex;
      flex-basis: 100%;
      justify-content: center;
      @include breakpoint(lg) {
        flex-basis: 50%;
      }
    }
  }
</style>

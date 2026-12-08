<script>
import CsListItem from '../../../components/CsListItem.vue';
import CsListItems from '../../../components/CsListItems.vue';

import DeleteIcon from '../../../assets/svg/delete.svg';
import DerivationIcon from '../../../assets/svg/derivation.svg';
import ExportIcon from '../../../assets/svg/export.svg';
import ImportIcon from '../../../assets/svg/import.svg';
import InfoIcon from '../../../assets/svg/info.svg';
import StakingIcon from '../../../assets/svg/staking.svg';

export default {
  components: {
    CsListItems,
    CsListItem,
    ImportIcon,
    ExportIcon,
    DerivationIcon,
    InfoIcon,
    DeleteIcon,
    StakingIcon,
  },
  emits: ['remove'],
  data() {
    return {
      isExportSupported: this.$wallet.isExportSupported,
      isImportSupported: this.$wallet.isImportSupported,
      isSettingsSupported: this.$wallet.isSettingsSupported,
      isStakingSupported: this.$wallet.isStakingSupported,
    };
  },
  computed: {
    isTamiSwapSupported() {
      const cid = this.$wallet?.crypto?._id || '';
      const platform = this.$wallet?.crypto?.platform || '';
      return cid === 'tamiyanoia@binance-smart-chain' || platform === 'binance-smart-chain' || cid === 'binance-smart-chain@binance-smart-chain';
    },
  },
  methods: {
    openTamiSwap() {
      this.$router.push({ name: 'browser', query: { url: 'https://tamiswap.finance/' } });
    },
  },
};
</script>

<template>
  <CsListItems class="&">
    <template v-if="$walletState === $STATE_LOADED || $walletState === $STATE_LOADING">
      <CsListItem
        v-if="isTamiSwapSupported"
        :disabled="$walletState === $STATE_LOADING"
        title="Connect to TamiSwap"
        description="Trade on TamiSwap DEX via Taminator Browser"
        @click="openTamiSwap"
      >
        <template #before>
          <div class="&__tamiswap-icon-wrap">
            <img
              src="/assets/aistudio/cyber_cat_transparent_5d1d5e79.png"
              class="&__tamiswap-icon"
              alt="Taminator"
            />
          </div>
        </template>
      </CsListItem>
      <CsListItem
        v-if="$showRampsAndExchangeAndStaking && isStakingSupported"
        :disabled="$walletState === $STATE_LOADING"
        :title="$t('Staking')"
        @click="$router.push({ name: 'crypto.staking', params: { cryptoId: $wallet.crypto._id }})"
      >
        <template #before>
          <StakingIcon />
        </template>
      </CsListItem>
      <CsListItem
        v-if="isImportSupported"
        :disabled="$walletState === $STATE_LOADING"
        :title="$t('Transfer private key')"
        @click="$router.push({ name: 'crypto.import', params: { cryptoId: $wallet.crypto._id }})"
      >
        <template #before>
          <ImportIcon />
        </template>
      </CsListItem>
      <CsListItem
        v-if="isExportSupported"
        :disabled="$walletState === $STATE_LOADING"
        :title="$t('Export private keys')"
        @click="$router.push({ name: 'crypto.export', params: { cryptoId: $wallet.crypto._id }})"
      >
        <template #before>
          <ExportIcon />
        </template>
      </CsListItem>
      <CsListItem
        v-if="isSettingsSupported"
        :disabled="$walletState === $STATE_LOADING"
        :title="$t('Derivation path')"
        @click="$router.push({ name: 'crypto.derivation', params: { cryptoId: $wallet.crypto._id }})"
      >
        <template #before>
          <DerivationIcon />
        </template>
      </CsListItem>
      <CsListItem
        v-if="$wallet.crypto.type === 'token'"
        :disabled="$walletState === $STATE_LOADING"
        :title="$t('Token info')"
        @click="$router.push({ name: 'crypto.info', params: { cryptoId: $wallet.crypto._id }})"
      >
        <template #before>
          <InfoIcon />
        </template>
      </CsListItem>
    </template>

    <CsListItem
      :title="$t('Remove')"
      type="danger"
      :arrow="false"
      :disabled="$walletState === $STATE_LOADING"
      @click="$emit('remove')"
    >
      <template #before>
        <DeleteIcon />
      </template>
    </CsListItem>
  </CsListItems>
</template>

<style lang="scss">
  .#{ $filename } {
    @include breakpoint(lg) {
      display: none;
    }

    &__tamiswap-icon-wrap {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 2rem;
      height: 2rem;
      border-radius: 50%;
      background: radial-gradient(circle, rgba(0, 140, 255, 0.25) 0%, rgba(4, 16, 42, 0.95) 100%);
      border: 1px solid rgba(0, 102, 255, 0.45);
      flex-shrink: 0;
      overflow: hidden;
    }

    &__tamiswap-icon {
      width: 1.5rem;
      height: 1.5rem;
      object-fit: contain;
    }
  }
</style>

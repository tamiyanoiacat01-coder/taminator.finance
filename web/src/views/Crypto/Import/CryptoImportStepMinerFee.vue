<script>
import { CsWallet } from '@coinspace/cs-common';

import CsLoader from '../../../components/CsLoader.vue';
import CsMinerFee from '../../../components/CsMinerFee.vue';
import CsStep from '../../../components/CsStep.vue';
import MainLayout from '../../../layouts/MainLayout.vue';
import { walletSeed } from '../../../lib/mixins.js';

export default {
  components: {
    MainLayout,
    CsLoader,
    CsMinerFee,
  },
  extends: CsStep,
  mixins: [walletSeed],
  data() {
    return {
      isLoading: true,
      error: undefined,
    };
  },
  computed: {
    wallet() {
      return this.storage.wallet || this.$wallet;
    },
  },
  async mounted() {
    this.isLoading = true;
    this.error = undefined;
    if (this.wallet.state === CsWallet.STATE_NEED_INITIALIZATION) {
      const isPinPrompt = this.$account.settings.get('1faWallet');
      await this.walletSeed(async (walletSeed) => {
        try {
          await this.$account.initWallet(this.wallet, walletSeed);
          await this.initFeeRates({ fromPin: isPinPrompt });
        } catch (err) {
          console.error(err);
          this.error = this.$account.unknownError(err);
          this.isLoading = false;
          if (isPinPrompt) this.back();
        }
      });
      return;
    }
    await this.initFeeRates();
  },
  methods: {
    async initFeeRates({ fromPin = false } = {}) {
      try {
        if (this.wallet.state !== this.$STATE_LOADED) {
          await this.$account.loadWallet(this.wallet, { cleanup: true, silent: false });
        }
        if (this.wallet.state === this.$STATE_ERROR) {
          this.error = this.$account.unknownError();
          this.isLoading = false;
          if (fromPin) this.back();
          return;
        }
        if (this.wallet.isFeeRatesSupported) await this.wallet.loadFeeRates();
        if (this.wallet.isFeeRatesSupported && this.wallet.feeRates.length > 1) {
          this.isLoading = false;
          if (fromPin) this.back();
        } else {
          this.updateStorage({
            feeRate: this.wallet.isFeeRatesSupported ? this.wallet.feeRates[0] : undefined,
            priceUSD: this.wallet.isCsFeeSupported ?
              await this.$account.market.getPrice(this.wallet.crypto._id, 'USD') : undefined,
          });
          this.replace('privateKey');
        }
      } catch (err) {
        console.error(err);
        this.error = this.$account.unknownError(err);
        this.isLoading = false;
        if (fromPin) this.back();
      }
    },
    async confirm(feeRate) {
      this.isLoading = true;
      try {
        this.updateStorage({
          feeRate,
          priceUSD: this.wallet.isCsFeeSupported ?
            await this.$account.market.getPrice(this.wallet.crypto._id, 'USD') : undefined,
        });
        this.next('privateKey');
      } catch (err) {
        console.error(err);
      } finally {
        this.isLoading = false;
      }
    },
  },
};
</script>

<template>
  <MainLayout
    :title="$t('Transfer private key')"
    :description="storage.wallet?.crypto?.name"
  >
    <CsLoader v-if="isLoading" />
    <div
      v-else-if="error"
      class="&__error"
    >
      {{ error }}
    </div>
    <CsMinerFee
      v-else
      :feeRates="wallet.feeRates"
      @confirm="confirm"
    />
  </MainLayout>
</template>

<style lang="scss">
  .#{ $filename } {
    &__error {
      @include text-md;
    }
  }
</style>

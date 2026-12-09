<script>
import { CsWallet } from '@coinspace/cs-common';

import CsButton from '../../../components/CsButton.vue';
import CsStep from '../../../components/CsStep.vue';
import MainLayout from '../../../layouts/MainLayout.vue';
import { walletSeed } from '../../../lib/mixins.js';

import DangerTriangleIcon from '../../../assets/svg/dangerTriangle.svg';

export default {
  components: {
    MainLayout,
    CsButton,
    DangerTriangleIcon,
  },
  extends: CsStep,
  mixins: [walletSeed],
  data() {
    return {
      isLoading: false,
      error: undefined,
    };
  },
  computed: {
    wallet() {
      return this.storage.wallet || this.$wallet;
    },
  },
  methods: {
    async show() {
      this.isLoading = true;
      this.error = undefined;
      const isPinPrompt = this.$account.settings.get('1faWallet');
      await this.walletSeed(async (walletSeed) => {
        try {
          const { wallet } = this;
          if (wallet.state === CsWallet.STATE_NEED_INITIALIZATION) {
            await this.$account.initWallet(wallet, walletSeed);
          }
          if (wallet.state !== this.$STATE_LOADED) {
            await this.$account.loadWallet(wallet, { cleanup: true, silent: false });
          }
          if (wallet.state === this.$STATE_ERROR) {
            this.error = this.$account.unknownError();
            if (isPinPrompt) this.back();
            return;
          }
          const data = await wallet.getPrivateKey(walletSeed);
          this.updateStorage({ data });
          this.next('show');
        } catch (err) {
          console.error(err);
          this.error = this.$account.unknownError(err);
          if (isPinPrompt) this.back();
        }
      });
      this.isLoading = false;
    },
  },
};
</script>

<template>
  <MainLayout
    :title="$t('Export private keys')"
    :description="storage.wallet?.crypto?.name"
  >
    <div class="&__container">
      <div
        class="&__warning &__group"
      >
        <div class="&__warning-title">
          <DangerTriangleIcon class="&__danger_triangle" /> {{ $t('Warning!') }}
        </div>
        <div class="&__warning-info">
          <!-- eslint-disable-next-line max-len -->
          {{ $t("Your private keys are keys to your funds so DO NOT SHARE them with anyone unless you'd like them to have access to your funds.") }}
        </div>
        <div
          v-if="error"
          class="&__error"
        >
          {{ error }}
        </div>
      </div>
      <CsButton
        type="primary"
        :isLoading="isLoading"
        @click="show"
      >
        {{ $t('Show') }}
      </CsButton>
    </div>
  </MainLayout>
</template>

<style lang="scss">
  .#{ $filename } {
    $self: &;

    &__container {
      display: flex;
      flex-direction: column;
      flex-grow: 1;
      gap: var(--spacing-3xl);
    }

    &__group {
      &:last-of-type {
        flex-grow: 1;
      }
    }

    &__warning {
      display: flex;
      flex-direction: column;
      gap: var(--spacing-md);
    }

    &__warning-title {
      @include text-md;
      @include text-bold;
      display: flex;
      align-items: flex-start;
      color: var(--color-danger);
      gap: var(--spacing-xs);
    }

    &__danger_triangle {
      width: var(--spacing-xl);
      flex-shrink: 0;
    }

    &__warning-info {
      @include text-md;
      color: var(--color-danger);
    }

    &__error {
      @include text-md;
      color: var(--color-danger);
    }
  }
</style>

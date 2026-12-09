<script>
import CsButton from '../../../components/CsButton.vue';
import CsButtonGroup from '../../../components/CsButtonGroup.vue';
import CsStep from '../../../components/CsStep.vue';
import MainLayout from '../../../layouts/MainLayout.vue';

import FaceIdIcon from '../../../assets/svg/faceId.svg';
import TouchIdIcon from '../../../assets/svg/touchId.svg';

import { TYPES } from '../../../lib/account/Biometry.js';

export default {
  components: {
    CsButton,
    CsButtonGroup,
    MainLayout,
    TouchIdIcon,
    FaceIdIcon,
  },
  extends: CsStep,
  data() {
    const { type } = this.$account.biometry;
    const { $t } = this;
    const CONFIG = {
      [TYPES.BIOMETRICS]: {
        title: $t('Biometrics'),
        text: $t('Use Biometrics instead of PIN.'),
        icon: 'TouchIdIcon',
      },
      [TYPES.FINGERPRINT]: {
        title: $t('Fingerprint'),
        text: $t('Use Fingerprint instead of PIN.'),
        icon: 'TouchIdIcon',
      },
      [TYPES.TOUCH_ID]: {
        title: 'Touch ID',
        text: $t('Use Touch ID instead of PIN.'),
        icon: 'TouchIdIcon',
      },
      [TYPES.FACE_ID]: {
        title: 'Face ID',
        text: $t('Use Face ID instead of PIN.'),
        icon: 'FaceIdIcon',
      },
    };
    const { title, text, icon } = CONFIG[type] || CONFIG[TYPES.BIOMETRICS];
    return {
      isLoading: false,
      error: this.args?.error,
      title,
      text,
      icon,
      buttonLabel: $t('Enable') + ' ' + title,
    };
  },
  mounted() {
    if (this.$account.biometry.isPolicyBlocked()) {
      this.error = this.$account.biometry.formatError();
      return;
    }
    if (this.args?.walletSeed) {
      this.$account.biometry.prefetchRegistrationOptions(this.args.walletSeed).catch(() => {});
    }
  },
  methods: {
    async setup() {
      if (this.$account.biometry.isPolicyBlocked()) {
        this.error = this.$account.biometry.formatError();
        return;
      }
      this.isLoading = true;
      this.error = undefined;
      try {
        const result = await this.$account.biometry.enable(undefined, this.args.walletSeed, { throwOnError: true });
        if (!result) {
          this.isLoading = false;
          return;
        }
        this.back();
      } catch (err) {
        this.isLoading = false;
        if (!this.$account.biometry.isUserCancelError(err, { elapsedMs: err?.webauthnElapsedMs })) {
          this.error = this.$account.biometry.formatError(err) || this.$account.unknownError(err);
        }
      }
    },
  },
};
</script>

<template>
  <MainLayout
    :title="title"
  >
    <div class="&__icon-wrapper">
      <component
        :is="icon"
        class="&__icon"
      />
    </div>
    <div class="&__text">
      {{ text }}
    </div>
    <div
      v-if="error"
      class="&__error"
    >
      {{ error }}
    </div>
    <CsButtonGroup>
      <CsButton
        type="primary"
        :isLoading="isLoading"
        @click="setup"
      >
        {{ buttonLabel }}
      </CsButton>
      <CsButton
        type="primary-link"
        @click="back()"
      >
        {{ $t('Cancel') }}
      </CsButton>
    </CsButtonGroup>
  </MainLayout>
</template>

<style lang="scss">
  .#{ $filename } {
    &__icon-wrapper {
      display: flex;
      flex-grow: 1;
      align-items: center;
      justify-content: center;
    }

    &__icon {
      width: var(--spacing-8xl);
    }

    &__text {
      @include text-md;
    }

    &__error {
      @include text-sm;
      color: var(--color-danger);
    }
  }
</style>

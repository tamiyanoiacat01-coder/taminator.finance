<script>
import CsListItem from '../../../components/CsListItem.vue';
import CsListItems from '../../../components/CsListItems.vue';
import CsStep from '../../../components/CsStep.vue';
import CsSwitch from '../../../components/CsSwitch.vue';
import MainLayout from '../../../layouts/MainLayout.vue';

import { TYPES } from '../../../lib/account/Biometry.js';
import { onShowOnHide, walletSeed } from '../../../lib/mixins.js';

export default {
  components: {
    MainLayout,
    CsListItem,
    CsListItems,
    CsSwitch,
  },
  extends: CsStep,
  mixins: [onShowOnHide, walletSeed],
  data() {
    return {
      isBiometryEnabled: this.$account.biometry.isEnabled,
      isHighSecurityEnabled: this.$account.settings.get('1faWallet'),
      isLoading: false,
      error: undefined,
    };
  },
  computed: {
    labels() {
      const { $t } = this;
      switch (this.$account.biometry.type) {
        case TYPES.BIOMETRICS:
          return {
            title: $t('PIN & Biometrics'),
            biometry: $t('Biometrics'),
            description: $t('Use Biometrics instead of PIN.'),
          };
        case TYPES.FINGERPRINT:
          return {
            title: $t('PIN & Fingerprint'),
            biometry: $t('Fingerprint'),
            description: $t('Use Fingerprint instead of PIN.'),
          };
        case TYPES.TOUCH_ID:
          return {
            title: $t('PIN & Touch ID'),
            biometry: $t('Touch ID'),
            description: $t('Use Touch ID instead of PIN.'),
          };
        case TYPES.FACE_ID:
          return {
            title: $t('PIN & Face ID'),
            biometry: $t('Face ID'),
            description: $t('Use Face ID instead of PIN.'),
          };
        default:
          return {
            title: $t('PIN'),
          };
      }
    },
  },
  onShow() {
    this.isBiometryEnabled = this.$account.biometry.isEnabled;
    this.isHighSecurityEnabled = this.$account.settings.get('1faWallet');
  },
  methods: {
    async toggleBiometry() {
      if (this.isLoading) return;
      this.error = undefined;
      if (this.env.VITE_BUILD_TYPE === 'phonegap') {
        this.isLoading = true;
        return this.toggleBiometryPhongap();
      }
      if (!this.isBiometryEnabled && this.$account.biometry.isPolicyBlocked()) {
        this.error = this.$account.biometry.formatError();
        return;
      }
      this.isLoading = true;
      const requiresPinStep = Boolean(this.$account.settings.get('1faWallet'));
      try {
        await this.walletSeed(async (walletSeed) => {
          if (this.isBiometryEnabled) {
            await this.$account.biometry.disable(walletSeed);
            this.isBiometryEnabled = this.$account.biometry.isEnabled;
            if (requiresPinStep) this.back();
            return;
          }
          await this.$account.biometry.prefetchRegistrationOptions(walletSeed).catch(() => {});
          try {
            const enabled = await this.$account.biometry.enable(undefined, walletSeed, { throwOnError: true });
            this.isBiometryEnabled = this.$account.biometry.isEnabled;
            if (enabled && requiresPinStep) {
              this.back();
            }
          } catch (err) {
            if (
              this.$account.biometry.isPolicyError(err)
              || err?.name === 'NotSupportedError'
              || err?.name === 'SecurityError'
              || err?.name === 'ConstraintError'
            ) {
              this.error = this.$account.biometry.formatError(err) || this.$account.unknownError(err);
              if (requiresPinStep) this.back();
              return;
            }
            this.next('biometry', { walletSeed });
          }
        }, { keepStep: false });
      } finally {
        this.isLoading = false;
      }
    },
    async toggleBiometryPhongap() {
      if (this.isBiometryEnabled) {
        await this.$account.biometry.disable();
        this.isBiometryEnabled = this.$account.biometry.isEnabled;
      } else {
        this.next('pin', {
          mode: 'deviceSeed',
          layout: 'MainLayout',
          success: async (_, pin) => {
            await this.$account.biometry.enable(pin);
            this.isBiometryEnabled = this.$account.biometry.isEnabled;
            this.back();
          },
        });
      }
      this.isLoading = false;
    },
    async toggleHighSecurity() {
      if (this.isLoading) return;
      this.isLoading = true;
      this.error = undefined;
      try {
        await this.walletSeed(async (walletSeed) => {
          await this.$account.settings.set('1faWallet', !this.isHighSecurityEnabled, walletSeed);
          this.isHighSecurityEnabled = this.$account.settings.get('1faWallet');
        }, { keepStep: true });
      } finally {
        this.isLoading = false;
      }
    },
  },
};
</script>

<template>
  <MainLayout
    :title="labels.title"
  >
    <CsListItems>
      <CsListItem
        v-if="$account.biometry.isAvailable"
        :title="labels.biometry"
        :description="labels.description"
        :arrow="false"
      >
        <template #after>
          <CsSwitch
            :checked="isBiometryEnabled"
            :isLoading="isLoading"
            :aria-label="labels.biometry"
            @click="toggleBiometry"
          />
        </template>
      </CsListItem>
      <CsListItem
        :title="$t('High security')"
        :description="$t('Send coins, export private keys, remove account, security settings.')"
        :arrow="false"
      >
        <template #after>
          <CsSwitch
            :checked="isHighSecurityEnabled"
            :isLoading="isLoading"
            :aria-label="labels.biometry"
            @click="toggleHighSecurity"
          />
        </template>
      </CsListItem>
    </CsListItems>
    <div
      v-if="error"
      class="&__error"
    >
      {{ error }}
    </div>
  </MainLayout>
</template>

<style lang="scss">
  .#{ $filename } {
    &__error {
      @include text-sm;
      color: var(--color-danger);
    }
  }
</style>

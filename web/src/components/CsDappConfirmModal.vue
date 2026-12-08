<script>
import CsButton from './CsButton.vue';
import CsButtonGroup from './CsButtonGroup.vue';
import CsModal from './CsModal.vue';
import CsPin from './CsPin.vue';

export default {
  components: {
    CsButton,
    CsButtonGroup,
    CsModal,
    CsPin,
  },
  props: {
    show: {
      type: Boolean,
      default: false,
    },
    request: {
      type: Object,
      default: undefined,
    },
    isSubmitting: {
      type: Boolean,
      default: false,
    },
    error: {
      type: String,
      default: '',
    },
  },
  emits: ['confirm', 'reject'],
  data() {
    return {
      step: 'review',
    };
  },
  computed: {
    modalTitle() {
      if (this.step === 'pin') {
        return this.$t('Enter your PIN');
      }
      switch (this.request?.kind) {
        case 'connect':
          return 'Connect Taminator Wallet';
        case 'switchChain':
          return 'Switch Network';
        case 'signMessage':
          return 'Sign Message';
        case 'sendTransaction':
          return 'Confirm Transaction';
        default:
          return 'Wallet Request';
      }
    },
    isTamiSwap() {
      return Boolean(this.request?.siteOrigin && /tamiswap\.finance/i.test(this.request.siteOrigin));
    },
    confirmLabel() {
      if (this.isSubmitting) return 'Processing...';
      switch (this.request?.kind) {
        case 'connect':
          return this.isTamiSwap ? 'Connect to TamiSwap' : 'Connect';
        case 'switchChain':
          return 'Switch Network';
        case 'signMessage':
          return 'Sign';
        case 'sendTransaction':
          return 'Confirm & Send';
        default:
          return 'Approve';
      }
    },
  },
  watch: {
    show(val) {
      if (val) {
        this.step = 'review';
      }
    },
    request() {
      this.step = 'review';
    },
  },
  methods: {
    handleApproveClick() {
      if (this.isSubmitting || !this.request) return;
      if (this.request.needsPin) {
        this.step = 'pin';
        return;
      }
      this.$emit('confirm', null);
    },
    handlePinSuccess(walletSeed) {
      this.step = 'review';
      this.$emit('confirm', walletSeed);
    },
    handleClose() {
      if (this.isSubmitting) return;
      this.$emit('reject');
    },
  },
};
</script>

<template>
  <CsModal
    :show="show"
    :title="modalTitle"
    @close="handleClose"
  >
    <template v-if="request">
      <div
        v-if="step === 'pin'"
        class="&__pin-wrap"
      >
        <CsPin
          mode="walletSeed"
          @success="handlePinSuccess"
        />
      </div>

      <div
        v-else
        class="&__content"
      >
        <div class="&__hero">
          <div class="&__hero-badge">
            <img
              src="/assets/aistudio/cyber_cat_transparent_5d1d5e79.png"
              alt="Taminator Robot Cat"
              class="&__hero-logo"
            />
          </div>
          <div class="&__hero-info">
            <div class="&__hero-title">
              Taminator Wallet
            </div>
            <div class="&__hero-subtitle">
              {{ isTamiSwap ? 'TamiSwap Connection' : (request.kind === 'connect' ? 'Connection Request' : 'Web3 Request') }}
            </div>
          </div>
          <span
            v-if="isTamiSwap"
            class="&__hero-verified"
          >
            Verified DEX
          </span>
        </div>

        <div class="&__site-box">
          <div class="&__label">
            Site
          </div>
          <div class="&__value">
            {{ request.siteOrigin }}
          </div>
        </div>

        <div
          v-if="request.chainName"
          class="&__row"
        >
          <span class="&__label">Network</span>
          <span class="&__value">{{ request.chainName }} ({{ request.chainId }})</span>
        </div>

        <div
          v-if="request.address"
          class="&__row"
        >
          <span class="&__label">Account</span>
          <span class="&__mono">{{ request.address }}</span>
        </div>

        <p
          v-if="request.kind === 'connect'"
          class="&__hint"
        >
          {{
            request.willInitializeChain
              ? `This will initialize your ${request.chainName} wallet address and share it with ${request.siteOrigin}.`
              : `Allow ${request.siteOrigin} to view your ${request.chainName} address and request transaction approvals.`
          }}
        </p>

        <p
          v-if="request.kind === 'switchChain'"
          class="&__hint"
        >
          {{ `${request.siteOrigin} wants to switch the active wallet network to ${request.chainName}.` }}
        </p>

        <div
          v-if="request.kind === 'signMessage'"
          class="&__message-box"
        >
          <div class="&__label">
            Message
          </div>
          <pre class="&__message-pre">{{ request.messageText }}</pre>
        </div>

        <div
          v-if="request.kind === 'sendTransaction' && request.txPreview"
          class="&__tx-box"
        >
          <div class="&__row">
            <span class="&__label">Action</span>
            <span class="&__value">{{ request.txPreview.actionLabel }}</span>
          </div>
          <div
            v-if="request.txPreview.to"
            class="&__row"
          >
            <span class="&__label">To</span>
            <span class="&__mono">{{ request.txPreview.to }}</span>
          </div>
          <div class="&__row">
            <span class="&__label">Amount</span>
            <span class="&__value">{{ request.txPreview.valueFormatted }}</span>
          </div>
          <div class="&__row">
            <span class="&__label">Estimated Fee</span>
            <span class="&__value">{{ request.txPreview.feeFormatted }} (Gas {{ request.txPreview.gasLimitFormatted }})</span>
          </div>
        </div>

        <div
          v-if="error"
          class="&__error"
        >
          {{ error }}
        </div>
      </div>
    </template>

    <template
      v-if="step === 'review'"
      #footer
    >
      <CsButtonGroup>
        <CsButton
          type="secondary"
          :disabled="isSubmitting"
          @click="handleClose"
        >
          Reject
        </CsButton>
        <CsButton
          type="primary"
          :isLoading="isSubmitting"
          @click="handleApproveClick"
        >
          {{ confirmLabel }}
        </CsButton>
      </CsButtonGroup>
    </template>
  </CsModal>
</template>

<style lang="scss">
  .#{ $filename } {
    &__content {
      display: flex;
      flex-direction: column;
      gap: var(--spacing-md);
    }

    &__hero {
      display: flex;
      align-items: center;
      gap: var(--spacing-sm);
      padding: var(--spacing-sm) var(--spacing-md);
      border-radius: 0.75rem;
      background: linear-gradient(135deg, rgba(0, 87, 255, 0.1), rgba(0, 194, 255, 0.06));
      border: 1px solid rgba(0, 87, 255, 0.25);
    }

    &__hero-badge {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 3rem;
      height: 3rem;
      border-radius: 50%;
      background: radial-gradient(circle, rgba(0, 140, 255, 0.25) 0%, rgba(4, 16, 42, 0.95) 100%);
      border: 1.5px solid #0066ff;
      box-shadow: 0 0 14px rgba(0, 102, 255, 0.4);
      flex-shrink: 0;
      overflow: hidden;
    }

    &__hero-logo {
      width: 2.25rem;
      height: 2.25rem;
      object-fit: contain;
      filter: drop-shadow(0 0 5px rgba(0, 163, 255, 0.55));
    }

    &__hero-info {
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
      min-width: 0;
      flex-grow: 1;
    }

    &__hero-title {
      @include text-md;
      @include text-bold;
      color: var(--color-text);
      letter-spacing: 0.02em;
    }

    &__hero-subtitle {
      @include text-xs;
      color: var(--color-primary);
      text-transform: uppercase;
      letter-spacing: 0.06em;
      font-weight: 600;
    }

    &__hero-verified {
      @include text-xs;
      @include text-bold;
      padding: 0.25rem 0.5rem;
      border-radius: 0.375rem;
      background: rgba(16, 185, 129, 0.15);
      border: 1px solid rgba(16, 185, 129, 0.35);
      color: #10b981;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      white-space: nowrap;
    }

    &__pin-wrap {
      padding-top: var(--spacing-xs);
    }

    &__site-box,
    &__tx-box,
    &__message-box {
      display: flex;
      flex-direction: column;
      padding: var(--spacing-sm) var(--spacing-md);
      border: 1px solid var(--color-divider);
      border-radius: 0.625rem;
      background-color: var(--color-secondary-light);
      gap: var(--spacing-xs);
    }

    &__row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--spacing-md);
    }

    &__label {
      @include text-xs;
      color: var(--color-secondary);
      flex-shrink: 0;
    }

    &__value {
      @include text-sm;
      @include text-bold;
      text-align: right;
      word-break: break-word;
    }

    &__mono {
      @include text-xs;
      font-family: monospace;
      text-align: right;
      word-break: break-all;
    }

    &__hint {
      @include text-sm;
      margin: 0;
      color: var(--color-secondary);
      line-height: 1.45;
    }

    &__message-pre {
      @include text-xs;
      overflow: auto;
      max-height: 11rem;
      margin: 0;
      font-family: monospace;
      white-space: pre-wrap;
      word-break: break-word;
    }

    &__error {
      @include text-sm;
      padding: var(--spacing-xs) var(--spacing-sm);
      border-radius: 0.5rem;
      background-color: rgba(220, 38, 38, 0.1);
      color: #dc2626;
      word-break: break-word;
    }
  }
</style>

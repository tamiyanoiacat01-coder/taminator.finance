<script>
import CsButton from '../../components/CsButton.vue';
import CsButtonGroup from '../../components/CsButtonGroup.vue';
import CsCyberpunkToggle from '../../components/CsCyberpunkToggle.vue';
import CsStep from '../../components/CsStep.vue';
import { onShowOnHide } from '../../lib/mixins.js';

export default {
  components: {
    CsButton,
    CsButtonGroup,
    CsCyberpunkToggle,
  },
  extends: CsStep,
  mixins: [onShowOnHide],
  computed: {
    copyright() {
      return `© ${new Date().getFullYear()} Taminator`;
    },
  },
  async onShow() {
    window.systemBars?.setStyle('light');
    document.documentElement.dataset.statusbarStyle = 'locked';
  },
  async onHide() {
    window.systemBars?.setStyle(this.$resolvedTheme);
    delete document.documentElement.dataset.statusbarStyle;
  },
};
</script>

<template>
  <div class="&">
    <div class="&__topbar">
      <CsCyberpunkToggle />
    </div>
    <div class="&__frame">
      <div class="&__logo-wrapper">
        <img
          src="/assets/aistudio/cyber_cat_transparent_5d1d5e79.png"
          alt="Taminator Logo"
          class="&__logo"
        >
        <div class="&__wordmark-text">
          TAMINATOR
        </div>
      </div>
      <CsButtonGroup class="&__button-group">
        <CsButton
          type="primary"
          @click="next('passphraseGeneration')"
        >
          {{ $t('Create new wallet') }}
        </CsButton>
        <CsButton
          type="primary-link"
          @click="next('login')"
        >
          {{ $t('Open existing wallet') }}
        </CsButton>
      </CsButtonGroup>
    </div>
    <div class="&__copyright">
      {{ copyright }}
    </div>
  </div>
</template>

<style lang="scss">
  .#{ $filename } {
    display: flex;
    height: 100%;
    flex-direction: column;
    align-items: center;
    padding:
      calc(var(--spacing-3xl) + env(safe-area-inset-top))
      calc(var(--spacing-xl) + env(safe-area-inset-right))
      max(var(--spacing-3xl), env(safe-area-inset-bottom))
      calc(var(--spacing-xl) + env(safe-area-inset-left));
    background-color: var(--color-background-brand);
    gap: var(--spacing-5xl);
    overflow-y: auto;

    &.slide-left-leave-active {
      transition: opacity 0.1s ease-out;
    }

    &.slide-right-enter-active {
      transition: opacity 0.1s ease-in 0.1s;
    }

    &.slide-left-leave-to,
    &.slide-right-enter-from {
      opacity: 0;
    }

    &__topbar {
      display: flex;
      width: 100%;
      max-width: var(--desktop-max-width);
      justify-content: flex-end;
      flex-shrink: 0;
    }

    &__frame {
      display: flex;
      width: 100%;
      flex-direction: column;
      flex-grow: 1;
      align-items: center;
      gap: var(--spacing-4xl);
      @include breakpoint(lg) {
        justify-content: center;
      }
    }

    &__logo-wrapper {
      display: flex;
      flex-direction: column;
      flex-grow: 1;
      align-items: center;
      justify-content: center;
      gap: var(--spacing-md);
      @include breakpoint(lg) {
        flex-grow: 0;
      }
    }

    &__logo {
      width: 9.5rem;
      max-width: 100%;
      height: auto;
      object-fit: contain;
      image-rendering: -webkit-optimize-contrast;
    }

    &__wordmark-text {
      font-family: 'Orbitron', 'Chakra Petch', sans-serif;
      font-weight: 700;
      font-size: 1.85rem;
      letter-spacing: 0.18em;
      color: var(--color-primary, #0057ff);
      text-transform: uppercase;
      text-shadow: 0 0 10px rgba(0, 140, 255, 0.35);
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
      margin-top: 0.25rem;
    }

    &__button-group {
      width: 100%;
      @include breakpoint(lg) {
        width: auto;
      }
    }

    &__copyright {
      @include text-xs;
      color: var(--color-secondary);
    }
  }
</style>

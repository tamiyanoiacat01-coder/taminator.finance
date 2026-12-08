<script>
import CsLoader from './CsLoader.vue';

export default {
  components: {
    CsLoader,
  },
  props: {
    type: {
      type: String,
      default: '',
    },
    size: {
      type: String,
      default: '',
    },
    disabled: {
      type: Boolean,
      default: false,
    },
    small: {
      type: Boolean,
      default: false,
    },
    isLoading: {
      type: Boolean,
      default: false,
    },
  },
  emits: ['click'],
  data() {
    return {
      rippleActive: false,
      rippleStyle: {},
    };
  },
  computed: {
    showProcessingText() {
      return !this.small && !this.$slots.circle && (this.type === 'primary' || this.type === 'secondary');
    },
  },
  beforeUnmount() {
    if (this._rippleTimer) {
      clearTimeout(this._rippleTimer);
      this._rippleTimer = null;
    }
  },
  methods: {
    handlePointerDown(event) {
      if (this.isLoading || this.disabled) return;
      if (typeof document === 'undefined' || !document.documentElement.classList.contains('cyberpunk-active')) {
        return;
      }
      const rect = this.$el?.getBoundingClientRect?.();
      if (!rect) return;
      const x = event.clientX ? event.clientX - rect.left : rect.width / 2;
      const y = event.clientY ? event.clientY - rect.top : rect.height / 2;
      this.rippleStyle = {
        '--ripple-x': `${x}px`,
        '--ripple-y': `${y}px`,
      };
      this.rippleActive = false;
      requestAnimationFrame(() => {
        this.rippleActive = true;
      });
      if (this._rippleTimer) clearTimeout(this._rippleTimer);
      this._rippleTimer = setTimeout(() => {
        this.rippleActive = false;
        this._rippleTimer = null;
      }, 450);
    },
  },
};
</script>

<template>
  <button
    type="button"
    class="&"
    :class="{
      [`&--${type}`]: type,
      '&--small': small,
      '&--loading': isLoading,
      '&--rippling': rippleActive,
    }"
    :style="rippleStyle"
    :disabled="disabled"
    @pointerdown="handlePointerDown"
    @click="!isLoading && !disabled && $emit('click')"
  >
    <span
      class="&__ripple"
      aria-hidden="true"
    />
    <template v-if="isLoading">
      <span
        v-if="showProcessingText"
        class="&__processing"
      >
        PROCESSING...
      </span>
      <CsLoader :type="type" />
    </template>
    <template v-else>
      <div
        v-if="$slots.circle"
        class="&__circle"
      >
        <slot name="circle" />
      </div>
      <slot />
    </template>
  </button>
</template>

<style lang="scss">
  %base-button {
    display: flex;
    overflow: hidden;
    height: 3.5rem;
    align-items: center;
    justify-content: center;
    padding: 0 var(--spacing-lg);
    border-radius: 0.625rem;
    gap: var(--spacing-md);
    line-height: 1.2;
    transition: background-color 0.15s ease-in-out, color 0.15s ease-in-out;

    @include text-md;
    @include text-bold;

    &:disabled {
      opacity: 0.4;
    }

    svg {
      width: var(--spacing-xl);
      height: var(--spacing-xl);
      flex-shrink: 0;

      [stroke] {
        stroke: var(--color-text);
      }

      [fill] {
        fill: var(--color-text);
      }
    }
  }
  .#{ $filename } {
    $self: &;

    &__ripple,
    &__processing {
      display: none;
    }

    &:disabled {
      pointer-events: none;
    }

    &__circle {
      display: flex;
      width: 3.5rem;
      height: 3.5rem;
      align-items: center;
      justify-content: center;
      border-radius: 50%;
      background-color: var(--color-secondary-light);

      @include hover {
        background-color: var(--color-secondary-light-d-5);
      }

      &:active {
        background-color: var(--color-secondary-light-d-10);
      }
    }

    &--base {
      @extend %base-button;
    }

    &--primary {
      @extend %base-button;
      background-color: var(--color-primary-brand);
      color: var(--color-primary-button-text);

      @include hover {
        background-color: var(--color-primary-brand-d-10);
      }

      &:active {
        background-color: var(--color-primary-brand-d-15);
      }

      svg {
        [stroke] {
          stroke: var(--color-primary-button-text);
        }

        [fill] {
          fill: var(--color-primary-button-text);
        }
      }
    }

    &--secondary {
      @extend %base-button;
      background-color: var(--color-secondary-light);

      @include hover {
        background-color: var(--color-secondary-light-d-5);
      }

      &:active {
        background-color: var(--color-secondary-light-d-7);
      }
    }

    &--primary-light {
      @extend %base-button;
      background-color: var(--color-primary-light);
      color: var(--color-primary);

      @include hover {
        background-color: var(--color-primary-light-d-5);
      }

      &:active {
        background-color: var(--color-primary-light-d-7);
      }

      svg {
        [stroke] {
          stroke: var(--color-primary);
        }

        [fill] {
          fill: var(--color-primary);
        }
      }
    }

    &--danger-light {
      @extend %base-button;
      background-color: var(--color-danger-light);
      color: var(--color-danger);

      @include hover {
        background-color: var(--color-danger-light-d-5);
      }

      &:active {
        background-color: var(--color-danger-light-d-7);
      }

      svg {
        [stroke] {
          stroke: var(--color-danger);
        }

        [fill] {
          fill: var(--color-danger);
        }
      }
    }

    &--primary-link {
      @extend %base-button;
      background-color: transparent;
      color: var(--color-primary);

      @include hover {
        color: var(--color-primary-d-10);
      }

      &:active {
        color: var(--color-primary-d-15);
      }

      svg {
        [stroke] {
          stroke: var(--color-primary);
        }

        [fill] {
          fill: var(--color-primary);
        }
      }
    }

    &--white-link {
      @extend %base-button;
      background-color: transparent;
      color: var(--color-white);

      @include hover {
        color: var(--color-white-d-10);
      }

      &:active {
        color: var(--color-white-d-15);
      }

      svg {
        [stroke] {
          stroke: var(--color-white);
        }

        [fill] {
          fill: var(--color-white);
        }
      }
    }

    &--danger-link {
      @extend %base-button;
      background-color: transparent;
      color: var(--color-danger);

      @include hover {
        color: var(--color-danger-d-10);
      }

      &:active {
        color: var(--color-danger-d-15);
      }

      svg {
        [stroke] {
          stroke: var(--color-danger);
        }

        [fill] {
          fill: var(--color-danger);
        }
      }
    }

    &--circle {
      @extend %base-button;
      height: auto;
      flex: 1 0 var(--spacing-5xl);
      flex-direction: column;
      justify-content: flex-start;
      padding: 0;
      font-weight: var(--font-weight-regular);
      gap: var(--spacing-xs);
      overflow-wrap: anywhere;

      @include text-sm;
    }

    &--small {
      height: 2.75rem;
    }

    &--loading {
      pointer-events: none;
    }
  }
</style>

<script>
import { cyberpunkTheme, toggleCyberpunkMode } from '../lib/cyberpunkTheme.js';

export default {
  computed: {
    theme() {
      return cyberpunkTheme;
    },
    isOn() {
      return cyberpunkTheme.isOn;
    },
    booting() {
      return cyberpunkTheme.booting;
    },
  },
  methods: {
    toggle() {
      toggleCyberpunkMode();
    },
  },
};
</script>

<template>
  <button
    type="button"
    class="cs-cyberpunk-toggle"
    :class="{ 'cs-cyberpunk-toggle--on': isOn }"
    :aria-pressed="isOn"
    title="Toggle Taminator Cyber UI"
    @click="toggle"
  >
    <span class="cs-cyberpunk-toggle__switch">
      <span class="cs-cyberpunk-toggle__trail" />
      <span class="cs-cyberpunk-toggle__knob" />
    </span>
    <span class="cs-cyberpunk-toggle__text">{{ isOn ? 'ON' : 'OFF' }}</span>

    <teleport to="body">
      <div
        v-if="booting"
        class="cyberpunk-power-screen"
        aria-hidden="true"
      >
        <div class="cyberpunk-power-sweep" />
        <div class="cyberpunk-power-glow" />
        <div class="cyberpunk-power-message">
          TAMINATOR // ONLINE
        </div>
      </div>
    </teleport>
  </button>
</template>

<style lang="scss">
.cs-cyberpunk-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 2.15rem;
  padding: 0.3rem 0.7rem 0.3rem 0.38rem;
  background: var(--color-secondary-light, #f3f6fa);
  border: 1px solid var(--color-neutral, #cbd5e1);
  border-radius: 9999px;
  cursor: pointer;
  user-select: none;
  flex-shrink: 0;
  white-space: nowrap;
  transition:
    background 0.3s cubic-bezier(0.16, 1, 0.3, 1),
    border-color 0.3s cubic-bezier(0.16, 1, 0.3, 1),
    box-shadow 0.3s cubic-bezier(0.16, 1, 0.3, 1),
    color 0.25s ease,
    transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
  font-size: 0.6875rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--color-secondary, #5c6b7a);

  &:hover {
    border-color: var(--color-primary, #0057ff);
    color: var(--color-text, #0f172a);
    transform: translateY(-1px);
  }

  &:active {
    transform: scale(0.96);
  }

  &__switch {
    display: inline-block;
    width: 2.2rem;
    height: 1.15rem;
    background: var(--color-neutral, #cbd5e1);
    border-radius: 9999px;
    position: relative;
    overflow: hidden;
    transition: background 0.3s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.3s ease, border-color 0.3s ease;
    border: 1px solid transparent;
  }

  &__trail {
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, rgba(0, 212, 255, 0.05), rgba(0, 212, 255, 0.65));
    opacity: 0;
    transform: translateX(-100%);
    transition: transform 0.32s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.25s ease;
    pointer-events: none;
  }

  &__knob {
    display: block;
    width: 0.82rem;
    height: 0.82rem;
    background: #fff;
    border-radius: 9999px;
    position: absolute;
    top: 50%;
    left: 2px;
    transform: translate(0, -50%) scaleX(1);
    transition:
      transform 0.32s cubic-bezier(0.16, 1, 0.3, 1),
      background 0.28s ease,
      box-shadow 0.28s ease;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.25);
  }

  &__text {
    line-height: 1;
    min-width: 1.85em;
    text-align: center;
  }

  &--on {
    background: linear-gradient(135deg, rgba(10, 42, 107, 0.95), rgba(16, 70, 178, 0.9));
    border-color: rgba(0, 212, 255, 0.9);
    color: #e6fbff;
    border-radius: 10px 3px 10px 3px;
    box-shadow:
      0 0 18px rgba(0, 212, 255, 0.52),
      inset 0 0 10px rgba(0, 212, 255, 0.22);

    &:hover {
      border-color: #8cf2ff;
      color: #ffffff;
      box-shadow:
        0 0 26px rgba(0, 212, 255, 0.78),
        inset 0 0 14px rgba(0, 212, 255, 0.32);
    }

    .cs-cyberpunk-toggle__switch {
      background: rgba(4, 24, 68, 0.9);
      border-color: #00d4ff;
      box-shadow: inset 0 0 10px rgba(0, 212, 255, 0.55);
    }

    .cs-cyberpunk-toggle__trail {
      opacity: 1;
      transform: translateX(0);
    }

    .cs-cyberpunk-toggle__knob {
      transform: translate(1.04rem, -50%) scaleX(1);
      background: #7ef2ff;
      box-shadow: 0 0 10px #00d4ff, 0 0 20px #00d4ff;
      animation: cyberpunk-knob-stretch-on 0.34s cubic-bezier(0.16, 1, 0.3, 1);
    }

    .cs-cyberpunk-toggle__text {
      font-family: 'Orbitron', 'Share Tech Mono', monospace;
      color: #9bf4ff;
      text-shadow: 0 0 10px rgba(0, 212, 255, 0.85);
    }
  }
}

.cyberpunk-power-screen {
  position: fixed;
  inset: 0;
  z-index: 99999;
  background: radial-gradient(circle at 50% 50%, rgba(30, 107, 255, 0.38) 0%, rgba(6, 24, 72, 0.62) 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  overflow: hidden;
  animation: cyberpunk-power-fade 1.05s cubic-bezier(0.16, 1, 0.3, 1) forwards;
}

.cyberpunk-power-sweep {
  position: absolute;
  top: -10%;
  left: -10%;
  width: 120%;
  height: 8px;
  background: linear-gradient(90deg, transparent, #00d4ff, #b8f6ff, #00d4ff, transparent);
  box-shadow: 0 0 32px 10px rgba(0, 212, 255, 0.85);
  animation: cyberpunk-sweep-anim 0.78s cubic-bezier(0.16, 1, 0.3, 1) forwards;
}

.cyberpunk-power-glow {
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at 50% 50%, rgba(0, 212, 255, 0.45) 0%, rgba(30, 107, 255, 0.18) 45%, transparent 72%);
  animation: cyberpunk-power-glow 1.05s ease forwards;
}

.cyberpunk-power-message {
  font-family: 'Orbitron', 'Share Tech Mono', monospace;
  font-size: clamp(1rem, 2.5vw, 1.45rem);
  font-weight: 800;
  color: #f0fcff;
  letter-spacing: 0.24em;
  text-shadow: 0 0 16px #00d4ff, 0 0 34px #1e6bff;
  animation: cyberpunk-text-pulse 1.05s cubic-bezier(0.16, 1, 0.3, 1) forwards;
  z-index: 2;
  text-align: center;
  padding: 0 1rem;
}

@keyframes cyberpunk-knob-stretch-on {
  0% { transform: translate(0, -50%) scaleX(1); }
  45% { transform: translate(0.45rem, -50%) scaleX(1.48); }
  100% { transform: translate(1.04rem, -50%) scaleX(1); }
}

@keyframes cyberpunk-sweep-anim {
  0% { top: -4%; opacity: 0.25; }
  18% { opacity: 1; }
  100% { top: 104%; opacity: 0; }
}

@keyframes cyberpunk-power-glow {
  0% { opacity: 0; transform: scale(0.82); }
  42% { opacity: 1; transform: scale(1.04); }
  100% { opacity: 0; transform: scale(1.18); }
}

@keyframes cyberpunk-power-fade {
  0% { opacity: 0; }
  16% { opacity: 1; }
  72% { opacity: 0.85; }
  100% { opacity: 0; }
}

@keyframes cyberpunk-text-pulse {
  0% { opacity: 0; transform: scale(0.92); letter-spacing: 0.34em; }
  35% { opacity: 1; transform: scale(1.02); letter-spacing: 0.24em; }
  100% { opacity: 0; transform: scale(1.05); }
}

@media (prefers-reduced-motion: reduce) {
  .cs-cyberpunk-toggle,
  .cs-cyberpunk-toggle__switch,
  .cs-cyberpunk-toggle__trail,
  .cs-cyberpunk-toggle__knob,
  .cyberpunk-power-screen,
  .cyberpunk-power-sweep,
  .cyberpunk-power-glow,
  .cyberpunk-power-message {
    transition: none !important;
    animation: none !important;
  }
}
</style>

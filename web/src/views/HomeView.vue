<script>
import { cyberpunkTheme } from '../lib/cyberpunkTheme.js';

export default {
  computed: {
    isCyberpunk() {
      return cyberpunkTheme.isOn;
    },
  },
};
</script>

<template>
  <div
    class="&"
    :class="{ '&--cyberpunk': isCyberpunk }"
  >
    <svg
      v-if="isCyberpunk"
      class="&__cyber-stage"
      viewBox="0 0 900 760"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <pattern
          id="home-hex-grid"
          width="48"
          height="82"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M24 0 L48 13.7 V41 L24 54.7 L0 41 V13.7 Z M24 54.7 V82 M48 41 L72 54.7 M0 41 L-24 54.7"
            fill="none"
            stroke="#00D4FF"
            stroke-opacity="0.16"
            stroke-width="0.8"
          />
        </pattern>
        <pattern
          id="home-hex-dense"
          width="24"
          height="41"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M12 0 L24 6.8 V20.5 L12 27.3 L0 20.5 V6.8 Z M12 27.3 V41"
            fill="none"
            stroke="#38E4FF"
            stroke-opacity="0.22"
            stroke-width="0.65"
          />
        </pattern>
        <radialGradient
          id="home-core-halo"
          cx="50%"
          cy="48%"
          r="52%"
        >
          <stop offset="0%" stop-color="#00D4FF" stop-opacity="0.34" />
          <stop offset="42%" stop-color="#1E6BFF" stop-opacity="0.18" />
          <stop offset="100%" stop-color="#041030" stop-opacity="0" />
        </radialGradient>
        <linearGradient id="home-wall-left" x1="0%" y1="30%" x2="100%" y2="55%">
          <stop offset="0%" stop-color="#030D2B" stop-opacity="0.82" />
          <stop offset="60%" stop-color="#082464" stop-opacity="0.68" />
          <stop offset="100%" stop-color="#0E3D9E" stop-opacity="0.44" />
        </linearGradient>
        <linearGradient id="home-wall-right" x1="100%" y1="30%" x2="0%" y2="55%">
          <stop offset="0%" stop-color="#030D2B" stop-opacity="0.82" />
          <stop offset="60%" stop-color="#082464" stop-opacity="0.68" />
          <stop offset="100%" stop-color="#0E3D9E" stop-opacity="0.44" />
        </linearGradient>
        <linearGradient id="home-vein-left" x1="0%" y1="50%" x2="100%" y2="50%">
          <stop offset="0%" stop-color="#1E6BFF" stop-opacity="0.48" />
          <stop offset="55%" stop-color="#00D4FF" stop-opacity="0.96" />
          <stop offset="100%" stop-color="#C8FAFF" stop-opacity="1" />
        </linearGradient>
        <linearGradient id="home-vein-right" x1="100%" y1="50%" x2="0%" y2="50%">
          <stop offset="0%" stop-color="#1E6BFF" stop-opacity="0.48" />
          <stop offset="55%" stop-color="#00D4FF" stop-opacity="0.96" />
          <stop offset="100%" stop-color="#C8FAFF" stop-opacity="1" />
        </linearGradient>
        <filter id="home-vein-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="3.2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <!-- Hex lattice & center ambient glow -->
      <rect width="900" height="760" fill="url(#home-hex-grid)" />
      <rect width="900" height="760" fill="url(#home-core-halo)" />

      <!-- Chamber perspective lines -->
      <g fill="none" stroke="#00D4FF" stroke-opacity="0.24" stroke-width="1.15">
        <rect x="210" y="135" width="480" height="490" rx="6" stroke="#38E4FF" stroke-opacity="0.34" />
        <line x1="0" y1="0" x2="210" y2="135" />
        <line x1="900" y1="0" x2="690" y2="135" />
        <line x1="0" y1="760" x2="210" y2="625" />
        <line x1="900" y1="760" x2="690" y2="625" />
        <line x1="150" y1="625" x2="750" y2="625" />
        <line x1="90" y1="680" x2="810" y2="680" />
        <line x1="360" y1="625" x2="310" y2="760" />
        <line x1="450" y1="625" x2="450" y2="760" />
        <line x1="540" y1="625" x2="590" y2="760" />
      </g>

      <!-- Top & bottom tech wall rails -->
      <polyline
        points="0,42 180,42 204,58 696,58 720,42 900,42"
        fill="none"
        stroke="#00D4FF"
        stroke-opacity="0.78"
        stroke-width="2"
        filter="url(#home-vein-glow)"
      />
      <polyline
        points="0,718 164,718 196,738 704,738 736,718 900,718"
        fill="none"
        stroke="#1E6BFF"
        stroke-opacity="0.62"
        stroke-width="1.6"
      />

      <!-- Stepped Left Tech Wall Plates -->
      <g>
        <polygon
          points="0,42 108,42 140,74 140,260 112,288 112,462 144,494 144,680 112,718 0,718"
          fill="url(#home-wall-left)"
          stroke="#1E6BFF"
          stroke-opacity="0.54"
          stroke-width="1.3"
        />
        <polygon
          points="12,102 96,102 120,126 120,234 96,258 12,258"
          fill="url(#home-hex-dense)"
          stroke="#00D4FF"
          stroke-opacity="0.4"
          stroke-width="1"
        />
        <polygon
          points="12,504 96,504 124,532 124,644 96,672 12,672"
          fill="url(#home-hex-dense)"
          stroke="#00D4FF"
          stroke-opacity="0.4"
          stroke-width="1"
        />
        <polygon
          points="140,186 218,186 254,222 254,344 212,386 112,386 112,288 140,260"
          fill="url(#home-wall-left)"
          fill-opacity="0.78"
          stroke="#00D4FF"
          stroke-opacity="0.46"
          stroke-width="1.2"
        />
      </g>

      <!-- Stepped Right Tech Wall Plates -->
      <g>
        <polygon
          points="900,42 792,42 760,74 760,260 788,288 788,462 756,494 756,680 788,718 900,718"
          fill="url(#home-wall-right)"
          stroke="#1E6BFF"
          stroke-opacity="0.54"
          stroke-width="1.3"
        />
        <polygon
          points="888,102 804,102 780,126 780,234 804,258 888,258"
          fill="url(#home-hex-dense)"
          stroke="#00D4FF"
          stroke-opacity="0.4"
          stroke-width="1"
        />
        <polygon
          points="888,504 804,504 776,532 776,644 804,672 888,672"
          fill="url(#home-hex-dense)"
          stroke="#00D4FF"
          stroke-opacity="0.4"
          stroke-width="1"
        />
        <polygon
          points="760,186 682,186 646,222 646,344 688,386 788,386 788,288 760,260"
          fill="url(#home-wall-right)"
          fill-opacity="0.78"
          stroke="#00D4FF"
          stroke-opacity="0.46"
          stroke-width="1.2"
        />
      </g>

      <!-- Left Electric-Blue Cybernetic Veins -->
      <g fill="none" stroke-linecap="round" stroke-linejoin="round">
        <path d="M -10 88 L 96 88 L 146 138 L 248 138 L 296 186" stroke="#1E6BFF" stroke-width="6.5" stroke-opacity="0.34" />
        <path d="M -10 88 L 96 88 L 146 138 L 248 138 L 296 186" stroke="url(#home-vein-left)" stroke-width="2" filter="url(#home-vein-glow)" />
        <path class="&__vein-pulse" d="M -10 88 L 96 88 L 146 138 L 248 138 L 296 186" stroke="#D4FAFF" stroke-width="2.4" />

        <path d="M -10 310 L 82 310 L 130 262 L 214 262 L 254 302 L 302 302" stroke="#1E6BFF" stroke-width="6" stroke-opacity="0.34" />
        <path d="M -10 310 L 82 310 L 130 262 L 214 262 L 254 302 L 302 302" stroke="url(#home-vein-left)" stroke-width="1.9" filter="url(#home-vein-glow)" />
        <path class="&__vein-pulse &__vein-pulse--d1" d="M -10 310 L 82 310 L 130 262 L 214 262 L 254 302 L 302 302" stroke="#B8F6FF" stroke-width="2.2" />

        <path d="M 164 262 L 164 422 L 222 422 L 260 384 L 298 384" stroke="url(#home-vein-left)" stroke-width="1.4" stroke-opacity="0.82" filter="url(#home-vein-glow)" />

        <path d="M -10 536 L 96 536 L 154 478 L 236 478 L 280 522 L 320 522" stroke="#1E6BFF" stroke-width="6" stroke-opacity="0.34" />
        <path d="M -10 536 L 96 536 L 154 478 L 236 478 L 280 522 L 320 522" stroke="url(#home-vein-left)" stroke-width="1.9" filter="url(#home-vein-glow)" />
        <path class="&__vein-pulse &__vein-pulse--d2" d="M -10 536 L 96 536 L 154 478 L 236 478 L 280 522 L 320 522" stroke="#B8F6FF" stroke-width="2.2" />

        <path d="M -10 662 L 110 662 L 162 610 L 260 610 L 308 658" stroke="url(#home-vein-left)" stroke-width="1.6" stroke-opacity="0.88" filter="url(#home-vein-glow)" />

        <g fill="#C8FAFF" filter="url(#home-vein-glow)">
          <circle cx="296" cy="186" r="3.6" />
          <circle cx="302" cy="302" r="3.4" />
          <circle cx="298" cy="384" r="2.8" />
          <circle cx="320" cy="522" r="3.4" />
          <circle cx="308" cy="658" r="3.2" />
        </g>
      </g>

      <!-- Right Electric-Blue Cybernetic Veins -->
      <g fill="none" stroke-linecap="round" stroke-linejoin="round">
        <path d="M 910 88 L 804 88 L 754 138 L 652 138 L 604 186" stroke="#1E6BFF" stroke-width="6.5" stroke-opacity="0.34" />
        <path d="M 910 88 L 804 88 L 754 138 L 652 138 L 604 186" stroke="url(#home-vein-right)" stroke-width="2" filter="url(#home-vein-glow)" />
        <path class="&__vein-pulse &__vein-pulse--d2" d="M 910 88 L 804 88 L 754 138 L 652 138 L 604 186" stroke="#D4FAFF" stroke-width="2.4" />

        <path d="M 910 310 L 818 310 L 770 262 L 686 262 L 646 302 L 598 302" stroke="#1E6BFF" stroke-width="6" stroke-opacity="0.34" />
        <path d="M 910 310 L 818 310 L 770 262 L 686 262 L 646 302 L 598 302" stroke="url(#home-vein-right)" stroke-width="1.9" filter="url(#home-vein-glow)" />
        <path class="&__vein-pulse" d="M 910 310 L 818 310 L 770 262 L 686 262 L 646 302 L 598 302" stroke="#B8F6FF" stroke-width="2.2" />

        <path d="M 736 262 L 736 422 L 678 422 L 640 384 L 602 384" stroke="url(#home-vein-right)" stroke-width="1.4" stroke-opacity="0.82" filter="url(#home-vein-glow)" />

        <path d="M 910 536 L 804 536 L 746 478 L 664 478 L 620 522 L 580 522" stroke="#1E6BFF" stroke-width="6" stroke-opacity="0.34" />
        <path d="M 910 536 L 804 536 L 746 478 L 664 478 L 620 522 L 580 522" stroke="url(#home-vein-right)" stroke-width="1.9" filter="url(#home-vein-glow)" />
        <path class="&__vein-pulse &__vein-pulse--d1" d="M 910 536 L 804 536 L 746 478 L 664 478 L 620 522 L 580 522" stroke="#B8F6FF" stroke-width="2.2" />

        <path d="M 910 662 L 790 662 L 738 610 L 640 610 L 592 658" stroke="url(#home-vein-right)" stroke-width="1.6" stroke-opacity="0.88" filter="url(#home-vein-glow)" />

        <g fill="#C8FAFF" filter="url(#home-vein-glow)">
          <circle cx="604" cy="186" r="3.6" />
          <circle cx="598" cy="302" r="3.4" />
          <circle cx="602" cy="384" r="2.8" />
          <circle cx="580" cy="522" r="3.4" />
          <circle cx="592" cy="658" r="3.2" />
        </g>
      </g>

      <!-- Moving Serpentine Beam Snakes slithering continuously around the Home screen -->
      <g class="&__snakes" fill="none" stroke-linecap="round" stroke-linejoin="round">
        <!-- Subtle ambient circuit path guide for outer serpent -->
        <path
          d="M 150 70 C 280 20, 380 120, 460 70 C 550 18, 660 115, 760 70 C 855 110, 865 235, 795 330 C 735 410, 855 510, 795 620 C 755 695, 640 650, 530 695 C 430 735, 310 645, 165 690 C 65 720, 45 610, 105 510 C 165 410, 45 305, 105 190 C 130 135, 115 84, 150 70 Z"
          stroke="#00D4FF"
          stroke-opacity="0.12"
          stroke-width="1.2"
        />

        <!-- Serpent 1 (Outer undulating beam snake, continuous 11s loop) -->
        <path
          d="M 150 70 C 280 20, 380 120, 460 70 C 550 18, 660 115, 760 70 C 855 110, 865 235, 795 330 C 735 410, 855 510, 795 620 C 755 695, 640 650, 530 695 C 430 735, 310 645, 165 690 C 65 720, 45 610, 105 510 C 165 410, 45 305, 105 190 C 130 135, 115 84, 150 70 Z"
          pathLength="1000"
          stroke="#1E6BFF"
          stroke-width="7"
          stroke-opacity="0.55"
          stroke-dasharray="150 850"
          filter="url(#home-vein-glow)"
        >
          <animate attributeName="stroke-dashoffset" from="1150" to="150" dur="11s" repeatCount="indefinite" />
        </path>
        <path
          d="M 150 70 C 280 20, 380 120, 460 70 C 550 18, 660 115, 760 70 C 855 110, 865 235, 795 330 C 735 410, 855 510, 795 620 C 755 695, 640 650, 530 695 C 430 735, 310 645, 165 690 C 65 720, 45 610, 105 510 C 165 410, 45 305, 105 190 C 130 135, 115 84, 150 70 Z"
          pathLength="1000"
          stroke="#00D4FF"
          stroke-width="3.2"
          stroke-opacity="0.95"
          stroke-dasharray="85 915"
          filter="url(#home-vein-glow)"
        >
          <animate attributeName="stroke-dashoffset" from="1085" to="85" dur="11s" repeatCount="indefinite" />
        </path>
        <path
          d="M 150 70 C 280 20, 380 120, 460 70 C 550 18, 660 115, 760 70 C 855 110, 865 235, 795 330 C 735 410, 855 510, 795 620 C 755 695, 640 650, 530 695 C 430 735, 310 645, 165 690 C 65 720, 45 610, 105 510 C 165 410, 45 305, 105 190 C 130 135, 115 84, 150 70 Z"
          pathLength="1000"
          stroke="#E4FCFF"
          stroke-width="2"
          stroke-dasharray="22 978"
        >
          <animate attributeName="stroke-dashoffset" from="1022" to="22" dur="11s" repeatCount="indefinite" />
        </path>
        <circle class="&__snake-head" r="4.5" fill="#FFFFFF" filter="url(#home-vein-glow)">
          <animateMotion
            dur="11s"
            repeatCount="indefinite"
            path="M 150 70 C 280 20, 380 120, 460 70 C 550 18, 660 115, 760 70 C 855 110, 865 235, 795 330 C 735 410, 855 510, 795 620 C 755 695, 640 650, 530 695 C 430 735, 310 645, 165 690 C 65 720, 45 610, 105 510 C 165 410, 45 305, 105 190 C 130 135, 115 84, 150 70 Z"
          />
        </circle>

        <!-- Serpent 1B (Opposite phase companion snake along the same undulating track) -->
        <path
          d="M 150 70 C 280 20, 380 120, 460 70 C 550 18, 660 115, 760 70 C 855 110, 865 235, 795 330 C 735 410, 855 510, 795 620 C 755 695, 640 650, 530 695 C 430 735, 310 645, 165 690 C 65 720, 45 610, 105 510 C 165 410, 45 305, 105 190 C 130 135, 115 84, 150 70 Z"
          pathLength="1000"
          stroke="#00D4FF"
          stroke-width="3"
          stroke-opacity="0.88"
          stroke-dasharray="78 922"
          filter="url(#home-vein-glow)"
        >
          <animate attributeName="stroke-dashoffset" from="1078" to="78" dur="11s" begin="-5.5s" repeatCount="indefinite" />
        </path>
        <path
          d="M 150 70 C 280 20, 380 120, 460 70 C 550 18, 660 115, 760 70 C 855 110, 865 235, 795 330 C 735 410, 855 510, 795 620 C 755 695, 640 650, 530 695 C 430 735, 310 645, 165 690 C 65 720, 45 610, 105 510 C 165 410, 45 305, 105 190 C 130 135, 115 84, 150 70 Z"
          pathLength="1000"
          stroke="#D8FBFF"
          stroke-width="1.8"
          stroke-dasharray="18 982"
        >
          <animate attributeName="stroke-dashoffset" from="1018" to="18" dur="11s" begin="-5.5s" repeatCount="indefinite" />
        </path>
        <circle class="&__snake-head" r="3.8" fill="#E4FCFF" filter="url(#home-vein-glow)">
          <animateMotion
            dur="11s"
            begin="-5.5s"
            repeatCount="indefinite"
            path="M 150 70 C 280 20, 380 120, 460 70 C 550 18, 660 115, 760 70 C 855 110, 865 235, 795 330 C 735 410, 855 510, 795 620 C 755 695, 640 650, 530 695 C 430 735, 310 645, 165 690 C 65 720, 45 610, 105 510 C 165 410, 45 305, 105 190 C 130 135, 115 84, 150 70 Z"
          />
        </circle>

        <!-- Serpent 2 (Inner orbital S-curve beam snake gliding around the Taminator core) -->
        <path
          d="M 240 190 C 360 130, 540 245, 660 190 C 735 245, 610 475, 660 570 C 540 630, 360 515, 240 570 C 165 515, 290 285, 240 190 Z"
          pathLength="1000"
          stroke="#1E6BFF"
          stroke-width="6"
          stroke-opacity="0.48"
          stroke-dasharray="130 870"
          filter="url(#home-vein-glow)"
        >
          <animate attributeName="stroke-dashoffset" from="1130" to="130" dur="8.2s" repeatCount="indefinite" />
        </path>
        <path
          d="M 240 190 C 360 130, 540 245, 660 190 C 735 245, 610 475, 660 570 C 540 630, 360 515, 240 570 C 165 515, 290 285, 240 190 Z"
          pathLength="1000"
          stroke="#38E4FF"
          stroke-width="2.6"
          stroke-dasharray="72 928"
          filter="url(#home-vein-glow)"
        >
          <animate attributeName="stroke-dashoffset" from="1072" to="72" dur="8.2s" repeatCount="indefinite" />
        </path>
        <path
          d="M 240 190 C 360 130, 540 245, 660 190 C 735 245, 610 475, 660 570 C 540 630, 360 515, 240 570 C 165 515, 290 285, 240 190 Z"
          pathLength="1000"
          stroke="#FFFFFF"
          stroke-width="1.8"
          stroke-dasharray="18 982"
        >
          <animate attributeName="stroke-dashoffset" from="1018" to="18" dur="8.2s" repeatCount="indefinite" />
        </path>
        <circle class="&__snake-head" r="4" fill="#FFFFFF" filter="url(#home-vein-glow)">
          <animateMotion
            dur="8.2s"
            repeatCount="indefinite"
            path="M 240 190 C 360 130, 540 245, 660 190 C 735 245, 610 475, 660 570 C 540 630, 360 515, 240 570 C 165 515, 290 285, 240 190 Z"
          />
        </circle>
      </g>
    </svg>

    <div
      v-if="isCyberpunk"
      class="&__cyber-core"
    >
      <div class="&__cyber-crest">
        <img
          src="/assets/aistudio/cyber_cat_transparent_5d1d5e79.png"
          alt="Taminator"
          class="&__cyber-logo"
        >
        <div class="&__cyber-title">
          TAMINATOR
        </div>
      </div>
      <div class="&__cyber-copy">
        {{ $t('Crypto information will be displayed here.') }}
        <br>
        {{ $t('Select a crypto from your wallet.') }}
      </div>
    </div>

    <template v-else>
      {{ $t('Crypto information will be displayed here.') }}
      <br>
      {{ $t('Select a crypto from your wallet.') }}
    </template>
  </div>
</template>

<style lang="scss">
  .#{ $filename } {
    position: relative;
    display: flex;
    width: 100%;
    height: 100%;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: var(--spacing-md);
    text-align: center;
    overflow: hidden;
    @include text-md;

    &__cyber-stage {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      z-index: 0;
    }

    &__vein-pulse {
      stroke-dasharray: 28 280;
      stroke-dashoffset: 308;
      opacity: 0.95;
      animation: home-vein-travel 4.2s linear infinite;

      &--d1 {
        animation-delay: 1.3s;
        animation-duration: 4.8s;
      }

      &--d2 {
        animation-delay: 2.5s;
        animation-duration: 4.5s;
      }
    }

    &__cyber-core {
      position: relative;
      z-index: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--spacing-lg);
      max-width: 24rem;
      padding: var(--spacing-2xl) var(--spacing-xl);
      background: linear-gradient(165deg, rgba(8, 30, 88, 0.62) 0%, rgba(4, 15, 48, 0.72) 100%);
      border: 1px solid rgba(0, 212, 255, 0.52);
      border-radius: 16px 4px 16px 4px;
      box-shadow:
        0 0 34px rgba(0, 212, 255, 0.24),
        0 0 68px rgba(30, 107, 255, 0.18),
        inset 0 1px 0 rgba(168, 246, 255, 0.42);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
    }

    &__cyber-crest {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--spacing-xs);
    }

    &__cyber-logo {
      width: 5.5rem;
      height: 5.5rem;
      object-fit: contain;
      filter: drop-shadow(0 0 18px rgba(0, 212, 255, 0.65));
    }

    &__cyber-title {
      font-family: 'Orbitron', 'Rajdhani', sans-serif;
      font-weight: 700;
      font-size: 1.35rem;
      letter-spacing: 0.18em;
      color: #8cf2ff;
      text-shadow: 0 0 16px rgba(0, 212, 255, 0.75);
    }

    &__cyber-copy {
      color: #cfeaff;
      line-height: 1.55;
      text-shadow: 0 1px 6px rgba(2, 10, 34, 0.7);
    }
  }

  @keyframes home-vein-travel {
    0% {
      stroke-dashoffset: 308;
      opacity: 0;
    }
    15% {
      opacity: 0.95;
    }
    85% {
      opacity: 0.9;
    }
    100% {
      stroke-dashoffset: -36;
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .home-view__vein-pulse,
    .home-view__snakes {
      animation: none !important;
      display: none;
    }
  }
</style>

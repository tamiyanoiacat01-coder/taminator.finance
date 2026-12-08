<script>
import { measureText } from '../lib/helpers.js';

import CsButton from '../components/CsButton.vue';
import CsButtonGroup from '../components/CsButtonGroup.vue';
import CsCryptoList from '../components/CsCryptoList.vue';
import CsNavbarButton from '../components/CsNavbarButton.vue';
import CsCyberpunkToggle from '../components/CsCyberpunkToggle.vue';
import { cyberpunkTheme } from '../lib/cyberpunkTheme.js';

import BrowserIcon from '../assets/svg/browser.svg';
import HistoryIcon from '../assets/svg/history.svg';
import HomeIcon from '../assets/svg/home.svg';
import PlusIcon from '../assets/svg/plus.svg';
import SettingsIcon from '../assets/svg/settings.svg';

const CHANGE_PERIODS = ['1D', '7D', '14D', '1M', '1Y'];

export default {
  components: {
    BrowserIcon,
    CsButton,
    CsButtonGroup,
    CsCryptoList,
    CsNavbarButton,
    CsCyberpunkToggle,
    HistoryIcon,
    HomeIcon,
    PlusIcon,
    SettingsIcon,
  },
  props: {
    active: {
      type: Boolean,
      default: true,
    },
  },
  data() {
    return {
      changePeriodIndex: 0,
    };
  },
  computed: {
    portfolioData() {
      let totalBalance = 0;
      const changeAccumulator = CHANGE_PERIODS.reduce((result, key) => { result[key] = 0; return result; }, {});
      for (const item of this.$cryptos) {
        if (!item.market?.price || !item.balanceFiat) continue;
        const balance = item.balanceFiat;
        totalBalance += balance;
        const change = item.market.change || {};
        for (const period of CHANGE_PERIODS) {
          const percent = (change[period] || 0) / 100;
          changeAccumulator[period] += balance * percent;
        }
      }
      if (totalBalance > 0) {
        for (const period of CHANGE_PERIODS) {
          changeAccumulator[period] /= totalBalance;
        }
      }
      return {
        balance: totalBalance,
        changePercent: changeAccumulator,
      };
    },
    isPortfolioSyncing() {
      return this.$cryptos.some((item) => item.isSyncing);
    },
    portfolioBalanceSize() {
      if (this.$isHiddenBalance || this.isPortfolioSyncing) return 'normal';
      const str = this.$fiat(this.portfolioData.balance);
      const { width } = measureText(str);
      if (width < 120) return 'normal';
      if (width < 200) return 'large';
      return '';
    },
    changePeriod() {
      return CHANGE_PERIODS[this.changePeriodIndex];
    },
    changePeriodLabel() {
      switch (this.changePeriod) {
        case '1D':
          return this.$t('1 day');
        case '7D':
          return this.$t('7 days');
        case '14D':
          return this.$t('14 days');
        case '1M':
          return this.$t('1 month');
        case '1Y':
          return this.$t('1 year');
      }
    },
    isCyberpunk() {
      return cyberpunkTheme.isOn;
    },
  },
  methods: {
    nextChangePeriod() {
      if (this.$isHiddenBalance) return this.$account.toggleHiddenBalance();
      this.changePeriodIndex = (this.changePeriodIndex + 1) % CHANGE_PERIODS.length;
    },
  },
};
</script>

<template>
  <div
    class="&"
    :class="{ '&--active': active }"
  >
    <div
      v-if="isCyberpunk"
      class="&__cyber-anchor"
      aria-hidden="true"
    >
      <svg
        class="&__cyber-veins"
        viewBox="0 0 380 820"
        preserveAspectRatio="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern
            id="sidebar-hex"
            width="40"
            height="68"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M20 0 L40 11.4 V34.2 L20 45.6 L0 34.2 V11.4 Z M20 45.6 V68"
              fill="none"
              stroke="#00D4FF"
              stroke-opacity="0.14"
              stroke-width="0.7"
            />
          </pattern>
          <linearGradient id="sidebar-wall-l" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#031036" stop-opacity="0.72" />
            <stop offset="100%" stop-color="#0A2E7A" stop-opacity="0.12" />
          </linearGradient>
          <linearGradient id="sidebar-wall-r" x1="100%" y1="0%" x2="0%" y2="0%">
            <stop offset="0%" stop-color="#031036" stop-opacity="0.72" />
            <stop offset="100%" stop-color="#0A2E7A" stop-opacity="0.12" />
          </linearGradient>
          <filter id="sidebar-vein-glow" x="-40%" y="-20%" width="180%" height="140%">
            <feGaussianBlur stdDeviation="2.6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <rect width="380" height="820" fill="url(#sidebar-hex)" />

        <!-- Left & right chamfered tech wall trim -->
        <polygon points="0,36 18,36 30,54 30,204 14,220 14,568 30,584 30,740 16,768 0,768" fill="url(#sidebar-wall-l)" stroke="#1E6BFF" stroke-opacity="0.42" stroke-width="1" />
        <polygon points="380,36 362,36 350,54 350,204 366,220 366,568 350,584 350,740 364,768 380,768" fill="url(#sidebar-wall-r)" stroke="#1E6BFF" stroke-opacity="0.42" stroke-width="1" />

        <!-- Top cyber horizon rail -->
        <polyline points="0,48 64,48 78,60 302,60 316,48 380,48" fill="none" stroke="#00D4FF" stroke-opacity="0.58" stroke-width="1.4" filter="url(#sidebar-vein-glow)" />

        <!-- Side electric-blue cybernetic veins (hugging outer margin gutter) -->
        <g fill="none" stroke-linecap="round" stroke-linejoin="round">
          <path d="M -4 118 L 12 118 L 24 132 L 24 238 L 10 254" stroke="#1E6BFF" stroke-width="4" stroke-opacity="0.32" />
          <path d="M -4 118 L 12 118 L 24 132 L 24 238 L 10 254" stroke="#00D4FF" stroke-width="1.5" stroke-opacity="0.9" filter="url(#sidebar-vein-glow)" />
          <path d="M -4 432 L 14 432 L 26 446 L 26 544 L 12 560" stroke="#1E6BFF" stroke-width="4" stroke-opacity="0.32" />
          <path d="M -4 432 L 14 432 L 26 446 L 26 544 L 12 560" stroke="#00D4FF" stroke-width="1.5" stroke-opacity="0.88" filter="url(#sidebar-vein-glow)" />
          <path d="M -4 684 L 22 684 L 46 708 L 98 708" stroke="#00D4FF" stroke-width="1.4" stroke-opacity="0.72" filter="url(#sidebar-vein-glow)" />

          <path d="M 384 118 L 368 118 L 356 132 L 356 238 L 370 254" stroke="#1E6BFF" stroke-width="4" stroke-opacity="0.32" />
          <path d="M 384 118 L 368 118 L 356 132 L 356 238 L 370 254" stroke="#00D4FF" stroke-width="1.5" stroke-opacity="0.9" filter="url(#sidebar-vein-glow)" />
          <path d="M 384 432 L 366 432 L 354 446 L 354 544 L 368 560" stroke="#1E6BFF" stroke-width="4" stroke-opacity="0.32" />
          <path d="M 384 432 L 366 432 L 354 446 L 354 544 L 368 560" stroke="#00D4FF" stroke-width="1.5" stroke-opacity="0.88" filter="url(#sidebar-vein-glow)" />
          <path d="M 384 684 L 358 684 L 334 708 L 282 708" stroke="#00D4FF" stroke-width="1.4" stroke-opacity="0.72" filter="url(#sidebar-vein-glow)" />

          <g fill="#B8F6FF" filter="url(#sidebar-vein-glow)">
            <circle cx="10" cy="254" r="2.2" />
            <circle cx="12" cy="560" r="2.2" />
            <circle cx="98" cy="708" r="2.2" />
            <circle cx="370" cy="254" r="2.2" />
            <circle cx="368" cy="560" r="2.2" />
            <circle cx="282" cy="708" r="2.2" />
          </g>
        </g>

        <!-- Continuous slithering serpentine beam snake around the sidebar / mobile home screen -->
        <g class="&__snakes" fill="none" stroke-linecap="round" stroke-linejoin="round">
          <path
            d="M 48 20 C 140 6, 240 34, 332 20 C 374 44, 344 170, 368 290 C 384 370, 340 500, 368 620 C 380 710, 362 790, 332 800 C 240 816, 140 784, 48 800 C 12 786, 36 650, 12 520 C -4 430, 38 300, 12 180 C 2 110, 16 34, 48 20 Z"
            pathLength="1000"
            stroke="#1E6BFF"
            stroke-width="5.5"
            stroke-opacity="0.52"
            stroke-dasharray="135 865"
            filter="url(#sidebar-vein-glow)"
          >
            <animate attributeName="stroke-dashoffset" from="1135" to="135" dur="10s" repeatCount="indefinite" />
          </path>
          <path
            d="M 48 20 C 140 6, 240 34, 332 20 C 374 44, 344 170, 368 290 C 384 370, 340 500, 368 620 C 380 710, 362 790, 332 800 C 240 816, 140 784, 48 800 C 12 786, 36 650, 12 520 C -4 430, 38 300, 12 180 C 2 110, 16 34, 48 20 Z"
            pathLength="1000"
            stroke="#00D4FF"
            stroke-width="2.4"
            stroke-dasharray="76 924"
            filter="url(#sidebar-vein-glow)"
          >
            <animate attributeName="stroke-dashoffset" from="1076" to="76" dur="10s" repeatCount="indefinite" />
          </path>
          <path
            d="M 48 20 C 140 6, 240 34, 332 20 C 374 44, 344 170, 368 290 C 384 370, 340 500, 368 620 C 380 710, 362 790, 332 800 C 240 816, 140 784, 48 800 C 12 786, 36 650, 12 520 C -4 430, 38 300, 12 180 C 2 110, 16 34, 48 20 Z"
            pathLength="1000"
            stroke="#E4FCFF"
            stroke-width="1.6"
            stroke-dasharray="18 982"
          >
            <animate attributeName="stroke-dashoffset" from="1018" to="18" dur="10s" repeatCount="indefinite" />
          </path>
          <circle class="&__snake-head" r="3.4" fill="#FFFFFF" filter="url(#sidebar-vein-glow)">
            <animateMotion
              dur="10s"
              repeatCount="indefinite"
              path="M 48 20 C 140 6, 240 34, 332 20 C 374 44, 344 170, 368 290 C 384 370, 340 500, 368 620 C 380 710, 362 790, 332 800 C 240 816, 140 784, 48 800 C 12 786, 36 650, 12 520 C -4 430, 38 300, 12 180 C 2 110, 16 34, 48 20 Z"
            />
          </circle>

          <!-- Opposite phase twin snake -->
          <path
            d="M 48 20 C 140 6, 240 34, 332 20 C 374 44, 344 170, 368 290 C 384 370, 340 500, 368 620 C 380 710, 362 790, 332 800 C 240 816, 140 784, 48 800 C 12 786, 36 650, 12 520 C -4 430, 38 300, 12 180 C 2 110, 16 34, 48 20 Z"
            pathLength="1000"
            stroke="#38E4FF"
            stroke-width="2.2"
            stroke-opacity="0.88"
            stroke-dasharray="64 936"
            filter="url(#sidebar-vein-glow)"
          >
            <animate attributeName="stroke-dashoffset" from="1064" to="64" dur="10s" begin="-5s" repeatCount="indefinite" />
          </path>
          <circle class="&__snake-head" r="3" fill="#D8FBFF" filter="url(#sidebar-vein-glow)">
            <animateMotion
              dur="10s"
              begin="-5s"
              repeatCount="indefinite"
              path="M 48 20 C 140 6, 240 34, 332 20 C 374 44, 344 170, 368 290 C 384 370, 340 500, 368 620 C 380 710, 362 790, 332 800 C 240 816, 140 784, 48 800 C 12 786, 36 650, 12 520 C -4 430, 38 300, 12 180 C 2 110, 16 34, 48 20 Z"
            />
          </circle>
        </g>
      </svg>
    </div>

    <div class="&__navbar">
      <div class="&__navbar-top">
        <CsCyberpunkToggle />
        <CsNavbarButton
          class="&__history-btn"
          :title="$t('Transaction history')"
          :aria-label="$t('Transaction history')"
          @click="$router.push({ name: 'history' })"
        >
          <HistoryIcon />
        </CsNavbarButton>
      </div>
      <div
        dir="ltr"
        class="&__portfolio-amount"
        :class="`&__portfolio-amount--${portfolioBalanceSize}`"
        @click="$account.toggleHiddenBalance()"
      >
        {{ $isHiddenBalance ? '*****' : (isPortfolioSyncing ? '...' : $fiat(portfolioData.balance)) }}
      </div>
      <div class="&__portfolio-label">
        {{ $t('Portfolio value') }}
      </div>
      <div
        class="&__portfolio-change"
        :class="{
          '&__portfolio-change--positive': !$isHiddenBalance && !isPortfolioSyncing && portfolioData.changePercent[changePeriod] > 0,
          '&__portfolio-change--negative': !$isHiddenBalance && !isPortfolioSyncing && portfolioData.changePercent[changePeriod] < 0,
        }"
        @click="nextChangePeriod"
      >
        <template v-if="$isHiddenBalance">
          *****
        </template>
        <template v-else-if="isPortfolioSyncing">
          ...
        </template>
        <template v-else>
          {{ $n(portfolioData.changePercent[changePeriod], 'percent') }} ({{ changePeriodLabel }})
        </template>
      </div>
    </div>
    <div class="&__content">
      <CsCryptoList
        class="&__content-list"
        :header="$t('Wallet')"
        :items="$cryptos"
        :selected="$route.params.cryptoId"
        :changePeriod="changePeriod"
        @select="(id) => $router.push({ name: 'crypto', params: { cryptoId: id }})"
      />
      <div class="&__add-crypto">
        <CsButton
          type="primary-link"
          @click="$router.push({ name: 'crypto.add', force: true })"
        >
          <PlusIcon />
          {{ $t('Add crypto') }}
        </CsButton>
      </div>
    </div>

    <CsButtonGroup
      class="&__nav-actions"
      type="circle"
    >
      <CsButton
        class="&__nav-btn"
        :class="{ '&__nav-btn--active': $route.name === 'home' }"
        type="circle"
        title="Home"
        aria-label="Home"
        @click="$router.push({ name: 'home' })"
      >
        <template #circle>
          <HomeIcon />
        </template>
        Home
      </CsButton>
      <CsButton
        class="&__nav-btn"
        :class="{ '&__nav-btn--active': $route.name === 'browser' }"
        type="circle"
        title="Browser"
        aria-label="Browser"
        @click="$router.push({ name: 'browser' })"
      >
        <template #circle>
          <BrowserIcon />
        </template>
        Browser
      </CsButton>
      <CsButton
        class="&__nav-btn"
        :class="{ '&__nav-btn--active': $route.path.startsWith('/settings') }"
        type="circle"
        :title="$t('Settings')"
        :aria-label="$t('Settings')"
        @click="$router.push({ name: 'settings' })"
      >
        <template #circle>
          <SettingsIcon />
        </template>
        {{ $t('Settings') }}
      </CsButton>
    </CsButtonGroup>
  </div>
</template>

<style lang="scss">
  .#{ $filename } {
    position: relative;
    display: none;
    width: 100%;
    height: 100%;
    flex-direction: column;
    background-color: var(--color-background);
    overflow-y: auto;

    @include breakpoint(lg) {
      display: flex;
      width: 22.5rem;
      flex-shrink: 0;
      border-radius: 0.625rem;
    }

    &--active {
      display: flex;
    }

    &__cyber-anchor {
      position: sticky;
      top: 0;
      height: 0;
      width: 100%;
      overflow: visible;
      pointer-events: none;
      z-index: 0;
    }

    &__cyber-veins {
      display: block;
      width: 100%;
      height: 100vh;
      max-height: 100dvh;
      pointer-events: none;
    }

    &__navbar {
      position: relative;
      z-index: 1;
      padding:
        var(--spacing-sm)
        var(--spacing-xl)
        var(--spacing-xl)
        var(--spacing-xl);
    }

    &__navbar-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      margin-right: calc(-1 * var(--spacing-md));
      margin-bottom: var(--spacing-2xs);
    }

    &__history-btn {
      width: var(--spacing-5xl);
      height: var(--spacing-5xl);
    }

    &__nav-actions {
      display: flex;
      flex-direction: row;
      justify-content: space-around;
      align-items: center;
      padding: var(--spacing-sm) var(--spacing-md);
      background-color: var(--color-background);
      border-top: 1px solid var(--color-divider);
      position: sticky;
      bottom: 0;
      z-index: 10;
      margin-top: auto;
    }

    &__nav-btn {
      flex: 1;
      max-width: 5rem;

      &--active {
        color: var(--color-primary);

        .cs-button__circle {
          background-color: var(--color-primary-light);
        }

        svg [stroke] {
          stroke: var(--color-primary);
        }

        svg [fill] {
          fill: var(--color-primary);
        }
      }
    }

    &__portfolio-amount {
      @include ellipsis;
      margin-bottom: var(--spacing-2xs);
      cursor: pointer;
      text-align: center;
      &--large { @include text-lg; }
      &--normal { @include text-3xl; }
    }

    &__portfolio-label {
      @include text-sm;
      margin-bottom: var(--spacing-2xs);
      color: var(--color-secondary);
      text-align: center;
    }

    &__portfolio-change {
      @include text-sm;
      cursor: pointer;
      overflow-wrap: break-word;
      text-align: center;

      &--positive {
        color: var(--color-primary);
      }

      &--negative {
        color: var(--color-danger);
      }
    }

    &__content {
      position: relative;
      z-index: 1;
      display: flex;
      flex: 1 1 100%;
      flex-direction: column;
      padding:
        var(--spacing-xl)
        var(--spacing-xl)
        max(var(--spacing-3xl), env(safe-area-inset-bottom))
        var(--spacing-xl);
      gap: var(--spacing-2xs);
      @include breakpoint(lg) {
        overflow-y: auto;
        scrollbar-width: thin;
      }
    }

    &__content-list {
      flex-grow: 1;
    }

    &__add-crypto {
      display: flex;
      flex-direction: column;
      flex-grow: 1;
      justify-content: flex-end;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .cs-sidebar__snakes {
      display: none;
    }
  }
</style>

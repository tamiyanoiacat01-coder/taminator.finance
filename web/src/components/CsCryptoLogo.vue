<script>
import BlockchainIcon from '../assets/svg/blockchain.svg';
import TokenIcon from '../assets/svg/token.svg';

export default {
  components: {
    BlockchainIcon,
    TokenIcon,
  },
  props: {
    crypto: {
      type: Object,
      required: true,
    },
    platform: {
      type: Object,
      default: undefined,
    },
  },
  data() {
    return {
      baseUrl: this.$account.getBaseURL('price'),
      version: this.env.VITE_VERSION,
      cryptoLogoError: false,
      platformLogoError: false,
    };
  },
  computed: {
    cryptoLogoSrc() {
      const logo = this.crypto?.logo;
      if (!logo) return '';
      if (logo.startsWith('/') || /^https?:\/\//i.test(logo) || logo.startsWith('data:')) {
        return logo;
      }
      return `${this.baseUrl}logo${this.$resolvedTheme === 'dark' ? '-dark' : ''}/${logo}?ver=${this.version}`;
    },
  },
};
</script>

<template>
  <div class="&">
    <img
      v-if="cryptoLogoSrc && !cryptoLogoError"
      loading="lazy"
      class="&__crypto"
      :src="cryptoLogoSrc"
      :alt="crypto.name"
      @error="cryptoLogoError = true"
    >
    <BlockchainIcon
      v-else-if="crypto.type === 'custom'"
      class="&__crypto"
    />
    <TokenIcon
      v-else
      class="&__crypto"
    />
    <template v-if="crypto.type === 'token'">
      <img
        v-if="platform?.logo && !platformLogoError"
        loading="lazy"
        class="&__platform"
        :src="`${baseUrl}logo${$resolvedTheme === 'dark' ? '-dark' : ''}/${platform.logo}?ver=${version}`"
        :alt="platform.name"
        @error="platformLogoError = true"
      >
      <TokenIcon
        v-else
        class="&__platform"
      />
    </template>
  </div>
</template>

<style lang="scss">
  .#{ $filename } {
    position: relative;
    width: 100%;
    height: 100%;

    &__crypto {
      width: 100%;
      height: 100%;
      object-fit: contain;
      image-rendering: -webkit-optimize-contrast;
    }

    &__platform {
      position: absolute;
      right: -12.5%;
      bottom: -12.5%;
      width: 50%;
      height: 50%;
      border-radius: 50%;
      box-shadow: 0 0 0 1px var(--color-background);
      image-rendering: -webkit-optimize-contrast;
    }
  }
</style>

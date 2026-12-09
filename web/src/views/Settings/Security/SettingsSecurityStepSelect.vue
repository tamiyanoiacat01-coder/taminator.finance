<script>
import CsCryptoList from '../../../components/CsCryptoList.vue';
import CsStep from '../../../components/CsStep.vue';
import MainLayout from '../../../layouts/MainLayout.vue';

export default {
  components: {
    CsCryptoList,
    MainLayout,
  },
  extends: CsStep,
  computed: {
    title() {
      return this.storage.mode === 'export'
        ? this.$t('Export private keys')
        : this.$t('Transfer private key');
    },
    items() {
      return this.$cryptos.filter((item) => {
        const wallet = this.$account.wallet(item.crypto._id);
        if (!wallet) return false;
        return this.storage.mode === 'export'
          ? wallet.isExportSupported
          : wallet.isImportSupported;
      });
    },
  },
  methods: {
    select(cryptoId) {
      const wallet = this.$account.wallet(cryptoId);
      if (!wallet) return;
      this.updateStorage({ wallet });
      this.next(this.storage.mode === 'export' ? 'warning' : 'fee');
    },
  },
};
</script>

<template>
  <MainLayout :title="title">
    <CsCryptoList
      v-if="items.length"
      :header="$t('Select a crypto')"
      :items="items"
      @select="select"
    />
    <div
      v-else
      class="&__empty"
    >
      {{ $t('No coins or tokens found.') }}
    </div>
  </MainLayout>
</template>

<style lang="scss">
  .#{ $filename } {
    &__empty {
      @include text-md;
    }
  }
</style>

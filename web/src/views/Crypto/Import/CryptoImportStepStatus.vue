<script>
import CsStep from '../../../components/CsStep.vue';
import CsTransactionStatus from '../../../components/CsTransactionStatus.vue';

export default {
  components: {
    CsTransactionStatus,
  },
  extends: CsStep,
  methods: {
    done() {
      if (this.storage.status && this.storage.wallet) {
        this.$account.loadWallet(this.storage.wallet, { cleanup: true, silent: true }).catch(() => {});
      }
      if (this.storage.status) {
        this.$router.replace({ name: 'settings' });
      } else {
        this.back();
      }
    },
  },
};
</script>

<template>
  <CsTransactionStatus
    :transaction="storage"
    :status="storage.status"
    :onDone="storage.wallet ? done : undefined"
  />
</template>

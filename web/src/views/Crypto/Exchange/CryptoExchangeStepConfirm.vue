<script>
import { CsWallet } from '@coinspace/cs-common';

import CsStep from '../../../components/CsStep.vue';
import CsTransactionConfirm from '../../../components/CsTransactionConfirm.vue';
import MainLayout from '../../../layouts/MainLayout.vue';

import { walletSeed } from '../../../lib/mixins.js';
import BaseExchange, {
  InternalExchangeError,
} from '../../../lib/exchanges/BaseExchange.js';

export default {
  components: {
    MainLayout,
    CsTransactionConfirm,
  },
  extends: CsStep,
  mixins: [walletSeed],
  data() {
    return {
      isLoading: false,
    };
  },
  methods: {
    async waitForApprovalReceipt(txHash) {
      const deadline = Date.now() + 60_000;
      while (Date.now() < deadline) {
        try {
          const res = await this.$wallet.requestNode({
            url: 'api/v1/rpc',
            method: 'POST',
            data: {
              jsonrpc: '2.0',
              id: 1,
              method: 'eth_getTransactionReceipt',
              params: [txHash],
            },
          });
          if (res?.result) {
            if (res.result.status === '0x0') {
              throw new Error('Token approval failed on-chain');
            }
            return res.result;
          }
        } catch (err) {
          if (err.message === 'Token approval failed on-chain') throw err;
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
      throw new Error('Approval confirmation timed out. Please try again.');
    },
    async confirm() {
      this.isLoading = true;
      await this.walletSeed(async (walletSeed) => {
        try {
          const exchange = await this.$account.exchanges.createExchange({
            provider: this.storage.provider || 'direct',
            from: this.$wallet.crypto._id,
            to: this.storage.to.crypto._id,
            amount: this.storage.amount,
            address: this.storage.address === 'your wallet'
              ? (this.$account.wallet(this.storage.to.crypto._id)?.address || this.$wallet.address)
              : this.storage.address,
            extraId: (this.storage.address !== 'your wallet'
              && BaseExchange.EXTRA_ID.includes(this.storage.to.crypto._id))
              ? this.storage.extraId : undefined,
            refundAddress: this.$wallet.address,
            fromCrypto: this.$wallet.crypto,
            toCrypto: this.storage.to.crypto,
            estimation: this.storage.estimation,
          });

          let id;
          if (exchange.mode === 'dex' && exchange.tx) {
            if (exchange.approveTx) {
              const approveHash = await this.$wallet.eth_sendTransaction(exchange.approveTx, walletSeed);
              await this.waitForApprovalReceipt(approveHash);
            }
            id = await this.$wallet.eth_sendTransaction(exchange.tx, walletSeed);
            this.$account.emit('update');
            setTimeout(() => {
              this.$wallet.load().catch(() => {});
              this.$account.wallet(this.storage.to.crypto._id)?.load().catch(() => {});
            }, 3500);
          } else {
            let { depositAddress } = exchange;
            if (this.$wallet.isUnaliasSupported) {
              const data = await this.$wallet.unalias(depositAddress);
              if (data) depositAddress = data.address;
            }
            const options = {
              address: depositAddress,
              amount: this.storage.amount,
              price: this.storage.priceUSD,
            };
            if (this.$wallet.isFeeRatesSupported) {
              options.feeRate = CsWallet.FEE_RATE_DEFAULT;
            }
            if (this.$wallet.isGasLimitSupported) {
              options.gasLimit = this.$wallet.gasLimit;
            }
            if (this.$wallet.crypto._id === 'xrp@ripple') {
              options.meta = { destinationTag: exchange.extraId };
            }
            if (this.$wallet.crypto._id === 'stellar@stellar') {
              options.meta = { memo: exchange.extraId };
            }
            id = await this.$wallet.createTransaction(options, walletSeed);
            this.$account.emit('update');
          }

          this.updateStorage({ status: true });
          await this.$account.exchanges.saveExchange({
            provider: this.storage.provider || 'direct',
            from: this.$wallet.crypto._id,
            to: this.storage.to.crypto._id,
            transactionId: id,
            exchangeId: exchange.id,
            internal: this.storage.address === 'your wallet',
            mode: exchange.mode,
            amountExpectedFrom: exchange.amountExpectedFrom,
            amountExpectedTo: exchange.amountExpectedTo,
            trackUrl: exchange.trackUrl,
          });
        } catch (err) {
          if (err instanceof InternalExchangeError) {
            this.updateStorage({
              status: false,
              message: err.message || this.$t('Swap failed. Please try again later.'),
            });
            return;
          }
          this.updateStorage({
            status: false,
            message: err?.message,
          });
          console.error(err);
        } finally {
          this.next('status');
        }
      });
      this.isLoading = false;
    },
  },
};
</script>

<template>
  <MainLayout :title="$t('Confirm swap')">
    <CsTransactionConfirm
      :transaction="storage"
      :isLoading="isLoading"
      @confirm="confirm"
    />
  </MainLayout>
</template>

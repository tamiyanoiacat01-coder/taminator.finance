<script>
import CsPinStep from '../../../components/CsPinStep.vue';
import CsSteps from '../../../components/CsSteps.vue';

import CryptoImportStepConfirm from '../../Crypto/Import/CryptoImportStepConfirm.vue';
import CryptoImportStepMinerFee from '../../Crypto/Import/CryptoImportStepMinerFee.vue';
import CryptoImportStepPrivateKey from '../../Crypto/Import/CryptoImportStepPrivateKey.vue';
import CryptoImportStepQr from '../../Crypto/Import/CryptoImportStepQr.vue';
import CryptoImportStepStatus from '../../Crypto/Import/CryptoImportStepStatus.vue';
import SettingsSecurityStepSelect from './SettingsSecurityStepSelect.vue';

export default {
  components: {
    CsSteps,
  },
  steps: {
    index: SettingsSecurityStepSelect,
    fee: CryptoImportStepMinerFee,
    privateKey: CryptoImportStepPrivateKey,
    confirm: CryptoImportStepConfirm,
    status: CryptoImportStepStatus,
    qr: CryptoImportStepQr,
    pin: CsPinStep,
  },
};
</script>

<template>
  <CsSteps
    :steps="$options.steps"
    :initialStorage="{ mode: 'transfer' }"
  />
</template>

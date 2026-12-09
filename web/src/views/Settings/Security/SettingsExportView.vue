<script>
import CsPinStep from '../../../components/CsPinStep.vue';
import CsSteps from '../../../components/CsSteps.vue';

import CryptoExportStepIndex from '../../Crypto/Export/CryptoExportStepIndex.vue';
import CryptoExportStepShow from '../../Crypto/Export/CryptoExportStepShow.vue';
import SettingsSecurityStepSelect from './SettingsSecurityStepSelect.vue';

export default {
  components: {
    CsSteps,
  },
  steps: {
    index: SettingsSecurityStepSelect,
    warning: CryptoExportStepIndex,
    pin: CsPinStep,
    show: CryptoExportStepShow,
  },
};
</script>

<template>
  <CsSteps
    :steps="$options.steps"
    :initialStorage="{ mode: 'export' }"
  />
</template>

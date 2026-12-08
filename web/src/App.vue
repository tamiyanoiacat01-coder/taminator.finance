<script>
import CsCyberpunkBackdrop from './components/CsCyberpunkBackdrop.vue';
import CsErrorHardwareNotSupported from './components/CsErrorHardwareNotSupported.vue';
import CsModalUseHardwareKey from './components/CsModalUseHardwareKey.vue';
import CsUpdater from './components/CsUpdater.vue';
import { RouterView } from 'vue-router';

export default {
  components: {
    RouterView,
    CsCyberpunkBackdrop,
    CsErrorHardwareNotSupported,
    CsModalUseHardwareKey,
    CsUpdater,
  },
  mounted() {
    if (this.env.VITE_BUILD_TYPE === 'phonegap') {
      window.navigator.splashscreen.hide();
    }
  },
};
</script>

<template>
  <CsCyberpunkBackdrop />
  <div class="app-stage">
    <RouterView />
    <CsUpdater />
    <CsErrorHardwareNotSupported />
    <CsModalUseHardwareKey />
  </div>
</template>

<style lang="scss">
  #app {
    position: relative;
    width: 100%;
    height: 100%;
  }

  .app-stage {
    position: relative;
    z-index: 1;
    width: 100%;
    height: 100%;
  }
</style>

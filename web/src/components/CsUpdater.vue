<script>
import { NetworkError } from '@coinspace/cs-common/errors';
import CsButton from '../components/CsButton.vue';
import CsButtonGroup from '../components/CsButtonGroup.vue';
import CsModal from '../components/CsModal.vue';

const supportedDistribution = ['mac'];

export default {
  components: {
    CsButton,
    CsButtonGroup,
    CsModal,
  },
  data() {
    return {
      show: false,
      updateInfo: undefined,
    };
  },
  async mounted() {
    setTimeout(() => {
      this.checkUpdate();
    }, supportedDistribution.includes(this.env.VITE_DISTRIBUTION) ? 5 * 60 * 1000 : 1000);
    setInterval(() => {
      this.checkUpdate();
    }, 12 * 60 * 60 * 1000);
  },
  methods: {
    async checkUpdate() {
      const version = this.env?.VITE_VERSION || '6.33.0';
      if (!version || version === 'undefined') return;
      const distribution = this.env?.VITE_DISTRIBUTION || 'web';
      const arch = (supportedDistribution.includes(distribution) && window.electron?.arch) || 'any';
      try {
        this.updateInfo = await this.$account.request({
          url: `api/v4/update/${distribution}/${arch}/v${version}`,
          method: 'get',
          id: true,
        });
        if (!this.updateInfo) return;

        const isSkipped = this.updateInfo.version === this.$account.clientStorage.getUpdateShown();
        if (isSkipped) return;

        this.show = true;
        this.$account.clientStorage.setUpdateShown(this.updateInfo.version);
      } catch (err) {
        if (!(err instanceof NetworkError)) {
          console.error(err);
        }
      }
    },
    update() {
      if (!this.updateInfo) return;
      if (this.env.VITE_BUILD_TYPE === 'web') return location.reload();
      this.$safeOpen(this.updateInfo.url, '_blank');
    },
  },
};
</script>

<template>
  <CsModal
    :show="show"
    :title="$t('Update')"
    @close="show = false"
  >
    {{ $t('A new version of Taminator is available. Would you like to update it now?') }}
    <template #footer>
      <CsButtonGroup>
        <CsButton
          type="primary"
          @click="update"
        >
          {{ $t('Update') }}
        </CsButton>
        <CsButton
          type="primary-link"
          @click="show = false"
        >
          {{ $t('Skip') }}
        </CsButton>
      </CsButtonGroup>
    </template>
  </CsModal>
</template>

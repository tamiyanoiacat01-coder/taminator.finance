<script>
import CsButton from '../../../components/CsButton.vue';
import CsFormGroup from '../../../components/CsForm/CsFormGroup.vue';
import CsFormInput from '../../../components/CsForm/CsFormInput.vue';
import CsStep from '../../../components/CsStep.vue';
import MainLayout from '../../../layouts/MainLayout.vue';
import { isValidUsername } from '../../../lib/helpers.js';

import {
  NetworkError,
  NodeError,
  RequestError,
} from '@coinspace/cs-common/errors';

export default {
  components: {
    MainLayout,
    CsButton,
    CsFormGroup,
    CsFormInput,
  },
  extends: CsStep,
  data() {
    return {
      isLoading: false,
      username: this.$user.username || '',
      errors: {},
    };
  },
  methods: {
    async save() {
      const normalizedUsername = (this.username || '').trim().replace(/\s+/g, ' ');
      if (!isValidUsername(normalizedUsername)) {
        this.errors.username = this.$t('Invalid username');
        return;
      }
      this.username = normalizedUsername;
      this.isLoading = true;
      this.errors = {};
      try {
        const updated = await this.$account.updateUserInfo({
          username: this.username,
          email: this.$user.email || '',
        });
        this.username = updated.username;
        this.back();
      } catch (err) {
        const serverError = String(err?.response?.data?.error || err?.message || '');
        if (err instanceof RequestError && err.status === 400 && /taken/i.test(serverError)) {
          this.errors.username = this.$t('Username already taken');
          return;
        }
        if (err instanceof RequestError && err.status === 400) {
          this.errors.username = this.$t('Invalid username');
          return;
        }
        if (err instanceof NetworkError || err instanceof NodeError || err instanceof RequestError) {
          this.errors.username = this.$t('Connection failed. Please try again.');
          return;
        }
        this.errors.username = err?.message || this.$t('Connection failed. Please try again.');
      } finally {
        this.isLoading = false;
      }
    },
  },
};
</script>

<template>
  <MainLayout :title="$t('Account')">
    <div class="&__info">
      {{ $t('Before you start using Mecto, you need to enter a name that will help others identify you.') }}
    </div>
    <CsFormGroup class="&__container">
      <CsFormInput
        v-model="username"
        :label="$t('Your username')"
        :error="errors.username"
        :clear="true"
        @update:modelValue="errors.username = undefined"
      />
    </CsFormGroup>
    <CsButton
      type="primary"
      :isLoading="isLoading"
      @click="save"
    >
      {{ $t('Save') }}
    </CsButton>
  </MainLayout>
</template>

<style lang="scss">
  .#{ $filename } {
    $self: &;

    &__info {
      @include text-md;
    }

    &__container {
      flex-grow: 1;
    }
  }
</style>

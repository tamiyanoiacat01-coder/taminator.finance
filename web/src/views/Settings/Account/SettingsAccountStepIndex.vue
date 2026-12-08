<script>
import CsButton from '../../../components/CsButton.vue';
import CsButtonGroup from '../../../components/CsButtonGroup.vue';
import CsFormGroup from '../../../components/CsForm/CsFormGroup.vue';
import CsFormInput from '../../../components/CsForm/CsFormInput.vue';
import CsStep from '../../../components/CsStep.vue';
import MainLayout from '../../../layouts/MainLayout.vue';
import {
  isValidEmail,
  isValidUsername,
} from '../../../lib/helpers.js';

import {
  NetworkError,
  NodeError,
  RequestError,
} from '@coinspace/cs-common/errors';

export default {
  components: {
    MainLayout,
    CsButton,
    CsButtonGroup,
    CsFormGroup,
    CsFormInput,
  },
  extends: CsStep,
  data() {
    return {
      isLoading: false,
      username: this.$user.username || '',
      email: this.$user.email || '',
      errors: {},
    };
  },
  watch: {
    $user(user) {
      if (user && !this.isLoading) {
        if (!this.username && user.username) this.username = user.username;
        if (!this.email && user.email) this.email = user.email;
      }
    },
  },
  methods: {
    async save() {
      const normalizedUsername = (this.username || '').trim().replace(/\s+/g, ' ');
      if (!isValidUsername(normalizedUsername)) {
        this.errors.username = this.$t('Invalid username');
        return;
      }
      const normalizedEmail = (this.email || '').trim();
      if (normalizedEmail && !isValidEmail(normalizedEmail)) {
        this.errors.email = this.$t('Invalid email');
        return;
      }
      this.username = normalizedUsername;
      this.email = normalizedEmail;
      this.isLoading = true;
      this.errors = {};
      try {
        const updated = await this.$account.updateUserInfo({
          username: this.username,
          email: this.email,
        });
        this.username = updated.username;
        this.$router.up();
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
  <MainLayout
    :title="$t('Account')"
  >
    <CsFormGroup class="&__content">
      <CsFormInput
        v-model="username"
        :error="errors.username"
        :label="$t('Your username')"
        :clear="true"
        @update:modelValue="errors.username = undefined"
      />
      <CsFormInput
        v-model="email"
        :error="errors.email"
        :label="$t('Gravatar email')"
        :clear="true"
        @update:modelValue="errors.email = undefined"
      />
      <div class="&__note">
        <!-- eslint-disable-next-line max-len -->
        {{ $t('Gravatar (globally recognised avatar) is a service that lets you re-use the same avatar across websites and apps by specifying an email address.') }}
        <a @click="$safeOpen('https://gravatar.com/')">{{ $t('Create Gravatar.') }}</a>
      </div>
    </CsFormGroup>
    <CsButtonGroup>
      <CsButton
        type="primary"
        :isLoading="isLoading"
        @click="save"
      >
        {{ $t('Save') }}
      </CsButton>
      <CsButton
        type="danger-link"
        @click="next('remove')"
      >
        {{ $t('Remove account') }}
      </CsButton>
    </CsButtonGroup>
  </MainLayout>
</template>

<style lang="scss">
  .#{ $filename } {
    &__content {
      flex-grow: 1;
    }

    &__note {
      @include text-md;
    }
  }
</style>

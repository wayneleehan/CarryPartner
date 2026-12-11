<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import type { CommunityCreateIn, Visibility } from '@/api/types'
import { COMMUNITY_CATEGORY_LABELS } from '@/constants'
import ImageUploader from '@/components/domain/ImageUploader.vue'
import TagPicker from '@/components/domain/TagPicker.vue'
import ChipGroup from '@/components/ui/ChipGroup.vue'
import PillButton from '@/components/ui/PillButton.vue'
import SelectField from '@/components/ui/SelectField.vue'
import TextArea from '@/components/ui/TextArea.vue'
import TextField from '@/components/ui/TextField.vue'
import {
  COMMUNITY_DESCRIPTION_MAX,
  COMMUNITY_GOAL_MAX,
  COMMUNITY_MEMBERS_MAX,
  COMMUNITY_MEMBERS_MIN,
  COMMUNITY_NAME_MAX,
  COMMUNITY_TAGS_MAX,
  COMMUNITY_TAG_CATEGORIES,
  blankDraft,
  draftFrom,
  draftToPayload,
  validateDraft,
  type CommunityDraft,
  type CommunityDraftErrors,
} from './communityDraft'

const props = withDefaults(
  defineProps<{
    /** 編輯模式傳入社群目前的值；建立模式不傳。 */
    initial?: CommunityCreateIn | null
    submitLabel?: string
    loading?: boolean
    /** 後端回傳的欄位錯誤（例如 max_members），顯示在欄位下方。 */
    serverErrors?: CommunityDraftErrors
  }>(),
  { initial: null, submitLabel: '建立社群', loading: false, serverErrors: () => ({}) },
)

const emit = defineEmits<{
  submit: [payload: CommunityCreateIn]
  cancel: []
}>()

const draft = reactive<CommunityDraft>(props.initial ? draftFrom(props.initial) : blankDraft())
const clientErrors = ref<CommunityDraftErrors>({})
const errors = computed<CommunityDraftErrors>(() => ({ ...clientErrors.value, ...props.serverErrors }))

const categoryOptions = Object.entries(COMMUNITY_CATEGORY_LABELS).map(([value, label]) => ({
  value,
  label,
}))
const visibilityOptions: { value: Visibility; label: string }[] = [
  { value: 'public', label: '公開' },
  { value: 'private', label: '私密' },
]

function setCategory(value: string): void {
  draft.category = value as CommunityDraft['category']
}

function setVisibility(values: string[]): void {
  const next = values[values.length - 1]
  if (next === 'public' || next === 'private') draft.visibility = next
}

function onSubmit(): void {
  clientErrors.value = validateDraft(draft)
  if (Object.keys(clientErrors.value).length > 0) return
  emit('submit', draftToPayload(draft))
}
</script>

<template>
  <form class="community-form" novalidate @submit.prevent="onSubmit">
    <div class="community-form__field">
      <ImageUploader v-model="draft.avatar_url" shape="circle" label="社群頭像" />
    </div>

    <div class="community-form__field">
      <TextField
        v-model="draft.name"
        label="社群名稱"
        name="name"
        required
        :maxlength="COMMUNITY_NAME_MAX"
        placeholder="例如：Python 初學者交流"
        :error="errors.name"
      />
    </div>

    <div class="community-form__field">
      <SelectField
        :model-value="draft.category"
        label="社群分類"
        name="category"
        required
        placeholder="請選擇分類"
        :options="categoryOptions"
        :error="errors.category"
        @update:model-value="setCategory"
      />
    </div>

    <div class="community-form__field">
      <p class="community-form__label">關聯課程／技能／興趣</p>
      <TagPicker
        v-model="draft.tags"
        :allowed-categories="COMMUNITY_TAG_CATEGORIES"
        :max="COMMUNITY_TAGS_MAX"
      />
      <p class="community-form__hint">選填，最多 {{ COMMUNITY_TAGS_MAX }} 個，讓同學更容易找到這個社群。</p>
    </div>

    <div class="community-form__field">
      <TextArea
        v-model="draft.description"
        label="社群簡介"
        name="description"
        required
        :rows="5"
        :maxlength="COMMUNITY_DESCRIPTION_MAX"
        placeholder="介紹這個社群在做什麼、適合誰參加"
        :error="errors.description"
      />
    </div>

    <div class="community-form__field">
      <TextArea
        v-model="draft.goal_text"
        label="社群目標"
        name="goal_text"
        :rows="3"
        :maxlength="COMMUNITY_GOAL_MAX"
        hint="選填，描述成員想一起達成的目標"
        :error="errors.goal_text"
      />
    </div>

    <div class="community-form__field">
      <TextField
        v-model="draft.max_members"
        label="人數上限"
        name="max_members"
        type="number"
        required
        :hint="`${COMMUNITY_MEMBERS_MIN}–${COMMUNITY_MEMBERS_MAX} 人`"
        :error="errors.max_members"
      />
    </div>

    <div class="community-form__field">
      <p class="community-form__label">公開或私密</p>
      <ChipGroup
        :model-value="[draft.visibility]"
        :options="visibilityOptions"
        @update:model-value="setVisibility"
      />
      <p class="community-form__hint">
        公開：任何人可直接加入。私密：加入需管理員審核；持有邀請連結者可直接加入。
      </p>
    </div>

    <div class="community-form__actions">
      <PillButton type="submit" variant="solid" :loading="loading">{{ submitLabel }}</PillButton>
      <PillButton variant="ghost" :disabled="loading" @click="emit('cancel')">取消</PillButton>
    </div>
  </form>
</template>

<style scoped>
/* .card 規格：surface、r-lg、1px line、padding 16 */
.community-form {
  display: flex;
  flex-direction: column;
  gap: var(--sp-6);
  max-width: 720px;
  padding: var(--sp-4);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--surface);
}

.community-form__field {
  min-width: 0;
}

.community-form__label {
  margin: 0 0 var(--sp-3);
  font-size: var(--fs-small);
  font-weight: var(--fw-semibold);
  color: var(--ink);
}

.community-form__hint {
  margin: 10px 0 0;
  font-size: var(--fs-small);
  line-height: 1.5;
  color: var(--muted);
}

.community-form__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  padding-top: 8px;
}
</style>

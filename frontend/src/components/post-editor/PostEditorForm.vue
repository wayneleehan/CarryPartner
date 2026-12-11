<script setup lang="ts">
import { computed } from 'vue'
import { PhCheck } from '@phosphor-icons/vue'
import type { PostCategory, PostMode, RecruitStatus, TimeSlot } from '@/api/types'
import {
  NEED_PRESETS,
  POST_CATEGORY_LABELS,
  POST_MODE_LABELS,
  POST_SUBCATEGORIES,
  RECRUIT_STATUS_LABELS,
  TIME_SLOT_LABELS,
} from '@/constants'
import ChipGroup from '@/components/ui/ChipGroup.vue'
import Emoji from '@/components/ui/Emoji.vue'
import TextField from '@/components/ui/TextField.vue'
import TextArea from '@/components/ui/TextArea.vue'
import ImageUploader from '@/components/domain/ImageUploader.vue'
import { POST_CATEGORY_EMOJI } from '@/components/forum/categories'
import TagPicker from '@/components/domain/TagPicker.vue'
import {
  BODY_MAX,
  CONTENT_TAG_CATEGORIES,
  HEADCOUNT_MAX,
  HEADCOUNT_MIN,
  NEED_TYPE_MAX,
  OTHER_NEED,
  TAG_MAX,
  TITLE_MAX,
  type PostFormErrors,
  type PostFormState,
} from './formModel'

const props = defineProps<{
  modelValue: PostFormState
  errors: PostFormErrors
  isEdit: boolean
}>()

// 父層以 patch 合併最新狀態；不回傳整包 modelValue，避免同一 tick 內連續更新互相覆蓋
const emit = defineEmits<{
  patch: [value: Partial<PostFormState>]
  category: [value: PostCategory]
}>()

const CATEGORIES = Object.keys(POST_CATEGORY_LABELS) as PostCategory[]

function toOptions(labels: Record<string, string>): { value: string; label: string }[] {
  return Object.entries(labels).map(([value, label]) => ({ value, label }))
}

const modeOptions = toOptions(POST_MODE_LABELS)
const timeSlotOptions = toOptions(TIME_SLOT_LABELS)
const recruitStatusOptions = toOptions(RECRUIT_STATUS_LABELS)
const needOptions = [
  ...NEED_PRESETS.map((value) => ({ value, label: value })),
  { value: OTHER_NEED, label: '其他' },
]

const isRecruit = computed(() => props.modelValue.category === 'recruit')
const subcategoryOptions = computed(() =>
  props.modelValue.category
    ? POST_SUBCATEGORIES[props.modelValue.category].map((value) => ({ value, label: value }))
    : [],
)

function update(patch: Partial<PostFormState>): void {
  emit('patch', patch)
}

function pickCategory(next: PostCategory): void {
  if (props.modelValue.category !== next) emit('category', next)
}

// ChipGroup 單選：取消選取時的處理各自決定
const subcategoryValue = computed<string[]>({
  get: () => (props.modelValue.subcategory ? [props.modelValue.subcategory] : []),
  set: (next) => update({ subcategory: next[0] ?? '' }),
})
const needValue = computed<string[]>({
  get: () => (props.modelValue.needChoice ? [props.modelValue.needChoice] : []),
  set: (next) => update({ needChoice: next[0] ?? '' }),
})
// 線上／實體／皆可：必須保留一個選項
const modeValue = computed<string[]>({
  get: () => [props.modelValue.mode],
  set: (next) => update({ mode: (next[0] as PostMode | undefined) ?? props.modelValue.mode }),
})
const recruitStatusValue = computed<string[]>({
  get: () => [props.modelValue.recruitStatus],
  set: (next) =>
    update({ recruitStatus: (next[0] as RecruitStatus | undefined) ?? props.modelValue.recruitStatus }),
})
const timeSlotValue = computed<string[]>({
  get: () => props.modelValue.timeSlots,
  set: (next) => update({ timeSlots: next as TimeSlot[] }),
})
</script>

<template>
  <div class="pe-form">
    <fieldset class="pe-group" data-field="category">
      <legend class="pe-legend">分類</legend>
      <div class="pe-cats">
        <button
          v-for="cat in CATEGORIES"
          :key="cat"
          type="button"
          class="pe-cat"
          :class="{ 'is-on': modelValue.category === cat }"
          :aria-pressed="modelValue.category === cat ? 'true' : 'false'"
          @click="pickCategory(cat)"
        >
          <PhCheck v-if="modelValue.category === cat" :size="14" weight="bold" aria-hidden="true" />
          <Emoji v-else :name="POST_CATEGORY_EMOJI[cat]" :size="20" />
          {{ POST_CATEGORY_LABELS[cat] }}
        </button>
      </div>
      <p v-if="errors.category" class="pe-error" role="alert">{{ errors.category }}</p>
    </fieldset>

    <fieldset v-if="modelValue.category" class="pe-group" data-field="subcategory">
      <legend class="pe-legend">子分類</legend>
      <ChipGroup v-model="subcategoryValue" :options="subcategoryOptions" />
      <p v-if="errors.subcategory" class="pe-error" role="alert">{{ errors.subcategory }}</p>
    </fieldset>

    <div class="pe-group" data-field="title">
      <TextField
        :model-value="modelValue.title"
        label="標題"
        required
        :maxlength="TITLE_MAX"
        placeholder="用一句話說清楚你想找什麼"
        :error="errors.title"
        @update:model-value="update({ title: $event })"
      />
    </div>

    <div class="pe-group" data-field="body">
      <TextArea
        :model-value="modelValue.body"
        label="內容"
        required
        :rows="8"
        :maxlength="BODY_MAX"
        placeholder="說明你的需求、目前的進度、希望的合作方式……"
        :error="errors.body"
        @update:model-value="update({ body: $event })"
      />
    </div>

    <fieldset class="pe-group" data-field="need_type">
      <legend class="pe-legend">需求類型</legend>
      <ChipGroup v-model="needValue" :options="needOptions" />
      <TextField
        v-if="modelValue.needChoice === OTHER_NEED"
        :model-value="modelValue.needCustom"
        label="自訂需求類型"
        :maxlength="NEED_TYPE_MAX"
        placeholder="例如：會計師考試陪讀"
        :error="errors.need_type"
        @update:model-value="update({ needCustom: $event })"
      />
      <p v-else-if="errors.need_type" class="pe-error" role="alert">{{ errors.need_type }}</p>
    </fieldset>

    <fieldset class="pe-group" data-field="mode">
      <legend class="pe-legend">交流方式</legend>
      <ChipGroup v-model="modeValue" :options="modeOptions" />
      <p v-if="errors.mode" class="pe-error" role="alert">{{ errors.mode }}</p>
    </fieldset>

    <fieldset class="pe-group" data-field="time_slots">
      <legend class="pe-legend">可配合時段</legend>
      <ChipGroup v-model="timeSlotValue" :options="timeSlotOptions" multiple />
      <p v-if="errors.time_slots" class="pe-error" role="alert">{{ errors.time_slots }}</p>
    </fieldset>

    <div v-if="isRecruit" class="pe-group" data-field="headcount">
      <TextField
        :model-value="modelValue.headcount"
        label="需要人數（選填）"
        type="number"
        :hint="`${HEADCOUNT_MIN}–${HEADCOUNT_MAX} 人，留空表示不限人數`"
        :error="errors.headcount"
        @update:model-value="update({ headcount: $event })"
      />
    </div>

    <fieldset v-if="isRecruit && isEdit" class="pe-group" data-field="recruit_status">
      <legend class="pe-legend">招募狀態</legend>
      <ChipGroup v-model="recruitStatusValue" :options="recruitStatusOptions" />
      <p v-if="errors.recruit_status" class="pe-error" role="alert">{{ errors.recruit_status }}</p>
    </fieldset>

    <fieldset class="pe-group" data-field="tags">
      <legend class="pe-legend">課程、技能與興趣標籤（選填）</legend>
      <TagPicker
        :model-value="modelValue.tags"
        :allowed-categories="CONTENT_TAG_CATEGORIES"
        :max="TAG_MAX"
        @update:model-value="update({ tags: $event })"
      />
      <p v-if="errors.tags" class="pe-error" role="alert">{{ errors.tags }}</p>
    </fieldset>

    <div class="pe-group" data-field="image_url">
      <div class="pe-upload">
        <ImageUploader
          :model-value="modelValue.imageUrl"
          shape="square"
          label="封面圖片（選填）"
          @update:model-value="update({ imageUrl: $event })"
        />
      </div>
      <p v-if="errors.image_url" class="pe-error" role="alert">{{ errors.image_url }}</p>
    </div>
  </div>
</template>

<style scoped>
.pe-form {
  display: grid;
  gap: var(--sp-6);
  min-width: 0;
  color: var(--ink);
}

.pe-group {
  display: grid;
  gap: var(--sp-3);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.pe-legend {
  padding: 0;
  margin-bottom: var(--sp-1);
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  color: var(--muted);
}

.pe-cats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--sp-2);
}

.pe-cat {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 48px;
  padding: var(--sp-2) var(--sp-3);
  border: 1.5px solid transparent;
  border-radius: var(--r-md);
  background: var(--fill);
  color: var(--ink);
  font: inherit;
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  text-align: center;
  cursor: pointer;
  user-select: none;
  -webkit-touch-callout: none;
  touch-action: manipulation;
  transition:
    background var(--dur-fast) var(--ease-out),
    transform var(--dur-press) var(--ease-out);
}

.pe-cat.is-on {
  border-color: var(--ink);
  background: var(--mint-1);
  font-weight: var(--fw-semibold);
}

.pe-cat:active {
  transform: scale(0.97);
}

.pe-cat:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}

@media (hover: hover) and (pointer: fine) {
  .pe-cat:not(.is-on):hover {
    background: var(--fill-strong);
  }
}

@media (min-width: 640px) {
  .pe-cats {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

/* 封面圖片區上限 240px，不再是整欄方塊 */
.pe-upload {
  width: 100%;
  max-width: 240px;
}

.pe-error {
  margin: 0;
  font-size: var(--fs-small);
  color: var(--danger);
}
</style>

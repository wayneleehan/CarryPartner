<script setup lang="ts">
import { computed } from 'vue'
import type { Profile, TagCategory, TagKind, UserTag } from '@/api/types'
import {
  COLLAB_MODE_LABELS,
  TAG_CATEGORY_LABELS,
  TAG_CATEGORY_ORDER,
  TIME_SLOT_LABELS,
} from '@/constants'
import EmptyState from '@/components/ui/EmptyState.vue'
import TagChip from '@/components/ui/TagChip.vue'

const props = defineProps<{
  kind: TagKind
  profile: Profile
}>()

interface TagGroup {
  key: string
  label: string
  items: UserTag[]
}

// have：依 §5.2 類別順序分區（個人特質已在 Hero 顯示，這裡不重複）
// want：想學的 chips，另列需求標籤
const groups = computed<TagGroup[]>(() => {
  const tags = props.profile.tags
  if (props.kind === 'have') {
    return TAG_CATEGORY_ORDER.filter((category) => category !== 'trait')
      .map((category: TagCategory) => ({
        key: category,
        label: TAG_CATEGORY_LABELS[category],
        items: tags.filter((t) => t.kind === 'have' && t.tag.category === category),
      }))
      .filter((group) => group.items.length > 0)
  }
  return [
    {
      key: 'want',
      label: '想學／想交流',
      items: tags.filter((t) => t.kind === 'want' && t.tag.category !== 'need'),
    },
    {
      key: 'need',
      label: '需求標籤',
      items: tags.filter((t) => t.kind === 'want' && t.tag.category === 'need'),
    },
  ].filter((group) => group.items.length > 0)
})

const collabLabels = computed(() => props.profile.collab_modes.map((m) => COLLAB_MODE_LABELS[m]))
const timeLabels = computed(() => props.profile.time_slots.map((s) => TIME_SLOT_LABELS[s]))
const hasWantExtras = computed(() => collabLabels.value.length > 0 || timeLabels.value.length > 0)
const isEmpty = computed(() => groups.value.length === 0 && (props.kind === 'have' || !hasWantExtras.value))
// 只有個人特質時，會的分頁指向上方已顯示的特質
const emptyTitle = computed(() => {
  if (props.kind === 'want') return '還沒有填寫想學的內容'
  return props.profile.trait_tags.length > 0 ? '會的技能尚未填寫，個人特質已顯示在上方' : '還沒有填寫會的內容'
})
</script>

<template>
  <div class="profile-tag-panel" :class="{ card: !isEmpty }">
    <EmptyState
      v-if="isEmpty"
      emoji="no-results"
      :title="emptyTitle"
    />

    <template v-else>
      <section v-for="group in groups" :key="group.key" class="profile-tag-group">
        <h3 class="profile-tag-group__label">{{ group.label }}</h3>
        <ul class="profile-tag-group__list">
          <li v-for="item in group.items" :key="item.id" class="profile-tag-group__item">
            <TagChip :label="item.tag.name" :kind="kind" />
            <small v-if="item.note" class="profile-tag-group__note">{{ item.note }}</small>
          </li>
        </ul>
      </section>

      <section v-if="kind === 'want' && collabLabels.length" class="profile-tag-group">
        <h3 class="profile-tag-group__label">合作方式</h3>
        <p class="profile-tag-group__text">{{ collabLabels.join('・') }}</p>
      </section>

      <section v-if="kind === 'want' && timeLabels.length" class="profile-tag-group">
        <h3 class="profile-tag-group__label">可配合時段</h3>
        <p class="profile-tag-group__text">{{ timeLabels.join('・') }}</p>
      </section>
    </template>
  </div>
</template>

<style scoped>
/* 一張 .card，分區之間用細線分隔（卡片不再巢狀） */
.profile-tag-panel {
  display: flex;
  flex-direction: column;
  gap: var(--sp-5);
}

.profile-tag-group {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
}

.profile-tag-group + .profile-tag-group {
  padding-top: var(--sp-5);
  border-top: 1px solid var(--line);
}

.profile-tag-group__label {
  margin: 0;
  color: var(--muted);
  font-family: var(--font-sans);
  font-size: var(--fs-small);
  font-weight: var(--fw-semibold);
  letter-spacing: 0;
}

.profile-tag-group__list {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-3) var(--sp-2);
  list-style: none;
  margin: 0;
  padding: 0;
}

.profile-tag-group__item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-2);
  min-width: 0;
}

.profile-tag-group__note {
  color: var(--muted);
  font-size: var(--fs-small);
  overflow-wrap: anywhere;
}

.profile-tag-group__text {
  margin: 0;
  font-size: var(--fs-body);
}
</style>

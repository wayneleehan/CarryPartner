<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { PhCaretRight } from '@phosphor-icons/vue'
import AvatarStack from '@/components/ui/AvatarStack.vue'
import type { CommunitySummary } from '@/api/types'
import { COMMUNITY_CATEGORY_LABELS } from '@/constants'
import { assetUrl } from '@/utils/asset'

// §3.3 grouped list 的社群列：左 56px 圓角方頭像、中標題＋meta、右 AvatarStack＋chevron。
// 請放在 .list-group 之類的外層容器內（外層負責 surface、圓角與列間分隔線）。
const props = defineProps<{ community: CommunitySummary }>()

const image = computed(() => assetUrl(props.community.avatar_url))
const visibilityLabel = computed(() => (props.community.visibility === 'public' ? '公開' : '私密'))
const initial = computed(() => Array.from(props.community.name.trim())[0] ?? '?')
</script>

<template>
  <RouterLink :to="`/communities/${community.id}`" class="community-tile">
    <span class="ct-thumb">
      <img
        v-if="image"
        :src="image"
        alt=""
        width="56"
        height="56"
        loading="lazy"
        decoding="async"
        class="ct-img"
      />
      <span v-else class="ct-initial" aria-hidden="true">{{ initial }}</span>
    </span>

    <span class="ct-body">
      <span class="ct-name">{{ community.name }}</span>
      <span class="ct-meta">
        {{ COMMUNITY_CATEGORY_LABELS[community.category] }}・{{ community.member_count }} 位成員・{{ visibilityLabel }}
      </span>
    </span>

    <span class="ct-side">
      <AvatarStack
        class="ct-stack"
        :users="community.member_preview"
        :total="community.member_count"
        :max="3"
        :size="24"
      />
      <PhCaretRight :size="16" class="ct-chevron" aria-hidden="true" />
    </span>
  </RouterLink>
</template>

<style scoped>
.community-tile {
  display: grid;
  grid-template-columns: 56px minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--sp-4);
  min-height: 72px;
  padding: var(--sp-4);
  color: var(--ink);
  transition: background-color var(--dur-fast) var(--ease-out);
}

.community-tile:active {
  background: var(--fill);
}

.ct-thumb {
  display: block;
  width: 56px;
  height: 56px;
  overflow: hidden;
  border-radius: var(--r-md);
  background: var(--mint-1);
}

.ct-img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.ct-initial {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  font-family: var(--font-serif);
  font-size: var(--fs-h2);
  font-weight: var(--fw-medium);
  color: var(--ink);
}

.ct-body {
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
  min-width: 0;
}

.ct-name {
  overflow: hidden;
  font-size: var(--fs-card);
  font-weight: var(--fw-medium);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.ct-meta {
  overflow: hidden;
  font-size: var(--fs-small);
  color: var(--muted);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.ct-side {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  color: var(--muted);
}

@media (max-width: 479px) {
  .ct-stack {
    display: none;
  }
}

@media (hover: hover) and (pointer: fine) {
  .community-tile:hover {
    background: var(--fill);
  }
}
</style>

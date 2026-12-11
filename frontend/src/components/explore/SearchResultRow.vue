<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import { PhCaretRight } from '@phosphor-icons/vue'
import Avatar from '@/components/ui/Avatar.vue'
import CoverPlaceholder from '@/components/ui/CoverPlaceholder.vue'
import { assetUrl } from '@/utils/asset'

// 搜尋結果的一列（§4：三組結果皆為列式）。放在 SearchResultSection 的 .search-list 內，
// 外層負責 surface、圓角與列間分隔線。
const props = withDefaults(
  defineProps<{
    to: RouteLocationRaw
    title: string
    /** 第二行（學校・科系、分類・成員數…）；單行省略 */
    meta?: string
    /** 第三行（推薦原因、摘要）；最多 2 行 */
    detail?: string
    image?: string | null
    /** circle＝人物頭像、square＝貼文縮圖／社群頭像（--r-md 圓角方） */
    shape?: 'circle' | 'square'
  }>(),
  { meta: '', detail: '', image: null, shape: 'square' },
)

const src = computed(() => assetUrl(props.image))
</script>

<template>
  <RouterLink :to="to" class="search-row">
    <Avatar v-if="shape === 'circle'" :src="image" :name="title" :size="56" />
    <span v-else class="search-row__thumb">
      <img
        v-if="src"
        :src="src"
        alt=""
        width="56"
        height="56"
        loading="lazy"
        decoding="async"
      />
      <CoverPlaceholder v-else :text="title" :seed="title" />
    </span>
    <span class="search-row__body">
      <span class="search-row__title">{{ title }}</span>
      <span v-if="meta" class="search-row__meta">{{ meta }}</span>
      <span v-if="detail" class="search-row__detail">{{ detail }}</span>
    </span>
    <PhCaretRight :size="16" class="search-row__chev" aria-hidden="true" />
  </RouterLink>
</template>

<style scoped>
.search-row {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  min-height: 72px;
  padding: var(--sp-3) var(--sp-4);
  color: var(--ink);
  text-decoration: none;
}

@media (hover: hover) and (pointer: fine) {
  .search-row:hover {
    background: var(--fill);
  }
}

.search-row:active {
  background: var(--fill);
}

.search-row__thumb {
  display: block;
  flex: none;
  width: 56px;
  height: 56px;
  overflow: hidden;
  border-radius: var(--r-md);
  background: var(--fill);
}

.search-row__thumb img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.search-row__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.search-row__title {
  overflow: hidden;
  font-size: var(--fs-card);
  font-weight: var(--fw-medium);
  line-height: var(--lh-tight);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.search-row__meta {
  overflow: hidden;
  color: var(--muted);
  font-size: var(--fs-small);
  line-height: var(--lh-tight);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.search-row__detail {
  display: -webkit-box;
  overflow: hidden;
  color: var(--ink-2);
  font-size: var(--fs-small);
  line-height: var(--lh-tight);
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.search-row__chev {
  flex: none;
  color: var(--muted);
}
</style>

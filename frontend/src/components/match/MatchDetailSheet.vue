<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import type { UserCard } from '@/api/types'
import { COLLAB_MODE_LABELS, TIME_SLOT_LABELS } from '@/constants'
import Avatar from '@/components/ui/Avatar.vue'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import PillButton from '@/components/ui/PillButton.vue'
import TagChip from '@/components/ui/TagChip.vue'

const props = defineProps<{
  open: boolean
  card: UserCard | null
}>()
const emit = defineEmits<{ close: []; skip: []; invite: [] }>()

const meta = computed(() =>
  props.card ? [props.card.school, props.card.department, props.card.grade].filter(Boolean).join('・') : '',
)
const reasons = computed(() => props.card?.match?.reasons ?? [])
const collab = computed(() => (props.card?.collab_modes ?? []).map((m) => COLLAB_MODE_LABELS[m]))
const slots = computed(() => (props.card?.time_slots ?? []).map((s) => TIME_SLOT_LABELS[s]))
</script>

<template>
  <BottomSheet :open="open && card !== null" :label="card ? `${card.nickname} 的詳細資料` : '詳細資料'" @close="emit('close')">
    <div v-if="card" class="detail">
      <header class="detail__head">
        <Avatar :src="card.avatar_url" :name="card.nickname" :size="72" />
        <div class="detail__who">
          <h2 class="detail__name">{{ card.nickname }}</h2>
          <p v-if="meta" class="detail__meta">{{ meta }}</p>
        </div>
      </header>

      <section v-if="reasons.length" class="detail__group">
        <h3 class="detail__title">為什麼推薦</h3>
        <ul class="detail__reasons">
          <li v-for="(r, i) in reasons" :key="i">{{ r }}</li>
        </ul>
      </section>

      <section v-if="card.have_tags.length" class="detail__group">
        <h3 class="detail__title">會的</h3>
        <div class="detail__chips">
          <TagChip v-for="t in card.have_tags" :key="t.id" :label="t.name" kind="have" size="sm" />
        </div>
      </section>
      <section v-if="card.want_tags.length" class="detail__group">
        <h3 class="detail__title">想學的</h3>
        <div class="detail__chips">
          <TagChip v-for="t in card.want_tags" :key="t.id" :label="t.name" kind="want" size="sm" />
        </div>
      </section>
      <section v-if="card.trait_tags.length" class="detail__group">
        <h3 class="detail__title">個人特質</h3>
        <div class="detail__chips">
          <TagChip v-for="t in card.trait_tags" :key="t.id" :label="t.name" kind="trait" size="sm" />
        </div>
      </section>

      <section v-if="collab.length || slots.length" class="detail__group">
        <h3 class="detail__title">合作方式與時段</h3>
        <p v-if="collab.length" class="detail__line">{{ collab.join('、') }}</p>
        <p v-if="slots.length" class="detail__line">{{ slots.join('、') }}</p>
      </section>

      <RouterLink :to="`/users/${card.id}`" class="detail__link">查看完整檔案</RouterLink>

      <footer class="detail__foot">
        <PillButton variant="outline" @click="emit('skip')">略過</PillButton>
        <PillButton variant="solid" @click="emit('invite')">送出交流邀請</PillButton>
      </footer>
    </div>
  </BottomSheet>
</template>

<style scoped>
.detail {
  display: flex;
  flex-direction: column;
  gap: var(--sp-5);
}
.detail__head {
  display: flex;
  align-items: center;
  gap: var(--sp-4);
}
.detail__who {
  min-width: 0;
}
.detail__name {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 24px;
  font-weight: var(--fw-medium);
  line-height: var(--lh-heading);
  letter-spacing: var(--ls-heading);
  color: var(--ink);
}
.detail__meta {
  margin: var(--sp-1) 0 0;
  font-size: var(--fs-small);
  color: var(--muted);
}
.detail__group {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
}
.detail__title {
  margin: 0;
  font-size: var(--fs-small);
  font-weight: var(--fw-semibold);
  color: var(--muted);
}
.detail__reasons {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.detail__reasons li {
  position: relative;
  padding-left: var(--sp-4);
  font-size: var(--fs-body);
  line-height: var(--lh-tight);
}
.detail__reasons li::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0.55em;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent-ink);
}
.detail__chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2);
}
.detail__line {
  margin: 0;
  font-size: var(--fs-body);
  line-height: var(--lh-tight);
}
.detail__link {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: var(--accent-ink);
  font-size: var(--fs-btn);
  font-weight: var(--fw-medium);
  text-decoration: underline;
  text-underline-offset: 4px;
}
.detail__foot {
  position: sticky;
  bottom: 0;
  display: flex;
  gap: var(--sp-3);
  padding: var(--sp-3) 0;
  background: var(--surface);
}
.detail__foot > * {
  flex: 1 1 0;
}
</style>

<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import type { Profile } from '@/api/types'
import Avatar from '@/components/ui/Avatar.vue'
import PillButton from '@/components/ui/PillButton.vue'

const props = defineProps<{ profile: Profile }>()

const meta = computed(() =>
  [props.profile.school, props.profile.department, props.profile.grade]
    .filter(Boolean)
    .join('・'),
)

interface StatItem {
  key: string
  value: number
  label: string
  to: string
}

const stats = computed<StatItem[]>(() => [
  { key: 'connections', value: props.profile.stats.connection_count, label: '我的連結', to: '/connections' },
  { key: 'exchanges', value: props.profile.stats.exchange_count, label: '完成交流', to: '/me?tab=exchanges' },
  { key: 'badges', value: props.profile.stats.badge_count, label: '收到 Badge', to: '/me?tab=badges' },
])
</script>

<template>
  <header class="me-header">
    <div class="me-id">
      <Avatar :src="profile.avatar_url" :name="profile.nickname" :size="72" />
      <div class="me-id-text">
        <h1 class="h1 me-name">{{ profile.nickname }}</h1>
        <p class="me-meta">{{ meta || '尚未填寫學校與科系' }}</p>
      </div>
      <PillButton to="/me/profile/edit" size="sm" variant="outline" class="me-edit">編輯</PillButton>
    </div>

    <p v-if="profile.bio" class="me-bio">{{ profile.bio }}</p>

    <ul class="me-stats" aria-label="個人統計">
      <li v-for="stat in stats" :key="stat.key">
        <RouterLink :to="stat.to" class="me-stat">
          <span class="me-stat-value">{{ stat.value }}</span>
          <span class="me-stat-label">{{ stat.label }}</span>
        </RouterLink>
      </li>
    </ul>
  </header>
</template>

<style scoped>
.me-header {
  display: grid;
  gap: var(--sp-4);
}

.me-id {
  display: flex;
  align-items: center;
  gap: var(--sp-4);
  min-width: 0;
}

.me-id-text {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: var(--sp-1);
}

.me-name {
  margin: 0;
  font-size: var(--fs-h1);
  overflow-wrap: anywhere;
}

.me-meta {
  margin: 0;
  color: var(--muted);
  font-size: var(--fs-small);
  overflow-wrap: anywhere;
}

.me-edit {
  flex: none;
}

.me-bio {
  margin: 0;
  color: var(--ink-2);
  font-size: var(--fs-small);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.me-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin: 0;
  padding: 0;
  list-style: none;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
}

.me-stat {
  display: grid;
  justify-items: center;
  gap: var(--sp-1);
  min-height: 72px;
  padding: var(--sp-3) var(--sp-2);
  color: var(--ink);
  text-decoration: none;
  border-radius: inherit;
  transition: background-color var(--dur-press) var(--ease-out);
}

.me-stats li + li {
  border-left: 1px solid var(--line);
}

/* 單一圓角卡片：只有最外側兩端帶圓角，內部以 1px 分隔線區隔，不重疊 */
.me-stats li:first-child .me-stat {
  border-radius: calc(var(--r-lg) - 1px) 0 0 calc(var(--r-lg) - 1px);
}

.me-stats li:last-child .me-stat {
  border-radius: 0 calc(var(--r-lg) - 1px) calc(var(--r-lg) - 1px) 0;
}

.me-stats li:not(:first-child):not(:last-child) .me-stat {
  border-radius: 0;
}

.me-stat:active {
  background: var(--fill);
}

.me-stat-value {
  font-family: var(--font-serif);
  font-size: var(--fs-h2);
  font-weight: var(--fw-medium);
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.me-stat-label {
  color: var(--muted);
  font-size: var(--fs-xs);
}
</style>

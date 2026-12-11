<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Profile } from '@/api/types'
import Avatar from '@/components/ui/Avatar.vue'
import TagChip from '@/components/ui/TagChip.vue'

const props = defineProps<{ profile: Profile }>()

const meta = computed(() =>
  [props.profile.school, props.profile.department, props.profile.grade].filter(Boolean).join('・'),
)

const stats = computed(() => [
  { key: 'connections', label: '連結數', value: props.profile.stats.connection_count },
  { key: 'exchanges', label: '完成交流', value: props.profile.stats.exchange_count },
  { key: 'badges', label: 'Badge', value: props.profile.stats.badge_count },
])

// 頭像：手機 96、桌機 112（§3.4）；jsdom 沒有 matchMedia 時用桌機尺寸
const AVATAR_MOBILE = 96
const AVATAR_DESKTOP = 112
const avatarSize = ref(AVATAR_DESKTOP)
let media: MediaQueryList | null = null

function syncSize(): void {
  avatarSize.value = media?.matches === false ? AVATAR_MOBILE : AVATAR_DESKTOP
}

onMounted(() => {
  if (typeof window.matchMedia !== 'function') return
  media = window.matchMedia('(min-width: 768px)')
  syncSize()
  media.addEventListener?.('change', syncSize)
})

onBeforeUnmount(() => {
  media?.removeEventListener?.('change', syncSize)
})
</script>

<template>
  <div class="profile-hero">
    <Avatar :src="profile.avatar_url" :name="profile.nickname" :size="avatarSize" class="profile-hero__avatar" />

    <div class="profile-hero__body">
      <h1 class="h1 profile-hero__name">{{ profile.nickname }}</h1>
      <p v-if="meta" class="profile-hero__meta">{{ meta }}</p>
      <p v-if="profile.bio" class="profile-hero__bio">{{ profile.bio }}</p>

      <ul v-if="profile.trait_tags.length" class="profile-hero__traits" aria-label="個人特質">
        <li v-for="tag in profile.trait_tags" :key="tag.id">
          <TagChip :label="tag.name" kind="trait" />
        </li>
      </ul>

      <dl class="profile-hero__stats">
        <div v-for="stat in stats" :key="stat.key" class="profile-hero__stat">
          <dt>{{ stat.label }}</dt>
          <dd>{{ stat.value }}</dd>
        </div>
      </dl>
    </div>
  </div>
</template>

<style scoped>
.profile-hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--sp-4);
  text-align: center;
}

/* 頭像柔環（§3.4） */
.profile-hero__avatar {
  flex: none;
  box-shadow:
    0 0 0 4px var(--bg),
    0 0 0 5px var(--line);
}

.profile-hero__body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--sp-3);
  min-width: 0;
  max-width: 100%;
}

.profile-hero__name {
  margin: 0;
  overflow-wrap: anywhere;
}

.profile-hero__meta {
  margin: 0;
  color: var(--muted);
  font-size: var(--fs-small);
}

.profile-hero__bio {
  max-width: 60ch;
  margin: 0;
  color: var(--ink-2);
  font-size: var(--fs-body);
  line-height: var(--lh-body);
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.profile-hero__traits {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--sp-2);
  list-style: none;
  margin: 0;
  padding: 0;
}

/* 統計三格：一條 pill，格間以細線分隔 */
.profile-hero__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-self: stretch;
  margin: var(--sp-1) 0 0;
  padding: var(--sp-2) 0;
  border: 1px solid var(--line);
  border-radius: var(--r-pill);
  background: var(--surface);
}

.profile-hero__stat {
  display: flex;
  flex-direction: column-reverse;
  align-items: center;
  gap: 2px;
  min-width: 0;
  padding-inline: var(--sp-2);
}

.profile-hero__stat + .profile-hero__stat {
  border-left: 1px solid var(--line);
}

.profile-hero__stat dd {
  margin: 0;
  font-family: var(--font-serif);
  font-size: var(--fs-h2);
  font-weight: var(--fw-medium);
  line-height: 1.1;
}

.profile-hero__stat dt {
  color: var(--muted);
  font-size: var(--fs-xs);
}

@media (min-width: 768px) {
  .profile-hero {
    flex-direction: row;
    align-items: flex-start;
    gap: var(--sp-7);
    text-align: left;
  }

  .profile-hero__body {
    align-items: flex-start;
    flex: 1 1 auto;
  }

  .profile-hero__traits {
    justify-content: flex-start;
  }

  .profile-hero__stats {
    align-self: flex-start;
    width: min(100%, 420px);
  }
}
</style>

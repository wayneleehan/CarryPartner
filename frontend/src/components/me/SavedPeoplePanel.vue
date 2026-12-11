<script setup lang="ts">
import { listSavedUsers } from '@/api/users'
import type { UserCard } from '@/api/types'
import PersonCard from '@/components/domain/PersonCard.vue'
import TileGrid from '@/components/ui/TileGrid.vue'
import PanelStatus from './PanelStatus.vue'
import { useLoader } from './useLoader'

const { data, loading, error, load } = useLoader<UserCard[]>(() => listSavedUsers(), [])

// 取消收藏後立即從列表移除
function onChanged(user: UserCard): void {
  if (!user.is_saved) data.value = data.value.filter((u) => u.id !== user.id)
}
</script>

<template>
  <PanelStatus
    :loading="loading"
    :error="error"
    :empty="data.length === 0"
    empty-title="還沒有收藏的人物"
    empty-text="在探索頁看到想認識的人，按下收藏就會出現在這裡。"
    skeleton="tile"
    @retry="load"
  >
    <TileGrid>
      <div v-for="user in data" :key="user.id">
        <PersonCard :user="user" @changed="onChanged" />
      </div>
    </TileGrid>
  </PanelStatus>
</template>

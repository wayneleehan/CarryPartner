<script setup lang="ts">
import { listSavedPosts } from '@/api/posts'
import type { PostSummary } from '@/api/types'
import PostTile from '@/components/domain/PostTile.vue'
import TileGrid from '@/components/ui/TileGrid.vue'
import PanelStatus from './PanelStatus.vue'
import { useLoader } from './useLoader'

const { data, loading, error, load } = useLoader<PostSummary[]>(() => listSavedPosts(), [])
</script>

<template>
  <PanelStatus
    :loading="loading"
    :error="error"
    :empty="data.length === 0"
    empty-title="還沒有收藏的貼文"
    empty-text="在論壇看到有興趣的貼文，按下收藏就會收進這裡。"
    skeleton="tile"
    @retry="load"
  >
    <TileGrid>
      <div v-for="post in data" :key="post.id">
        <PostTile :post="post" />
      </div>
    </TileGrid>
  </PanelStatus>
</template>

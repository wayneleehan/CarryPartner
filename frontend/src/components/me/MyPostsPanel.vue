<script setup lang="ts">
import { computed } from 'vue'
import { listPosts } from '@/api/posts'
import type { PostSummary } from '@/api/types'
import PostTile from '@/components/domain/PostTile.vue'
import PillButton from '@/components/ui/PillButton.vue'
import TileGrid from '@/components/ui/TileGrid.vue'
import PanelStatus from './PanelStatus.vue'
import { useLoader } from './useLoader'

const props = defineProps<{ userId: number }>()

const { data, loading, error, load } = useLoader<PostSummary[]>(
  () => listPosts({ author_id: props.userId, page_size: 50 }).then((page) => page.items),
  [],
)

const countLabel = computed(() => (loading.value ? '' : `共 ${data.value.length} 篇`))
</script>

<template>
  <div class="my-posts">
    <div class="panel-head">
      <p class="panel-count">{{ countLabel }}</p>
      <PillButton to="/forum/new" size="sm" variant="outline">發布貼文</PillButton>
    </div>
    <PanelStatus
      :loading="loading"
      :error="error"
      :empty="data.length === 0"
      empty-title="還沒有發布過貼文"
      empty-text="想找學伴或發起交流嗎？到論壇發布一篇貼文吧。"
      skeleton="tile"
      @retry="load"
    >
      <TileGrid>
        <div v-for="post in data" :key="post.id">
          <PostTile :post="post" />
        </div>
      </TileGrid>
    </PanelStatus>
  </div>
</template>

<style scoped>
.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 24px;
}

.panel-count {
  color: var(--muted);
  font-size: var(--fs-small);
}
</style>

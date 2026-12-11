<script setup lang="ts">
import { listCommunities } from '@/api/communities'
import type { CommunitySummary } from '@/api/types'
import CommunityTile from '@/components/domain/CommunityTile.vue'
import PillButton from '@/components/ui/PillButton.vue'
import TileGrid from '@/components/ui/TileGrid.vue'
import PanelStatus from './PanelStatus.vue'
import { useLoader } from './useLoader'

const { data, loading, error, load } = useLoader<CommunitySummary[]>(
  () => listCommunities({ mine: true, page_size: 50 }).then((page) => page.items),
  [],
)
</script>

<template>
  <div class="my-communities">
    <div class="panel-head">
      <PillButton to="/communities" size="sm" variant="outline">探索社群</PillButton>
    </div>
    <PanelStatus
      :loading="loading"
      :error="error"
      :empty="data.length === 0"
      empty-title="還沒有加入任何社群"
      empty-text="到社群頁找一個感興趣的團體，或自己建立一個。"
      skeleton="tile"
      @retry="load"
    >
      <TileGrid>
        <div v-for="community in data" :key="community.id">
          <CommunityTile :community="community" />
        </div>
      </TileGrid>
    </PanelStatus>
  </div>
</template>

<style scoped>
.panel-head {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 24px;
}
</style>

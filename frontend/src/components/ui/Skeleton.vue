<script setup lang="ts">
defineProps<{
  shape: 'tile' | 'line' | 'avatar'
}>()
</script>

<template>
  <span class="skeleton" :class="`skeleton--${shape}`" aria-hidden="true" />
</template>

<style scoped>
.skeleton {
  display: block;
  background: var(--fill);
  animation: skeleton-pulse 900ms ease-in-out infinite alternate;
}

.skeleton--tile {
  width: 100%;
  aspect-ratio: 4 / 5;
  max-width: 240px;
  border-radius: var(--r-lg);
}

.skeleton--line {
  width: 100%;
  height: 1em;
  border-radius: var(--r-xs);
}

.skeleton--avatar {
  width: 48px;
  height: 48px;
  border-radius: 50%;
}

@keyframes skeleton-pulse {
  from {
    opacity: 0.5;
  }
  to {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .skeleton {
    animation: none;
  }
}
</style>

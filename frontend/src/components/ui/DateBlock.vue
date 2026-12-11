<script setup lang="ts">
import { computed } from 'vue'

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

const props = withDefaults(
  defineProps<{
    // DateTimeStr：'YYYY-MM-DDTHH:mm:ss'（台北時間、無時區）
    date: string
    size?: 'sm' | 'md'
  }>(),
  { size: 'md' },
)

// 直接解析字串中的年月日，不經過 Date（避免時區位移）
const parts = computed(() => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(props.date)
  if (m) {
    return { month: MONTHS[Number(m[2]) - 1] ?? '', day: String(Number(m[3])) }
  }
  const d = new Date(props.date)
  if (Number.isNaN(d.getTime())) return { month: '', day: '' }
  return { month: MONTHS[d.getMonth()] ?? '', day: String(d.getDate()) }
})
</script>

<template>
  <time class="date-block" :class="`size-${size}`" :datetime="date">
    <span class="db-month">{{ parts.month }}</span>
    <span class="db-day">{{ parts.day }}</span>
  </time>
</template>

<style scoped>
/* 日期方塊：--fill 底、--r-md；sm 48／md 56 */
.date-block {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border-radius: var(--r-md);
  background: var(--fill);
  color: var(--ink);
  text-align: center;
}

.size-sm {
  width: 48px;
  height: 48px;
}

.size-md {
  width: 56px;
  height: 56px;
}

.db-month {
  color: var(--muted);
  font-size: var(--fs-xs);
  font-weight: var(--fw-medium);
  letter-spacing: 0.04em;
  line-height: 1.2;
}

.db-day {
  font-weight: var(--fw-medium);
  line-height: 1.1;
}

.size-sm .db-day {
  font-size: 18px;
}

.size-md .db-day {
  font-size: 20px;
}
</style>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { PhCheck } from '@phosphor-icons/vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { updateProfile } from '@/api/profile'
import { ApiError } from '@/api/errors'
import type { Me, ProfileUpdateIn, UserTag } from '@/api/types'
import {
  emptyProfileForm,
  profileFormFromMe,
  type ProfileFormErrors,
  type ProfileFormValue,
  BIO_MAX,
  NICKNAME_MAX,
} from '@/components/profile-edit/profileForm'
import BasicInfoForm from '@/components/profile-edit/BasicInfoForm.vue'
import PreferencesForm from '@/components/profile-edit/PreferencesForm.vue'
import TagManager from '@/components/profile-edit/TagManager.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import SectionHeading from '@/components/ui/SectionHeading.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'

type Step = 1 | 2 | 3 | 4
type TagGroup = 'have' | 'want' | 'need'

// 流程一 onboarding 的四個步驟（spec §12.2、plan F22）
const STEPS: { n: Step; label: string }[] = [
  { n: 1, label: '基本資料' },
  { n: 2, label: '我會的' },
  { n: 3, label: '我想學' },
  { n: 4, label: '偏好' },
]

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToastStore()

function readOnboarding(): boolean {
  return route.name === 'profile-edit' && route.query.onboarding === '1'
}

// App.vue 的 out-in 轉場期間 route 可能已指向別頁，所以只有本頁路由才同步模式
const isOnboarding = ref(readOnboarding())
watch(
  () => route.query.onboarding,
  () => {
    if (route.name === 'profile-edit') isOnboarding.value = readOnboarding()
  },
)

const loading = ref(true)
const loadError = ref('')
const saving = ref(false)
const step = ref<Step>(1)
const form = ref<ProfileFormValue>(emptyProfileForm())
const errors = ref<ProfileFormErrors>({})
const notice = ref('')
// 標籤是即時寫入，這裡只用來判斷 onboarding 每一步的完成條件
const tags = ref<UserTag[]>([])

// onboarding 時每一步只顯示該步內容；一般編輯模式全部顯示
const showBasic = computed(() => !isOnboarding.value || step.value === 1)
const showTags = computed(() => !isOnboarding.value || step.value === 2 || step.value === 3)
const tagGroups = computed<TagGroup[]>(() => {
  if (!isOnboarding.value) return ['have', 'want', 'need']
  return step.value === 2 ? ['have'] : ['want', 'need']
})
const showPrefs = computed(() => !isOnboarding.value || step.value === 4)

// ----- 未儲存變更（基本資料與偏好；標籤不計入） -----
const savedSnapshot = ref('')
const isDirty = computed(
  () => !loading.value && JSON.stringify(form.value) !== savedSnapshot.value,
)

async function init(): Promise<void> {
  loading.value = true
  loadError.value = ''
  try {
    if (!auth.me) await auth.loadMe()
    if (!auth.me) {
      loadError.value = '無法載入個人資料'
      return
    }
    form.value = profileFormFromMe(auth.me)
    savedSnapshot.value = JSON.stringify(form.value)
  } catch (err) {
    loadError.value = err instanceof ApiError ? err.detail : '無法載入個人資料，請稍後再試'
  } finally {
    loading.value = false
  }
}

function onBeforeUnload(event: BeforeUnloadEvent): void {
  if (!isDirty.value) return
  event.preventDefault()
  event.returnValue = ''
}

onMounted(() => {
  window.addEventListener('beforeunload', onBeforeUnload)
  void init()
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload)
})

// 離開頁面：有未儲存變更時先確認
const leaveOpen = ref(false)
let leaveResolve: ((ok: boolean) => void) | null = null

onBeforeRouteLeave(() => {
  if (!isDirty.value) return true
  return new Promise<boolean>((resolve) => {
    leaveResolve = resolve
    leaveOpen.value = true
  })
})

function settleLeave(ok: boolean): void {
  leaveOpen.value = false
  const resolve = leaveResolve
  leaveResolve = null
  resolve?.(ok)
}

// ----- 表單 -----
function patch(partial: Partial<ProfileFormValue>): void {
  form.value = { ...form.value, ...partial }
}

function validate(): boolean {
  const next: ProfileFormErrors = {}
  const f = form.value
  const nickname = f.nickname.trim()
  if (!nickname) next.nickname = '請輸入暱稱'
  else if (Array.from(nickname).length > NICKNAME_MAX) next.nickname = `暱稱最多 ${NICKNAME_MAX} 字`
  if (Array.from(f.bio).length > BIO_MAX) next.bio = `自我介紹最多 ${BIO_MAX} 字`
  // onboarding 第一步的必填：學校、科系、年級（完成後 profile_completed 才會成立）
  if (isOnboarding.value) {
    if (!f.school.trim()) next.school = '請填寫學校'
    if (!f.department.trim()) next.department = '請填寫科系'
    if (!f.grade) next.grade = '請選擇年級'
  }
  errors.value = next
  return Object.keys(next).length === 0
}

// 基本資料與偏好一次送出（PATCH，只更新有給的欄位）；標籤不走這裡
async function saveProfile(): Promise<Me | null> {
  if (!validate()) {
    notice.value = '請先完成標示的欄位'
    return null
  }
  const f = form.value
  const snapshot = JSON.stringify(f)
  const body: ProfileUpdateIn = {
    nickname: f.nickname.trim(),
    avatar_url: f.avatar_url,
    school: f.school.trim(),
    department: f.department.trim(),
    grade: f.grade,
    bio: f.bio,
    collab_modes: [...f.collab_modes],
    time_slots: [...f.time_slots],
  }
  saving.value = true
  try {
    const me = await updateProfile(body)
    auth.setMe(me)
    savedSnapshot.value = snapshot
    notice.value = ''
    return me
  } catch (err) {
    toast.push({
      text: err instanceof ApiError ? err.detail : '儲存失敗，請稍後再試',
      kind: 'error',
    })
    return null
  } finally {
    saving.value = false
  }
}

// ----- 標籤同步 -----
function onTagsLoaded(list: UserTag[]): void {
  tags.value = list
}

function onTagsChange(list: UserTag[]): void {
  tags.value = list
  // 標籤變動後刷新 auth，讓 profile_completed 不過期
  void refreshMe()
}

async function refreshMe(): Promise<void> {
  try {
    await auth.loadMe()
  } catch {
    // 忽略：標籤已寫入，之後載入時會再同步
  }
}

// ----- onboarding 步驟 -----
const haveNonTrait = computed(() =>
  tags.value.some((t) => t.kind === 'have' && t.tag.category !== 'trait'),
)
const wantOrNeed = computed(() =>
  tags.value.some((t) => t.kind === 'want' || t.tag.category === 'need'),
)

// 離開某一步前的條件：第一步＝先儲存基本資料；第二步＝至少 1 個非特質的已具備標籤；第三步＝至少 1 個想學或需求標籤
async function passStep(from: Step): Promise<boolean> {
  if (from === 1) return (await saveProfile()) !== null
  if (from === 2 && !haveNonTrait.value) {
    notice.value = '請至少新增 1 個已具備的標籤（課程、技能、外語、運動或興趣）'
    return false
  }
  if (from === 3 && !wantOrNeed.value) {
    notice.value = '請至少選擇 1 個想學的項目或需求標籤'
    return false
  }
  notice.value = ''
  return true
}

async function goToStep(target: Step): Promise<void> {
  if (target <= step.value) {
    notice.value = ''
    step.value = target
    return
  }
  for (let s = step.value; s < target; s++) {
    if (!(await passStep(s as Step))) return
  }
  step.value = target
}

async function nextStep(): Promise<void> {
  if (step.value < 4) await goToStep((step.value + 1) as Step)
}

function prevStep(): void {
  if (step.value > 1) void goToStep((step.value - 1) as Step)
}

async function finishOnboarding(): Promise<void> {
  const me = await saveProfile()
  if (!me) return
  if (!me.profile_completed) {
    notice.value = '還有必填項目未完成，請回到前面的步驟檢查'
    return
  }
  toast.push({ text: '設定完成，開始配對吧', kind: 'success' })
  await router.push('/match')
}

async function saveAll(): Promise<void> {
  if (await saveProfile()) toast.push({ text: '已儲存', kind: 'success' })
}
</script>

<template>
  <div class="profile-edit container">
    <header class="profile-edit__head">
      <p v-if="isOnboarding" class="eyebrow">歡迎加入嘎哩伴讀</p>
      <h1 class="h1 profile-edit__title">{{ isOnboarding ? '建立你的 Profile' : '編輯 Profile' }}</h1>
      <p class="profile-edit__lead">
        <template v-if="isOnboarding">
          四個步驟，讓同學更快認識你。之後隨時都能再修改。
        </template>
        <template v-else>
          基本資料與合作偏好按「儲存」才會更新；標籤的新增、修改與刪除會立即生效。
        </template>
      </p>
    </header>

    <div v-if="loading" class="profile-edit__loading" aria-busy="true" aria-live="polite">
      <Skeleton shape="avatar" />
      <Skeleton shape="line" />
      <Skeleton shape="line" />
      <Skeleton shape="tile" />
    </div>

    <EmptyState v-else-if="loadError" title="個人資料載入失敗" :text="loadError">
      <template #action>
        <PillButton size="sm" @click="init">重新載入</PillButton>
      </template>
    </EmptyState>

    <template v-else>
      <nav v-if="isOnboarding" class="steps" aria-label="設定步驟">
        <ol class="steps__list">
          <li v-for="s in STEPS" :key="s.n" class="steps__item-wrap">
            <button
              type="button"
              class="steps__item"
              :class="{ 'is-current': s.n === step, 'is-done': s.n < step }"
              :aria-current="s.n === step ? 'step' : undefined"
              @click="goToStep(s.n)"
            >
              <span class="steps__num">
                <PhCheck v-if="s.n < step" :size="12" weight="bold" aria-hidden="true" />
                <template v-else>{{ s.n }}</template>
              </span>
              <span class="steps__label">{{ s.label }}</span>
            </button>
          </li>
        </ol>
      </nav>

      <section v-if="showBasic" class="card profile-edit__block">
        <SectionHeading title="基本資料" :level="2" />
        <BasicInfoForm
          :model-value="form"
          :errors="errors"
          @update:model-value="form = $event"
        />
      </section>

      <section v-if="showTags" class="profile-edit__block profile-edit__block--tags">
        <TagManager :groups="tagGroups" @loaded="onTagsLoaded" @change="onTagsChange" />
      </section>

      <section v-if="showPrefs" class="card profile-edit__block">
        <SectionHeading title="合作偏好" :level="2" />
        <p class="profile-edit__hint">告訴同學你通常怎麼交流、什麼時候有空。</p>
        <PreferencesForm
          :collab-modes="form.collab_modes"
          :time-slots="form.time_slots"
          @update:collab-modes="patch({ collab_modes: $event })"
          @update:time-slots="patch({ time_slots: $event })"
        />
      </section>

      <footer class="profile-edit__actions">
        <p v-if="notice" class="profile-edit__notice" role="alert">{{ notice }}</p>
        <div class="profile-edit__buttons">
          <template v-if="isOnboarding">
            <PillButton v-if="step > 1" variant="ghost" :disabled="saving" @click="prevStep">
              上一步
            </PillButton>
            <PillButton v-if="step < 4" variant="solid" :loading="saving" @click="nextStep">
              {{ step === 1 ? '儲存並繼續' : '下一步' }}
            </PillButton>
            <PillButton v-else variant="solid" :loading="saving" @click="finishOnboarding">
              開始配對
            </PillButton>
          </template>
          <template v-else>
            <span v-if="isDirty" class="profile-edit__dirty">尚未儲存的變更</span>
            <PillButton variant="solid" :loading="saving" @click="saveAll">
              儲存基本資料與偏好
            </PillButton>
          </template>
        </div>
      </footer>
    </template>

    <ConfirmDialog
      :open="leaveOpen"
      title="尚未儲存"
      message="基本資料或合作偏好還有未儲存的變更，確定要離開嗎？"
      confirm-text="離開"
      cancel-text="留在此頁"
      @confirm="settleLeave(true)"
      @cancel="settleLeave(false)"
    />
  </div>
</template>

<style scoped>
.profile-edit {
  display: grid;
  gap: var(--sp-5);
  max-width: 720px;
  margin-inline: auto;
  padding-block: var(--sp-5) var(--section-y);
  min-width: 0;
}

.profile-edit__head {
  display: grid;
  gap: var(--sp-2);
}

.profile-edit__title {
  margin: 0;
}

.profile-edit__lead {
  margin: 0;
  font-size: var(--fs-body);
  line-height: var(--lh-body);
  color: var(--muted);
}

.profile-edit__hint {
  margin: 0;
  font-size: var(--fs-small);
  color: var(--muted);
}

.profile-edit__loading {
  display: grid;
  gap: var(--sp-4);
}

/* 分段卡片：基本資料、標籤、偏好各一張 */
.profile-edit__block {
  display: grid;
  gap: var(--sp-5);
  min-width: 0;
}

.profile-edit__block--tags {
  gap: 0;
}

/* 步驟：四顆 pill，目前＝薄荷底＋ink 邊框＋字 600，已完成＝✓；手機可橫向捲動 */
.steps {
  overflow-x: auto;
  scrollbar-width: none;
  overscroll-behavior-x: contain;
}

.steps::-webkit-scrollbar {
  display: none;
}

.steps__list {
  display: flex;
  gap: var(--sp-2);
  margin: 0;
  padding: var(--sp-1) 0;
  list-style: none;
  min-width: max-content;
}

.steps__item-wrap {
  flex: 1 1 0;
}

.steps__item {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--sp-2);
  width: 100%;
  min-height: 44px;
  padding: var(--sp-2) var(--sp-4) var(--sp-2) var(--sp-3);
  border: 1.5px solid transparent;
  border-radius: var(--r-pill);
  background: var(--fill);
  color: var(--muted);
  font: inherit;
  font-size: var(--fs-btn);
  font-weight: var(--fw-medium);
  cursor: pointer;
}

.steps__item:active {
  transform: scale(0.97);
}

.steps__item.is-done {
  color: var(--ink);
}

.steps__item.is-current {
  border-color: var(--ink);
  background: var(--mint-1);
  color: var(--ink);
  font-weight: var(--fw-semibold);
}

.steps__num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: 1px solid currentColor;
  border-radius: 50%;
  font-size: var(--fs-xs);
  flex: 0 0 auto;
}

.steps__item.is-done .steps__num {
  background: var(--ink);
  border-color: var(--ink);
  color: var(--on-ink);
}

.steps__label {
  white-space: nowrap;
}

.profile-edit__actions {
  display: grid;
  gap: var(--sp-3);
}

.profile-edit__notice {
  margin: 0;
  font-size: var(--fs-small);
  color: var(--danger);
}

.profile-edit__buttons {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: var(--sp-3);
}

.profile-edit__dirty {
  margin-right: auto;
  font-size: var(--fs-small);
  color: var(--muted);
}

@media (max-width: 767px) {
  .profile-edit__buttons {
    justify-content: stretch;
  }

  .profile-edit__buttons :deep(.pill) {
    flex: 1 1 auto;
  }
}

@media (hover: hover) and (pointer: fine) {
  .steps__item:hover:not(.is-current) {
    background: var(--fill-strong);
  }
}
</style>

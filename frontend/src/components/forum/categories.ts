// 論壇分類 → Emoji 語意名（redesign-v2 §8.3：分類用主題 emoji）。
import type { PostCategory } from '@/api/types'
import type { EmojiName } from '@/components/ui/emoji'

export const POST_CATEGORY_EMOJI: Record<PostCategory, EmojiName> = {
  course: 'course',
  language: 'language',
  interest: 'interest',
  recruit: 'project',
}

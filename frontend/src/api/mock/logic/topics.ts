// 探索主題的篩選規則（spec §5.11 人物、§7.5 貼文 post_count）。純函式。
import type { ExploreTopic, PostCategory, TagCategory, TagKind } from '@/api/types'

export interface TopicTag {
  category: TagCategory
  kind: TagKind
  name: string
}

export interface TopicPost {
  category: PostCategory
  tagCategories: TagCategory[]
}

// §5.11 project 主題的需求標籤名稱
const PROJECT_NEED_NAMES = ['專案合作', '找分組組員']

// §5.11 人物篩選規則（GET /api/users?topic=）
export function userMatchesTopic(topic: ExploreTopic, tags: TopicTag[]): boolean {
  switch (topic) {
    case 'course':
      return tags.some((t) => t.category === 'course' && t.kind === 'have')
    case 'language':
      // have 或 want 皆可（kind 不限）
      return tags.some((t) => t.category === 'language')
    case 'skill':
      return tags.some((t) => t.category === 'skill' && t.kind === 'have')
    case 'interest':
      return tags.some((t) => (t.category === 'interest' || t.category === 'sport') && t.kind === 'have')
    case 'project':
      return tags.some((t) => t.category === 'need' && PROJECT_NEED_NAMES.includes(t.name))
    default: {
      const unreachable: never = topic
      return unreachable
    }
  }
}

// §7.5 貼文 post_count 規則（論壇貼文）
export function postMatchesTopic(topic: ExploreTopic, post: TopicPost): boolean {
  switch (topic) {
    case 'course':
      return post.category === 'course'
    case 'language':
      return post.category === 'language'
    case 'skill':
      return post.tagCategories.includes('skill')
    case 'interest':
      return post.category === 'interest'
    case 'project':
      return post.category === 'recruit'
    default: {
      const unreachable: never = topic
      return unreachable
    }
  }
}

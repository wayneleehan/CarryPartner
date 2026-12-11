import type { CollabMode, Grade, Me, TimeSlot } from '@/api/types'

// F22 編輯 Profile 的表單值（基本資料＋合作偏好）。標籤不在這裡，標籤是即時 CRUD。
export interface ProfileFormValue {
  nickname: string
  avatar_url: string | null
  school: string
  department: string
  grade: Grade | ''
  bio: string
  collab_modes: CollabMode[]
  time_slots: TimeSlot[]
}

export interface ProfileFormErrors {
  nickname?: string
  school?: string
  department?: string
  grade?: string
  bio?: string
}

export const NICKNAME_MAX = 30
export const SCHOOL_MAX = 50
export const DEPARTMENT_MAX = 50
export const BIO_MAX = 500

export function emptyProfileForm(): ProfileFormValue {
  return {
    nickname: '',
    avatar_url: null,
    school: '',
    department: '',
    grade: '',
    bio: '',
    collab_modes: [],
    time_slots: [],
  }
}

export function profileFormFromMe(me: Me): ProfileFormValue {
  return {
    nickname: me.nickname,
    avatar_url: me.avatar_url,
    school: me.school,
    department: me.department,
    grade: me.grade,
    bio: me.bio,
    collab_modes: [...me.collab_modes],
    time_slots: [...me.time_slots],
  }
}

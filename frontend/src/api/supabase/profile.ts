// 我的 Profile 與標籤（backend plan T4）：每個方法一支 RPC，DTO 由 SQL 直接組好，這裡不轉換。
import type { ProfileApi } from '../contracts'
import type { Me, UserTag, TagRef } from '../types'
import { callRpc } from './rpc'

export const profileSupabase: ProfileApi = {
  updateProfile: (b) => callRpc<Me>('api_update_profile', { p_body: b }),
  listMyTags: () => callRpc<UserTag[]>('api_list_my_tags'),
  addMyTag: (b) => callRpc<UserTag>('api_add_my_tag', { p_body: b }),
  updateMyTag: (id, b) => callRpc<UserTag>('api_update_my_tag', { p_id: id, p_body: b }),
  async deleteMyTag(id) {
    await callRpc<void>('api_delete_my_tag', { p_id: id })
  },
  searchTags: (p) => callRpc<TagRef[]>('api_search_tags', { p_query: p }),
}

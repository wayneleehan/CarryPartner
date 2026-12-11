// 論壇（backend plan T6）：每個方法一支 RPC，DTO 由 SQL 直接組好，與 types.ts 同形。
import type { PostsApi } from '../contracts'
import type { Comment, LikeOut, Page, PostDetail, PostSummary, SaveOut } from '../types'
import { callRpc } from './rpc'

export const postsSupabase: PostsApi = {
  listPosts: (q) => callRpc<Page<PostSummary>>('api_list_posts', { p_query: q }),
  getPost: (id) => callRpc<PostDetail>('api_get_post', { p_id: id }),
  createPost: (b) => callRpc<PostDetail>('api_create_post', { p_body: b }),
  updatePost: (id, b) => callRpc<PostDetail>('api_update_post', { p_id: id, p_body: b }),
  updatePostStatus: (id, b) => callRpc<PostDetail>('api_update_post_status', { p_id: id, p_body: b }),
  async deletePost(id) {
    await callRpc<void>('api_delete_post', { p_id: id })
  },
  likePost: (id) => callRpc<LikeOut>('api_like_post', { p_id: id }),
  unlikePost: (id) => callRpc<LikeOut>('api_unlike_post', { p_id: id }),
  savePost: (id) => callRpc<SaveOut>('api_save_post', { p_id: id }),
  unsavePost: (id) => callRpc<SaveOut>('api_unsave_post', { p_id: id }),
  listComments: (postId) => callRpc<Comment[]>('api_list_comments', { p_post_id: postId }),
  addComment: (postId, b) => callRpc<Comment>('api_add_comment', { p_post_id: postId, p_body: b }),
  async deleteComment(id) {
    await callRpc<void>('api_delete_comment', { p_id: id })
  },
  listSavedPosts: () => callRpc<PostSummary[]>('api_list_saved_posts'),
}

import type { PostsApi } from './contracts'
import { pickImpl } from './mode'
import { postsHttp } from './http/posts'
import { postsMock } from './mock/handlers/posts'
import { postsSupabase } from './supabase/posts'

const impl: PostsApi = pickImpl({ mock: postsMock, http: postsHttp, supabase: postsSupabase })
export const {
  listPosts,
  getPost,
  createPost,
  updatePost,
  updatePostStatus,
  deletePost,
  likePost,
  unlikePost,
  savePost,
  unsavePost,
  listComments,
  addComment,
  deleteComment,
  listSavedPosts,
} = impl

import type { PostsApi } from '../contracts'
import { api } from '@/api/http'
import type {
  Comment,
  LikeOut,
  Page,
  PostDetail,
  PostSummary,
  SaveOut,
} from '../types'

export const postsHttp: PostsApi = {
  listPosts: (q) => api<Page<PostSummary>>('/api/posts', { query: { ...q } }),
  getPost: (id) => api<PostDetail>(`/api/posts/${id}`),
  createPost: (b) => api<PostDetail>('/api/posts', { method: 'POST', body: b }),
  updatePost: (id, b) => api<PostDetail>(`/api/posts/${id}`, { method: 'PATCH', body: b }),
  updatePostStatus: (id, b) => api<PostDetail>(`/api/posts/${id}/status`, { method: 'PATCH', body: b }),
  deletePost: (id) => api<void>(`/api/posts/${id}`, { method: 'DELETE' }),
  likePost: (id) => api<LikeOut>(`/api/posts/${id}/like`, { method: 'POST' }),
  unlikePost: (id) => api<LikeOut>(`/api/posts/${id}/like`, { method: 'DELETE' }),
  savePost: (id) => api<SaveOut>(`/api/posts/${id}/save`, { method: 'POST' }),
  unsavePost: (id) => api<SaveOut>(`/api/posts/${id}/save`, { method: 'DELETE' }),
  listComments: (postId) => api<Comment[]>(`/api/posts/${postId}/comments`),
  addComment: (postId, b) => api<Comment>(`/api/posts/${postId}/comments`, { method: 'POST', body: b }),
  deleteComment: (id) => api<void>(`/api/comments/${id}`, { method: 'DELETE' }),
  listSavedPosts: () => api<PostSummary[]>('/api/me/saved-posts'),
}

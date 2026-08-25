export interface UserProfile {
  id: string
  email: string | null
  nickname: string | null
  role: 'user' | 'personal' | 'creator' | 'studio' | 'admin' | 'super_admin'
  vip_expires_at: string | null
  created_at: string
}

export interface UserQuota {
  user_id: string
  text_remaining: number
  image_remaining: number
  video_remaining: number
  updated_at: string
}

export interface VideoPool {
  used: number
  limit: number
  remaining: number
}

export interface GenerationRecord {
  id: string
  type: 'text' | 'image' | 'video'
  prompt: string
  result_url: string | null
  status: string
  credits_used: number
  created_at: string
  expires_at: string | null
}

export interface ModelOption {
  id: string
  name: string
  model_id: string
  type: 'text' | 'image' | 'video'
  is_active: boolean
}

export const IMAGE_RATIOS = ['1:1', '3:4', '4:3', '16:9', '9:16', '2:3', '3:2', '21:9']
export const IMAGE_RESOLUTIONS = [
  { key: '1K', cost: 1 },
  { key: '2K', cost: 2 },
  { key: '3K', cost: 4 },
  { key: '4K', cost: 8 },
]
export const VIDEO_RESOLUTIONS = [
  { key: '480p', costPerSec: 1 },
  { key: '720p', costPerSec: 2 },
  { key: '1080p', costPerSec: 4 },
]
export const IMAGE_STYLES = {
  基础: ['写实', '动漫', '水彩', '油画', '素描'],
  氛围: ['赛博朋克', '电影质感', '梦幻', '复古'],
  设计: ['3D渲染', '扁平插画', '极简', '科技感'],
} as const

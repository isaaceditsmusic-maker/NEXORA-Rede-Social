import { Timestamp } from 'firebase/firestore';
import { NexoraLang } from '../lib/i18n';

export const LIMITS = {
  USERNAME_MAX: 40,
  DISPLAY_NAME_MAX: 80,
  BIO_MAX: 400,
  POST_TEXT_MAX: 2000,
  COMMENT_TEXT_MAX: 800,
  MESSAGE_TEXT_MAX: 2000,
  TITLE_MAX: 140,
  DESCRIPTION_MAX: 2000,
  URL_MAX: 500,
  REASON_MAX: 500,
} as const;

export interface UserPublicProfile {
  uid: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  coverUrl?: string;
  bio?: string;
  accountType: 'personal' | 'professional';
  language: NexoraLang;
  isVerified: boolean;
  isSuspended: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  phone?: string;
  privacyProfile: 'public' | 'followers' | 'private';
  privacyMessages: 'everyone' | 'followers';
  showOnlineStatus: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PostItem {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  authorVerified?: boolean;
  type: 'post' | 'reel' | 'story';
  visibility: 'public' | 'followers' | 'removed';
  text: string;
  mediaUrl?: string;
  mediaType: 'none' | 'image' | 'video';
  hashtags?: string[];
  taggedUserIds?: string[];
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PostComment {
  id: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAt?: Timestamp;
}

export interface ConversationItem {
  id: string;
  type: 'direct' | 'group';
  title: string;
  memberIds: string[];
  createdBy: string;
  lastMessageText: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ChatMessageItem {
  id: string;
  senderId: string;
  senderName: string;
  type: 'text' | 'image' | 'video' | 'audio' | 'document';
  text: string;
  mediaUrl?: string;
  fileName?: string;
  readBy: string[];
  createdAt?: Timestamp;
}

export interface VideoRecord {
  id: string;
  creatorId: string;
  creatorName: string;
  title: string;
  description: string;
  category: string;
  format: 'long' | 'short';
  visibility: 'public' | 'unlisted' | 'removed';
  videoUrl: string;
  thumbnailUrl?: string;
  durationSec: number;
  viewsCount: number;
  likesCount: number;
  isMonetized: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PlaylistRecord {
  id: string;
  ownerId: string;
  title: string;
  visibility: 'public' | 'private';
  videoIds: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface LiveStreamRecord {
  id: string;
  hostId: string;
  hostName: string;
  title: string;
  category: string;
  visibility: 'public' | 'private';
  status: 'live' | 'ended';
  viewerCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface LiveMessageRecord {
  id: string;
  senderId: string;
  senderName: string;
  type: 'chat' | 'gift';
  text: string;
  createdAt?: Timestamp;
}

export interface ProductRecord {
  id: string;
  sellerId: string;
  sellerName: string;
  title: string;
  description: string;
  category: string;
  priceCents: number;
  currency: 'EUR' | 'USD' | 'GBP' | 'BRL';
  stock: number;
  imageUrl?: string;
  status: 'active' | 'paused' | 'removed';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OrderRecord {
  id: string;
  buyerId: string;
  sellerId: string;
  productId: string;
  productTitle: string;
  quantity: number;
  totalCents: number;
  currency: 'EUR' | 'USD' | 'GBP' | 'BRL';
  status: 'pending_payment' | 'awaiting_provider' | 'paid' | 'shipped' | 'delivered' | 'cancelled';
  shippingCity: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WalletAccount {
  ownerId: string;
  currency: 'EUR' | 'USD' | 'GBP' | 'BRL';
  availableCents: number;
  pendingCents: number;
  payoutMethodLabel?: string;
  updatedAt?: Timestamp;
}

export interface WalletTransaction {
  id: string;
  ownerId: string;
  type: 'order_checkout' | 'payout_request' | 'creator_support';
  amountCents: number;
  currency: 'EUR' | 'USD' | 'GBP' | 'BRL';
  status: 'requires_provider' | 'pending' | 'cancelled';
  description: string;
  createdAt?: Timestamp;
}

export interface CommunityRecord {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  category: string;
  visibility: 'public' | 'private';
  memberIds: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface HubItemRecord {
  id: string;
  authorId: string;
  authorName: string;
  type: 'news' | 'course' | 'job' | 'event' | 'music' | 'game_score';
  status: 'published' | 'archived';
  title: string;
  subtitle?: string;
  body: string;
  category: string;
  location?: string;
  score?: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface NotificationRecord {
  id: string;
  recipientId: string;
  actorId: string;
  actorName: string;
  type: 'follow' | 'like' | 'comment' | 'message' | 'order' | 'system';
  message: string;
  isRead: boolean;
  createdAt?: Timestamp;
}

export interface ReportRecord {
  id: string;
  reporterId: string;
  targetType: 'user' | 'post' | 'video' | 'live' | 'product';
  targetId: string;
  reason: string;
  status: 'open' | 'reviewed' | 'resolved' | 'dismissed';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AuditLogRecord {
  id: string;
  adminId: string;
  adminEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt?: Timestamp;
}

export interface PlatformConfigRecord {
  updatedBy: string;
  maintenanceMode: boolean;
  allowRegistrations: boolean;
  adHeadline: string;
  adBody: string;
  adActive: boolean;
  creatorEligibilityMinFollowers: number;
  updatedAt?: Timestamp;
}

export type NexoraModule =
  | 'feed'
  | 'messages'
  | 'video'
  | 'live'
  | 'market'
  | 'wallet'
  | 'creator'
  | 'hub'
  | 'ai'
  | 'profile'
  | 'admin';

export function sanitizeSlugUsername(raw: string, fallbackUid: string): string {
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, 28);
  if (cleaned.length >= 3) return cleaned;
  return `user_${fallbackUid.slice(0, 8)}`;
}

export function formatCurrency(cents: number, currency = 'EUR'): string {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
  }).format(cents / 100);
}

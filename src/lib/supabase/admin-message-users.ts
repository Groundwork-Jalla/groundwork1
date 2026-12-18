import { supabase } from './client';
import type { Lang } from '@/lib/i18n/types';

export interface AdminMessageUsersInput {
  userIds: string[];
  subject: string;
  message: string;
  lang: Lang;
  includeActionLink: boolean;
  actionLabel?: string;
  actionPath?: string;
  imageUrl?: string | null;
  enrollLifecycleFlow?: boolean;
}

export interface BroadcastRecipientOutcome {
  id: string;
  email: string;
  fullName: string;
}

export interface BroadcastFailedRecipient extends BroadcastRecipientOutcome {
  error: string;
}

export interface AdminMessageUsersResult {
  ok: boolean;
  batchId: string;
  sent: number;
  failed: number;
  skipped: number;
  quotaExceeded: boolean;
  lifecycleEnrolled: number;
  sentRecipients: BroadcastRecipientOutcome[];
  failedRecipients: BroadcastFailedRecipient[];
  failures: { email: string; error: string }[];
}

export type AdminMessageUsersErrorCode =
  | 'not_signed_in'
  | 'forbidden'
  | 'recipients_required'
  | 'subject_required'
  | 'message_required'
  | 'invalid_action_url'
  | 'invalid_image_url'
  | 'no_valid_recipients'
  | 'send_failed';

export class AdminMessageUsersError extends Error {
  constructor(public readonly code: AdminMessageUsersErrorCode) {
    super(code);
    this.name = 'AdminMessageUsersError';
  }
}

const KNOWN_ERRORS: readonly AdminMessageUsersErrorCode[] = [
  'recipients_required',
  'subject_required',
  'message_required',
  'invalid_action_url',
  'invalid_image_url',
  'no_valid_recipients',
];

const MAX_FLYER_SIZE = 4 * 1024 * 1024;
const ALLOWED_FLYER_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

/** Upload a flyer image (PNG/JPG/WebP, max 4 MB) for embedding in an admin email broadcast. */
export async function uploadBroadcastFlyer(file: File): Promise<string> {
  if (!ALLOWED_FLYER_TYPES.has(file.type)) {
    throw new Error('Only PNG, JPG, or WebP images are supported.');
  }
  if (file.size === 0 || file.size > MAX_FLYER_SIZE) {
    throw new Error('Image must be smaller than 4 MB.');
  }
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new AdminMessageUsersError('not_signed_in');

  const dataBase64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.readAsDataURL(file);
  });

  const response = await fetch('/api/events?action=admin-message-users', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify({
      operation: 'upload_flyer',
      mimeType: file.type,
      filename: file.name,
      dataBase64,
    }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || typeof body?.imageUrl !== 'string') {
    throw new Error(typeof body?.error === 'string' ? `Could not upload image (${body.error}).` : 'Could not upload image.');
  }
  return body.imageUrl;
}

export async function sendAdminUsersMessage(
  input: AdminMessageUsersInput,
): Promise<AdminMessageUsersResult> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new AdminMessageUsersError('not_signed_in');

  const response = await fetch('/api/events?action=admin-message-users', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(input),
  });

  const body = await response.json().catch(() => ({}));
  if (response.status === 401) throw new AdminMessageUsersError('not_signed_in');
  if (response.status === 404 || response.status === 403) {
    throw new AdminMessageUsersError('forbidden');
  }
  if (!response.ok) {
    const code = body?.error as AdminMessageUsersErrorCode | undefined;
    throw new AdminMessageUsersError(
      code && KNOWN_ERRORS.includes(code) ? code : 'send_failed',
    );
  }

  return {
    ok: Boolean(body.ok),
    batchId: typeof body.batchId === 'string' ? body.batchId : '',
    sent: Number(body.sent ?? 0),
    failed: Number(body.failed ?? 0),
    skipped: Number(body.skipped ?? 0),
    quotaExceeded: Boolean(body.quotaExceeded),
    lifecycleEnrolled: Number(body.lifecycleEnrolled ?? 0),
    sentRecipients: Array.isArray(body.sentRecipients) ? body.sentRecipients : [],
    failedRecipients: Array.isArray(body.failedRecipients) ? body.failedRecipients : [],
    failures: Array.isArray(body.failures) ? body.failures : [],
  };
}

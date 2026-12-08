/**
 * Distinguishes WHY an outbound send failed. Channel-specific codes (e.g.
 * WhatsApp Graph 131047/131049) map into this shared taxonomy so
 * NotificationsService stays strategy-agnostic.
 */
export enum SendFailureReason {
  WINDOW_CLOSED = 'window_closed',
  MARKETING_THROTTLED = 'marketing_throttled',
  INVALID_PHONE = 'invalid_phone',
  /**
   * A template parameter would be rejected by Graph (`132012` shape,
   * `132005` length). Kept distinct because the operator remedy is "fix the
   * copy", never "retry" — no Graph round-trip is spent on it.
   */
  TEMPLATE_PARAM_INVALID = 'template_param_invalid',
  /**
   * The phone is valid but this channel has no deliverable handle yet
   * (Telegram needs a prior chat_id mapped from that phone).
   */
  NOT_LINKED = 'not_linked',
  TRANSPORT = 'transport',
  UNKNOWN = 'unknown',
}

export type SendOutcome =
  | { ok: true; messageId?: string }
  | { ok: false; reason: SendFailureReason; graphCode?: number };

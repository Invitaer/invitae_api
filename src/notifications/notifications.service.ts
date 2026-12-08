import { Injectable, Logger } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import { buildGuestFilter } from '../admin/guests/guest-filter';
import { DatabaseService } from '../database/database.service';
import { Guest, RsvpStatus, events, guestPhones, guests, users } from '../database/schema';
import {
  buildGuestInvitationUrl,
  buildGuestInviteBody,
  extractInvitePreviewImage,
} from '../messaging/invitation-url';
import { MessagingStrategyResolver } from '../messaging/messaging-strategy.resolver';
import { SendFailureReason } from '../messaging/send-outcome';
import { RedisService } from '../redis/redis.service';
import { normalizeWhatsappRecipient } from '../whatsapp/phone.util';

/** A recipient guest plus every extra number registered in `guest_phones`. */
type GuestWithPhones = Guest & { additionalPhones: string[] };

export interface RecipientOutcome {
  id: string;
  name: string;
  phone: string;
  status: 'sent' | 'failed' | 'skipped';
  reason?: SendFailureReason;
  graphCode?: number;
}

/**
 * Result of a notification dispatch.
 *
 * `delivery` is always `'live'`: every entry point (`notifySelected`,
 * `notifyAll`, `notifyPending`) attempts a real channel send per recipient.
 * The field is kept — rather than dropped — because dashboard clients read
 * it, and the earlier `'mock'` value is simply never produced anymore.
 */
export interface NotificationResult {
  delivery: 'live';
  /**
   * True when every attempted recipient received the message
   * (`sentCount === notifiedCount`). A one-field signal so the dashboard can
   * decide whether to surface a delivery error without re-tallying counts.
   */
  allSent: boolean;
  notifiedCount: number;
  sentCount: number;
  failedCount: number;
  skippedCount: number;
  recipients: RecipientOutcome[];
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly messagingStrategyResolver: MessagingStrategyResolver,
    private readonly redisService: RedisService,
  ) {}

  /**
   * Notify a specific set of guests, scoped to the event. Sends via the
   * event owner's BotType strategy (`delivery: 'live'`).
   */
  async notifySelected(eventId: string, guestIds: string[]): Promise<NotificationResult> {
    this.logger.log(
      `Notify requested — event ${eventId}, mode=SELECTED, ${guestIds.length} id(s)`,
    );
    if (guestIds.length === 0) return this.emptyResult();

    const recipients = await this.databaseService.db
      .select()
      .from(guests)
      .where(and(eq(guests.eventId, eventId), inArray(guests.id, guestIds)));

    return this.dispatchLive(eventId, await this.hydratePhones(recipients));
  }

  /**
   * Notify every guest of the event, regardless of RSVP status. When
   * `search` is provided, only guests matching it (via the SAME filter used
   * by `GuestsService.findAllPaginated`/`findMatchingIds`) are notified. An
   * omitted `search` preserves the original "notify everyone" behavior.
   * Sends for real, exactly like `notifySelected` (`delivery: 'live'`).
   */
  async notifyAll(eventId: string, search?: string): Promise<NotificationResult> {
    this.logger.log(`Notify requested — event ${eventId}, mode=ALL${this.searchSuffix(search)}`);
    const recipients = await this.databaseService.db
      .select()
      .from(guests)
      .where(buildGuestFilter(eventId, search));

    return this.dispatchLive(eventId, await this.hydratePhones(recipients));
  }

  /**
   * Notify only guests whose RSVP status is still PENDING. Always applies
   * the PENDING restriction; `search` (via the SAME shared filter builder)
   * additionally narrows the recipients. Sends for real, exactly like
   * `notifySelected` (`delivery: 'live'`).
   */
  // The PENDING restriction is applied via `eq(guests.rsvpStatus, PENDING)`
  // ANDed with the shared filter, so ONLY guests still awaiting a reply are
  // ever notified — an ACCEPTED/DECLINED guest can never receive this batch.
  async notifyPending(eventId: string, search?: string): Promise<NotificationResult> {
    this.logger.log(`Notify requested — event ${eventId}, mode=PENDING${this.searchSuffix(search)}`);
    const recipients = await this.databaseService.db
      .select()
      .from(guests)
      .where(
        and(
          buildGuestFilter(eventId, search),
          eq(guests.rsvpStatus, RsvpStatus.PENDING),
        ),
      );

    return this.dispatchLive(eventId, await this.hydratePhones(recipients));
  }

  /**
   * Attaches every number registered in `guest_phones` to its guest. Skips
   * the query entirely for an empty recipient set so a filter that matches
   * nobody costs exactly one round trip.
   */
  private async hydratePhones(recipients: Guest[]): Promise<GuestWithPhones[]> {
    if (recipients.length === 0) return [];

    const phoneRows = await this.databaseService.db
      .select()
      .from(guestPhones)
      .where(inArray(guestPhones.guestId, recipients.map((g) => g.id)));

    const additionalByGuestId = phoneRows.reduce<Record<string, string[]>>((acc, row) => {
      (acc[row.guestId] ??= []).push(row.phone);
      return acc;
    }, {});

    return recipients.map((g) => ({
      ...g,
      additionalPhones: additionalByGuestId[g.id] ?? [],
    }));
  }

  /**
   * Sends a real invitation per recipient via the event owner's messaging
   * strategy, SEQUENTIALLY (not in parallel). One failure never blocks the
   * rest of the batch.
   */
  private async dispatchLive(
    eventId: string,
    recipients: GuestWithPhones[],
  ): Promise<NotificationResult> {
    this.logger.log(
      `Notify dispatch — event ${eventId}: ${recipients.length} recipient(s) resolved`,
    );
    if (recipients.length === 0) return this.emptyResult();

    const sender = await this.messagingStrategyResolver.forEventOwner(eventId);
    this.logger.log(
      `Notify channel — event ${eventId}: strategy=${sender.channel}`,
    );

    const { inviterName, slug } = await this.resolveEventInviteContext(eventId);
    const previewImageUrl = await this.resolveInvitePreviewImage(eventId);
    const outcomes: RecipientOutcome[] = [];
    let sentCount = 0;
    let failedCount = 0;
    let skippedCount = 0;

    for (const guest of recipients) {
      // Body has no raw URL — Telegram uses a "Ver invitación" button; WhatsApp
      // strategy appends the URL line itself when invitationUrl is present.
      const body = buildGuestInviteBody({
        guestName: guest.name,
        inviterName,
        slug,
        guestId: guest.id,
        includeUrlLine: false,
      });
      const invitationUrl = buildGuestInvitationUrl(slug, guest.id);
      const buttons = [
        { id: `guest_rsvp_yes:${guest.id}`, title: 'Asistiré' },
        { id: `guest_rsvp_no:${guest.id}`, title: 'No podré asistir' },
      ];

      // Fan out to the primary number AND every additional number, deduped by
      // normalized phone so a primary==additional guest is never double-sent.
      const targets = this.dedupeRecipientNumbers([guest.phone, ...guest.additionalPhones]);

      if (targets.length === 0) {
        skippedCount += 1;
        outcomes.push({
          id: guest.id,
          name: guest.name,
          phone: guest.phone,
          status: 'skipped',
          reason: SendFailureReason.INVALID_PHONE,
        });
        this.warnNotDelivered(eventId, guest, 'skipped', SendFailureReason.INVALID_PHONE);
        continue;
      }

      let anySent = false;
      let firstHardFailure: { reason: SendFailureReason; graphCode?: number } | undefined;

      for (const number of targets) {
        const outcome = await sender.sendInvite({
          phone: number,
          body,
          buttons,
          guestName: guest.name,
          inviterName,
          guestId: guest.id,
          invitationUrl,
          previewImageUrl,
        });

        if (outcome.ok) {
          anySent = true;
        } else if (
          outcome.reason !== SendFailureReason.INVALID_PHONE &&
          !firstHardFailure
        ) {
          firstHardFailure = { reason: outcome.reason, graphCode: outcome.graphCode };
        }
      }

      // Aggregate ONE outcome per guest: any success wins, else the first
      // non-INVALID_PHONE failure, else (all attempts invalid) skip.
      if (anySent) {
        sentCount += 1;
        outcomes.push({ id: guest.id, name: guest.name, phone: guest.phone, status: 'sent' });
        await this.flipInvitationSentBestEffort(guest.id);
      } else if (firstHardFailure) {
        failedCount += 1;
        outcomes.push({
          id: guest.id,
          name: guest.name,
          phone: guest.phone,
          status: 'failed',
          reason: firstHardFailure.reason,
          graphCode: firstHardFailure.graphCode,
        });
        this.warnNotDelivered(eventId, guest, 'failed', firstHardFailure.reason, firstHardFailure.graphCode);
      } else {
        skippedCount += 1;
        outcomes.push({
          id: guest.id,
          name: guest.name,
          phone: guest.phone,
          status: 'skipped',
          reason: SendFailureReason.INVALID_PHONE,
        });
        this.warnNotDelivered(eventId, guest, 'skipped', SendFailureReason.INVALID_PHONE);
      }
    }

    this.logger.log(
      `Notified event ${eventId}: ${sentCount} sent, ${failedCount} failed, ` +
        `${skippedCount} skipped (of ${recipients.length})`,
    );

    return {
      delivery: 'live',
      allSent: sentCount === recipients.length,
      notifiedCount: recipients.length,
      sentCount,
      failedCount,
      skippedCount,
      recipients: outcomes,
    };
  }

  /**
   * Logs one WARN line per recipient the batch could not deliver to, naming
   * the guest and the reason so an operator can act on it without
   * re-reading the whole response.
   */
  private warnNotDelivered(
    eventId: string,
    guest: GuestWithPhones,
    status: 'failed' | 'skipped',
    reason: SendFailureReason,
    graphCode?: number,
  ): void {
    const code = graphCode !== undefined ? ` (graph ${graphCode})` : '';
    this.logger.warn(
      `Guest ${guest.id} (${guest.name}) not notified for event ${eventId}: ${status} — ${reason}${code}`,
    );
  }

  /**
   * Drops empty/whitespace numbers and deduplicates the rest by their
   * normalized phone key, keeping the first occurrence's original string.
   */
  private dedupeRecipientNumbers(numbers: string[]): string[] {
    const seen = new Set<string>();
    const result: string[] = [];

    for (const raw of numbers) {
      if (!raw || raw.trim() === '') continue;
      const key = normalizeWhatsappRecipient(raw);
      if (key === '' || seen.has(key)) continue;
      seen.add(key);
      result.push(raw);
    }

    return result;
  }

  /** ` search="<term>"` when a non-blank search is present, else empty. */
  private searchSuffix(search?: string): string {
    const trimmed = search?.trim();
    return trimmed ? ` search="${trimmed}"` : '';
  }

  private emptyResult(): NotificationResult {
    return {
      delivery: 'live',
      allSent: true,
      notifiedCount: 0,
      sentCount: 0,
      failedCount: 0,
      skippedCount: 0,
      recipients: [],
    };
  }

  /**
   * Resolves inviter display name + event slug ONCE per dispatch — never per
   * recipient. Name falls back to `events.name` when the owner name is blank.
   * Slug feeds the public invitation URL in the message body.
   */
  private async resolveEventInviteContext(
    eventId: string,
  ): Promise<{ inviterName: string; slug: string }> {
    const [event] = await this.databaseService.db
      .select({ userId: events.userId, name: events.name, slug: events.slug })
      .from(events)
      .where(eq(events.id, eventId));

    if (!event) return { inviterName: '', slug: '' };

    const [user] = await this.databaseService.db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, event.userId));

    const trimmedUserName = user?.name?.trim();
    return {
      inviterName: trimmedUserName ? trimmedUserName : event.name,
      slug: event.slug ?? '',
    };
  }

  /** Hero/cover image from Redis invitation content — one read per dispatch. */
  private async resolveInvitePreviewImage(
    eventId: string,
  ): Promise<string | undefined> {
    try {
      const raw = await this.redisService.get(`event:${eventId}:invitation`);
      return extractInvitePreviewImage(raw);
    } catch (err) {
      this.logger.warn(
        `Could not load invitation preview image for event ${eventId}: ${(err as Error).message}`,
      );
      return undefined;
    }
  }

  /** Best-effort, log-and-swallow — a failure here never blocks the response. */
  private async flipInvitationSentBestEffort(guestId: string): Promise<void> {
    try {
      await this.databaseService.db
        .update(guests)
        .set({ invitationSent: true })
        .where(eq(guests.id, guestId));
    } catch (err) {
      this.logger.error(
        `Failed to flip invitationSent for guest ${guestId}: ${(err as Error).message}`,
      );
    }
  }
}

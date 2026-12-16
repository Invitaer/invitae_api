import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service';
import {
  eventUsers,
  events,
  users,
  Event,
  NewEvent,
  UserRole,
} from '../../database/schema';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { resolveDesign } from './event-designs';
import { AssignedUser, EventWithUsers } from './events.types';

interface JoinedEventUserRow {
  event: Event;
  assignedUser: AssignedUser | null;
}

/**
 * Groups joined `events -> eventUsers -> users` rows into one EventWithUsers
 * entry per distinct event id, preserving row order. Rows with a null
 * `assignedUser` (leftJoin miss) contribute no user but keep the event.
 */
function groupRowsByEvent(rows: JoinedEventUserRow[]): EventWithUsers[] {
  const grouped = new Map<string, EventWithUsers>();

  for (const row of rows) {
    let entry = grouped.get(row.event.id);
    if (!entry) {
      entry = { ...row.event, users: [] };
      grouped.set(row.event.id, entry);
    }
    if (row.assignedUser?.id) {
      entry.users.push(row.assignedUser);
    }
  }

  return Array.from(grouped.values());
}

@Injectable()
export class EventsService {
  constructor(private readonly databaseService: DatabaseService) {}

  async create(userId: string, dto: CreateEventDto): Promise<Event> {
    // Validated before touching the database: an invalid design is a 400.
    const design = resolveDesign(dto.eventType, dto.design);

    try {
      const [event] = await this.databaseService.db
        .insert(events)
        .values({
          userId,
          name: dto.name,
          slug: dto.slug,
          date: new Date(dto.date),
          eventType: dto.eventType,
          design,
          location: dto.location,
        } as NewEvent)
        .returning();

      // The owner must always be a member: the user dashboard scopes events by
      // event_users membership, so an owner without a membership row would never
      // see their own event. Merge the owner with any explicitly assigned users.
      const memberIds = [...new Set([userId, ...(dto.userIds ?? [])])];
      await this.databaseService.db
        .insert(eventUsers)
        .values(memberIds.map((uid) => ({ eventId: event.id, userId: uid })))
        .returning();

      return event;
    } catch (error: any) {
      if (
        error?.code === '23505' ||
        (error?.message as string | undefined)?.includes('unique')
      ) {
        throw new ConflictException('Slug already exists');
      }
      throw error;
    }
  }

  async findAll(userId: string, role?: UserRole): Promise<EventWithUsers[]> {
    // ADMIN and SUPER_ADMIN see every event; other roles see only their own.
    const canSeeAll =
      role === UserRole.ADMIN || role === UserRole.SUPER_ADMIN;
    const whereClause = canSeeAll ? undefined : eq(events.userId, userId);

    const rows = await this.databaseService.db
      .select({
        event: events,
        assignedUser: { id: users.id, name: users.name, email: users.email },
      })
      .from(events)
      .leftJoin(eventUsers, eq(eventUsers.eventId, events.id))
      .leftJoin(users, eq(users.id, eventUsers.userId))
      .where(whereClause);

    return groupRowsByEvent(rows as JoinedEventUserRow[]);
  }

  async findOne(
    id: string,
    userId?: string,
    role?: UserRole,
  ): Promise<EventWithUsers> {
    // ADMIN and SUPER_ADMIN bypass the ownership filter and can open any event.
    const canSeeAll =
      role === UserRole.ADMIN || role === UserRole.SUPER_ADMIN;
    const whereClause =
      userId && !canSeeAll
        ? and(eq(events.id, id), eq(events.userId, userId))
        : eq(events.id, id);

    const rows = await this.databaseService.db
      .select({
        event: events,
        assignedUser: { id: users.id, name: users.name, email: users.email },
      })
      .from(events)
      .leftJoin(eventUsers, eq(eventUsers.eventId, events.id))
      .leftJoin(users, eq(users.id, eventUsers.userId))
      .where(whereClause);

    const [event] = groupRowsByEvent(rows as JoinedEventUserRow[]);

    if (!event) throw new NotFoundException(`Event ${id} not found`);
    return event;
  }

  async update(
    id: string,
    userId: string,
    dto: UpdateEventDto,
  ): Promise<Event> {
    const updateValues: Partial<NewEvent> = {};
    if (dto.name !== undefined) updateValues.name = dto.name;
    if (dto.slug !== undefined) updateValues.slug = dto.slug;
    if (dto.date !== undefined) updateValues.date = new Date(dto.date);
    if (dto.eventType !== undefined) updateValues.eventType = dto.eventType;
    if (dto.location !== undefined) updateValues.location = dto.location;

    // The design is validated against the event type, so changing either one
    // needs the stored row (same ownership filter as the update below).
    if (dto.eventType !== undefined || dto.design !== undefined) {
      const [current] = await this.databaseService.db
        .select({ eventType: events.eventType, design: events.design })
        .from(events)
        .where(and(eq(events.id, id), eq(events.userId, userId)));
      if (!current) throw new NotFoundException(`Event ${id} not found`);

      updateValues.design = resolveDesign(
        dto.eventType ?? current.eventType,
        dto.design,
        current.design,
      );
    }

    const [event] = await this.databaseService.db
      .update(events)
      .set(updateValues)
      .where(and(eq(events.id, id), eq(events.userId, userId)))
      .returning();

    if (!event) throw new NotFoundException(`Event ${id} not found`);

    if (dto.userIds !== undefined) {
      await this.databaseService.db
        .delete(eventUsers)
        .where(eq(eventUsers.eventId, id));

      // Always keep the owner as a member so editing the assigned-users list can
      // never wipe the owner's own access to the event.
      const memberIds = [...new Set([userId, ...dto.userIds])];
      await this.databaseService.db
        .insert(eventUsers)
        .values(memberIds.map((uid) => ({ eventId: id, userId: uid })))
        .returning();
    }

    return event;
  }

  async remove(id: string, userId: string): Promise<void> {
    const [event] = await this.databaseService.db
      .delete(events)
      .where(and(eq(events.id, id), eq(events.userId, userId)))
      .returning();

    if (!event) throw new NotFoundException(`Event ${id} not found`);
  }
}

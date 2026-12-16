import { BadRequestException } from '@nestjs/common';
import { EVENT_TYPES } from './dto/create-event.dto';

type EventType = (typeof EVENT_TYPES)[number];

/**
 * Designs (invitation templates) available per event type. The first entry is
 * the type's default. Must stay in sync with the templates app registry
 * (`templates/src/designs/registry.js`), which renders `[eventType][design]`.
 */
export const EVENT_DESIGNS: Record<EventType, readonly string[]> = {
  wedding: ['classic', 'rustic'],
  xv_birth: ['classic'],
  birthday: [],
  baby_shower: [],
  general: [],
};

function designsFor(eventType: string): readonly string[] {
  return Object.prototype.hasOwnProperty.call(EVENT_DESIGNS, eventType)
    ? EVENT_DESIGNS[eventType as EventType]
    : [];
}

/**
 * Picks the design to store for an event.
 * - A requested design must belong to the event type, otherwise 400.
 * - With no design requested, the current one is kept while it is still valid
 *   for the type; otherwise the type's default (or null when it has none).
 */
export function resolveDesign(
  eventType: string,
  requested: string | null | undefined,
  current?: string | null,
): string | null {
  const designs = designsFor(eventType);

  if (requested !== undefined && requested !== null) {
    if (!designs.includes(requested)) {
      throw new BadRequestException(
        `Design "${requested}" is not available for event type "${eventType}"`,
      );
    }
    return requested;
  }

  if (current && designs.includes(current)) return current;
  return designs[0] ?? null;
}

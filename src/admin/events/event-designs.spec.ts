import { BadRequestException } from '@nestjs/common';
import { EVENT_DESIGNS, resolveDesign } from './event-designs';

describe('EVENT_DESIGNS', () => {
  it('lists classic (default) and rustic for wedding, classic for xv_birth', () => {
    expect(EVENT_DESIGNS.wedding).toEqual(['classic', 'rustic']);
    expect(EVENT_DESIGNS.xv_birth).toEqual(['classic']);
  });

  it('has no designs for types without a template yet', () => {
    expect(EVENT_DESIGNS.birthday).toEqual([]);
    expect(EVENT_DESIGNS.baby_shower).toEqual([]);
    expect(EVENT_DESIGNS.general).toEqual([]);
  });
});

describe('resolveDesign', () => {
  it('returns the requested design when it belongs to the event type', () => {
    expect(resolveDesign('wedding', 'classic')).toBe('classic');
    expect(resolveDesign('wedding', 'rustic')).toBe('rustic');
  });

  it('rejects a design that does not belong to the event type', () => {
    expect(() => resolveDesign('wedding', 'neon')).toThrow(BadRequestException);
    expect(() => resolveDesign('wedding', 'neon')).toThrow(
      'Design "neon" is not available for event type "wedding"',
    );
    expect(() => resolveDesign('xv_birth', 'rustic')).toThrow(
      'Design "rustic" is not available for event type "xv_birth"',
    );
  });

  it('rejects any design for a type that has no designs', () => {
    expect(() => resolveDesign('birthday', 'classic')).toThrow(BadRequestException);
  });

  it('defaults to the first design of the type when none is requested', () => {
    expect(resolveDesign('wedding', undefined)).toBe('classic');
    expect(resolveDesign('wedding', null)).toBe('classic');
  });

  it('returns null when none is requested and the type has no designs', () => {
    expect(resolveDesign('general', undefined)).toBeNull();
  });

  it('keeps the current design when none is requested and it is still valid', () => {
    expect(resolveDesign('wedding', undefined, 'classic')).toBe('classic');
    expect(resolveDesign('wedding', undefined, 'rustic')).toBe('rustic');
  });

  it('falls back to the default when the current design is not valid for the type', () => {
    expect(resolveDesign('xv_birth', undefined, 'rustic')).toBe('classic');
    expect(resolveDesign('general', undefined, 'classic')).toBeNull();
  });

  it('returns null for an unknown event type with no design requested', () => {
    expect(resolveDesign('unknown', undefined)).toBeNull();
  });
});

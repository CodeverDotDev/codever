import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { ReadingLayoutService } from './reading-layout.service';

describe('ReadingLayoutService', () => {
  it('starts in normal layout and follows setWide', () => {
    const service = TestBed.inject(ReadingLayoutService);
    expect(service.wide()).toBe(false);

    service.setWide(true);
    expect(service.wide()).toBe(true);

    service.setWide(false);
    expect(service.wide()).toBe(false);
  });
});

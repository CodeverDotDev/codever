import { describe, expect, it } from 'vitest';
import { fitZoom } from './fit-zoom';

describe('fitZoom', () => {
  it('scales the zoom by the width ratio, rounded to 10%', () => {
    expect(fitZoom(100, 1000, 1480, 150)).toBe(150);
    expect(fitZoom(100, 1000, 1800, 200)).toBe(180);
    expect(fitZoom(100, 1000, 1340, 150)).toBe(130);
  });

  it('caps the zoom', () => {
    expect(fitZoom(120, 1000, 1500, 150)).toBe(150);
    expect(fitZoom(100, 1000, 3500, 200)).toBe(200);
  });

  it('never lowers the zoom', () => {
    expect(fitZoom(170, 1000, 1500, 150)).toBe(170);
    expect(fitZoom(100, 1000, 1020, 150)).toBe(100);
  });

  it('keeps the zoom when the width did not grow or is unknown', () => {
    expect(fitZoom(110, 1000, 900, 150)).toBe(110);
    expect(fitZoom(110, 0, 1500, 150)).toBe(110);
    expect(fitZoom(110, 1000, 1000, 150)).toBe(110);
  });
});

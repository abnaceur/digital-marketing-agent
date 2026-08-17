import { describe, expect, it } from 'vitest';
import { parseVideoSidecar } from '../../packages/media/src/sidecar.js';

describe('video sidecars', () => {
  it('parses editorial instructions and exclusions', () => {
    const sidecar = parseVideoSidecar(`Purpose:
Promote 1122 Common Core

Priority:
High

Platforms:
Instagram
LinkedIn

Important section:
Around minute 8

Do not use:
00:00-00:40

CTA:
Learn more about 1122`);
    expect(sidecar.purpose).toBe('Promote 1122 Common Core');
    expect(sidecar.platforms).toEqual(['INSTAGRAM', 'LINKEDIN']);
    expect(sidecar.doNotUse).toEqual(['00:00-00:40']);
    expect(sidecar.callToAction).toBe('Learn more about 1122');
  });
});

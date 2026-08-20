import { describe, expect, it } from 'vitest';
import { CampaignValidationError, validateCampaignValues } from '../../apps/api/src/campaigns.js';

const valid = {
  name: 'Builder judgment',
  objective: 'Show what strong evaluation looks like after code generation.',
  priority: 'HIGH',
  startsAt: '2026-08-20T08:00:00.000Z',
  endsAt: '2026-09-20T08:00:00.000Z',
  audience: ['Builders', 'Educators'],
  callToAction: 'Review the program',
  postsPerDay: 3,
  postingTimes: ['09:00', '13:00', '18:00'],
  status: 'DRAFT',
};

describe('campaign validation', () => {
  it('normalizes a complete campaign payload', () => {
    expect(validateCampaignValues(valid)).toMatchObject({
      name: 'Builder judgment',
      priority: 'HIGH',
      status: 'DRAFT',
      audience: ['Builders', 'Educators'],
      postsPerDay: 3,
      postingTimes: ['09:00', '13:00', '18:00'],
    });
  });

  it('merges partial edits with the stored campaign', () => {
    const current = validateCampaignValues(valid);
    const edited = validateCampaignValues(
      { name: 'Builder judgment in practice', status: 'active' },
      current,
    );
    expect(edited).toMatchObject({
      name: 'Builder judgment in practice',
      status: 'ACTIVE',
      priority: 'HIGH',
    });
    expect(edited.endsAt).toEqual(current.endsAt);
  });

  it('rejects invalid dates, empty fields, duplicates, and unsupported states', () => {
    expect(() => validateCampaignValues({ ...valid, endsAt: valid.startsAt })).toThrow(
      /after its start/,
    );
    expect(() => validateCampaignValues({ ...valid, name: ' ' })).toThrow(CampaignValidationError);
    expect(() => validateCampaignValues({ ...valid, audience: ['Builders', 'builders'] })).toThrow(
      /duplicated/,
    );
    expect(() => validateCampaignValues({ ...valid, status: 'DELETED' })).toThrow(/invalid/);
  });

  it('requires one unique chronological time for every daily post', () => {
    expect(() =>
      validateCampaignValues({ ...valid, postsPerDay: 2, postingTimes: ['09:00'] }),
    ).toThrow(/exactly 2/);
    expect(() =>
      validateCampaignValues({ ...valid, postsPerDay: 2, postingTimes: ['13:00', '09:00'] }),
    ).toThrow(/chronological/);
    expect(() =>
      validateCampaignValues({ ...valid, postsPerDay: 2, postingTimes: ['09:00', '09:00'] }),
    ).toThrow(/unique/);
    expect(() => validateCampaignValues({ ...valid, postsPerDay: 9, postingTimes: [] })).toThrow(
      /between 1 and 8/,
    );
  });
});

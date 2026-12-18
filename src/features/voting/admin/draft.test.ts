import { describe, expect, it } from 'vitest';
import { preparePollDraft, type PollDraft } from './draft';

const draft: PollDraft = {
  title: '  Pemilihan jadwal kerja bakti  ',
  description: '  **Pilih jadwal.**  ',
  type: 'multiple_choice',
  options: [' Sabtu ', ' Minggu '],
  maxChoices: '2',
  audience: 'rts',
  rtIds: ['rt-3'],
  quorum: '50',
  opensAt: '2026-12-12T16:30',
  closesAt: '2026-12-12T18:00',
  visibility: 'after_close',
  autoOpen: false,
  meeting: 'meeting-1',
};

const now = Date.parse('2026-12-12T10:00:00Z');
const zone = 'Asia/Jakarta';

describe('preparePollDraft', () => {
  it('converts the estate schedule to UTC and preserves the selected audience and options', () => {
    expect(preparePollDraft('poll-id', draft, zone, now)).toEqual({
      p_id: 'poll-id',
      p_title: 'Pemilihan jadwal kerja bakti',
      p_description: '**Pilih jadwal.**',
      p_type: 'multiple_choice',
      p_options: ['Sabtu', 'Minggu'],
      p_max_choices: 2,
      p_audience_rt_ids: ['rt-3'],
      p_quorum_percent: 50,
      p_opens_at: '2026-12-12T09:30:00.000Z',
      p_closes_at: '2026-12-12T11:00:00.000Z',
      p_results_visibility: 'after_close',
      p_auto_open: false,
      p_event_id: 'meeting-1',
    });
  });

  it('prevents empty RT selection from becoming an estate-wide vote', () => {
    expect(() => preparePollDraft('poll-id', { ...draft, rtIds: [] }, zone, now)).toThrow(
      'audience_required',
    );
  });

  it.each([
    [{ options: ['Sabtu', ' sabtu '] }, 'options_invalid'],
    [{ maxChoices: '3' }, 'maximum_invalid'],
    [{ quorum: '' }, 'quorum_invalid'],
    [{ opensAt: '' }, 'opens_required'],
    [{ closesAt: '' }, 'closes_required'],
    [{ closesAt: '2026-12-12T17:00' }, 'schedule_invalid'],
  ])('rejects invalid draft values %o', (patch, error) => {
    expect(() => preparePollDraft('poll-id', { ...draft, ...patch }, zone, now)).toThrow(error);
  });

  it('clears stale RT IDs when the audience changes to all homes', () => {
    expect(
      preparePollDraft('poll-id', { ...draft, audience: 'all' }, zone, now).p_audience_rt_ids,
    ).toEqual([]);
  });
});

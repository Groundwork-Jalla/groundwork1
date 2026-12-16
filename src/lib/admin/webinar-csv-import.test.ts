import { describe, expect, it } from 'vitest';
import { WEBINAR_REMINDER_SLOTS } from '../email/webinar-reminder-html';
import { parseWebinarRegistrationsCsv, summarizeWebinarDeliveries } from './webinar-csv-import';

describe('parseWebinarRegistrationsCsv', () => {
  it('parses Google Forms headers, handles invalid custom email fallback, and merges duplicates', () => {
    const csv = [
      'Timestamp,Email Address,What is your preferred language for the webinar?,What is your full name?,What is your email address?,Which city or location are you joining us from?,What is your WhatsApp number?',
      '2026/12/15 8:10:00 PM,yuhglenn@gmail.com,English,Yuh Glenn,yuhglenn@gmail.com,"Douala, Cameroon",+237 670 112 233',
      '2026/12/15 8:15:00 PM,romarimakouho35@gmail.com,French,Romari Makouho,Yaounde,Yaounde,+237 699 001 122',
      '2026/12/15 8:20:00 PM,romarimakouho35@gmail.com,Français,Romari Makouho,romarimakouho35@gmail.com,Yaounde Cameroon,+237 699 001 122',
      '2026/12/15 8:25:00 PM,,English,Missing Email,not-an-email,Limbe,',
    ].join('\r\n');

    const res = parseWebinarRegistrationsCsv(csv);
    expect(res.duplicatesCollapsed).toBe(1);
    expect(res.skippedInvalid).toBe(1);
    expect(res.rows).toHaveLength(2);

    expect(res.rows[0]).toEqual({
      email: 'yuhglenn@gmail.com',
      fullName: 'Yuh Glenn',
      preferredLang: 'en',
      whatsappPhone: '+237 670 112 233',
      city: 'Douala, Cameroon',
      specialty: null,
    });
    expect(res.rows[1]).toEqual({
      email: 'romarimakouho35@gmail.com',
      fullName: 'Romari Makouho',
      preferredLang: 'fr',
      whatsappPhone: '+237 699 001 122',
      city: 'Yaounde Cameroon',
      specialty: null,
    });
  });

  it('summarizes automated reminder deliveries per campaign day with registered/unregistered counts', () => {
    const summary = summarizeWebinarDeliveries(
      WEBINAR_REMINDER_SLOTS,
      [
        {
          id: '1',
          campaign_day: '2026-12-16',
          audience: 'registered',
          email: 'ruthailzij@gmail.com',
          lang: 'en',
          provider_message_id: 'msg_1',
          sent_at: '2026-12-16T08:00:38Z',
        },
        {
          id: '2',
          campaign_day: '2026-12-16',
          audience: 'unregistered',
          email: 'ruth@tryjalla.com',
          lang: 'en',
          provider_message_id: 'msg_2',
          sent_at: '2026-12-16T08:10:33Z',
        },
      ],
      new Date('2026-12-16T10:00:00Z'),
    );

    const dec14 = summary.find(s => s.day === '2026-12-14');
    const dec16 = summary.find(s => s.day === '2026-12-16');
    const dec18 = summary.find(s => s.day === '2026-12-18');
    expect(dec14?.status).toBe('past_empty');
    expect(dec16).toMatchObject({ registered: 1, unregistered: 1, total: 2, status: 'sent', lastSentAt: '2026-12-16T08:10:33Z' });
    expect(dec18?.status).toBe('scheduled');
  });
});

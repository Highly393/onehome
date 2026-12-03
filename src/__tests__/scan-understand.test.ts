import { classify, findAmounts, mainAmount, understand } from '@/features/scan/understand';

// Thursday 3 December 2026, 10am.
const REF = new Date(2026, 11, 3, 10, 0, 0);

describe('classify', () => {
  it('spots the common family documents', () => {
    expect(classify('Dear Parents, Year 4 class trip to the museum')).toBe('school');
    expect(classify('Your appointment at Mediclinic with Dr Khan')).toBe('appointment');
    expect(classify('DEWA bill. Amount due AED 450. Pay by 20/12/2026')).toBe('bill');
    expect(classify('You are invited to Layla’s 7th birthday party! RSVP')).toBe('invitation');
    expect(classify('Thank you for shopping. Subtotal 40.00 VAT paid')).toBe('receipt');
    expect(classify('Flight EK 001 departure gate B12 boarding 14:05')).toBe('travel');
    expect(classify('Lorem ipsum dolor sit amet')).toBe('letter');
  });
});

describe('findAmounts', () => {
  it('reads currency before or after the number', () => {
    const a = findAmounts('Trip cost AED 50. Lunch 12.50 AED. Book £7.99 and $1,200');
    expect(a.map((x) => [x.currency, x.value])).toEqual([
      ['AED', 50],
      ['AED', 12.5],
      ['GBP', 7.99],
      ['USD', 1200],
    ]);
    expect(mainAmount(a)?.value).toBe(1200);
  });
});

describe('understand', () => {
  it('turns a school letter into an event and a to-do', () => {
    const u = understand(
      [
        'Greenfield Primary School',
        'Re: Year 4 Science Museum Trip',
        'Dear Parents,',
        'Year 4 will visit the Science Museum on Thursday 17 December 2026 at 9am.',
        'Please sign and return the consent slip with AED 50 by Monday 14 December.',
      ],
      REF,
    );
    expect(u.kind).toBe('school');
    expect(u.title).toBe('Year 4 Science Museum Trip');
    const event = u.suggestions.find((s) => s.type === 'event')!;
    expect(event.start.getDate()).toBe(17);
    expect(event.start.getHours()).toBe(9);
    expect(event.allDay).toBe(false);
    expect(event.title).toMatch(/Science Museum/);
    const task = u.suggestions.find((s) => s.type === 'task')!;
    expect(task.start.getDate()).toBe(14);
    expect(task.allDay).toBe(true);
    expect(u.summary).toMatch(/school letter/);
    expect(u.summary).toMatch(/AED 50/);
  });

  it('makes a bill into a payment to-do with the total', () => {
    const u = understand(['DEWA', 'Electricity bill', 'Statement date 01/12/2026', 'Amount due AED 450.75', 'Please pay by 20/12/2026'], REF);
    expect(u.kind).toBe('bill');
    expect(u.suggestions).toHaveLength(1);
    expect(u.suggestions[0]!.type).toBe('task');
    expect(u.suggestions[0]!.title).toBe('Pay Electricity bill: AED 450.75');
    expect(u.suggestions[0]!.start.getMonth()).toBe(11);
    expect(u.suggestions[0]!.start.getDate()).toBe(20);
  });

  it('reads day-first dates by default and month-first for US English', () => {
    const gb = understand(['Parents evening 05/01/2027 6pm'], REF);
    expect(gb.suggestions[0]!.start.getMonth()).toBe(0);
    expect(gb.suggestions[0]!.start.getDate()).toBe(5);
    const us = understand(['Parents evening 05/01/2027 6pm'], REF, 'en-US');
    expect(us.suggestions[0]!.start.getMonth()).toBe(4);
  });

  it('uses the line above when a date stands on its own', () => {
    const u = understand(['You’re invited!', 'Layla’s 7th Birthday Party', 'Saturday 19 December, 4pm', 'RSVP to Sara 050 123 4567'], REF);
    expect(u.kind).toBe('invitation');
    expect(u.suggestions[0]!.title).toBe('Layla’s 7th Birthday Party');
    expect(u.suggestions[0]!.start.getHours()).toBe(16);
    expect(u.phones).toEqual(['050 123 4567']);
  });

  it('ignores past dates, bare times and receipt dates', () => {
    expect(understand(['Meeting was on 1 March 2025', 'Open 9am to 5pm'], REF).suggestions).toHaveLength(0);
    const r = understand(['Carrefour', 'Receipt', '02/12/2026 18:44', 'Subtotal 40.00', 'Total AED 42.00'], REF);
    expect(r.kind).toBe('receipt');
    expect(r.suggestions).toHaveLength(0);
    expect(r.summary).toMatch(/Total AED 42/);
  });

  it('does not repeat the same date twice', () => {
    const u = understand(['Sports Day', 'Sports day is on 10 December.', 'Remember: 10 December, wear PE kit.'], REF);
    expect(u.suggestions.filter((s) => s.type === 'event')).toHaveLength(1);
  });

  it('says so when it finds nothing', () => {
    const u = understand(['Just a note to say thank you for the flowers.'], REF);
    expect(u.suggestions).toHaveLength(0);
    expect(u.summary).toMatch(/No upcoming dates/);
  });
});

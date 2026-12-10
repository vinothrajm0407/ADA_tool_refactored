import { describe, it, expect } from 'vitest';
import { dayScheduleToCron, cronToDaySchedule } from './scheduleDays';

describe('day schedules as cron', () => {
  it('round-trips every weekday and date at early, midday and late times', () => {
    for (const time of ['00:15', '02:00', '12:30', '21:55', '23:45']) {
      for (let day = 0; day < 7; day++) {
        expect(cronToDaySchedule(dayScheduleToCron('weekly', day, time))).toEqual({ freq: 'weekly', day, time });
      }
      for (let day = 1; day <= 28; day++) {
        expect(cronToDaySchedule(dayScheduleToCron('monthly', day, time))).toEqual({ freq: 'monthly', day, time });
      }
    }
  });

  it('leaves other cron lines alone', () => {
    expect(cronToDaySchedule('*/15 * * * *')).toBeNull();
    expect(cronToDaySchedule('0 9 1 * 1')).toBeNull();
  });
});

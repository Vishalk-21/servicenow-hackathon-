import {describe, expect, it} from 'vitest';
import {rankServices} from './routing';

describe('student routing', () => {
  it('returns a service for both of Rahul’s concerns', () => {
    const results = rankServices(['financial_support', 'academic_support'], 'Online');
    expect(results.map(result => result.id)).toEqual(['academic', 'financial']);
  });

  it('keeps qualified counselling ahead of interim peer support', () => {
    const results = rankServices(['mental_wellbeing'], 'No preference');
    expect(results.map(result => result.id)).toEqual(['wellbeing', 'peer']);
  });

  it('returns no suggestions before concerns are selected', () => {
    expect(rankServices([], 'In person')).toEqual([]);
  });
});

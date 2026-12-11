import {departments} from './data';
import type {Department, Intent} from './data';

function rankingScore(department: Department, preference: string) {
  const days = department.wait === 'Tomorrow' ? 1 : Number.parseInt(department.wait, 10);
  const availability = Number.isFinite(days) ? Math.max(0, 100 - days * 4) : 0;
  const match = preference === 'No preference' || department.modes.includes(preference) ? 100 : 40;
  return 60 + 0.25 * availability + 0.15 * match;
}

export function rankServices(concerns: Intent[], preference: string) {
  return departments
    .filter(department => department.intents.some(intent => concerns.includes(intent)))
    .filter(department => department.id !== 'peer' || concerns.includes('mental_wellbeing'))
    .sort((a, b) => Number(a.id === 'peer') - Number(b.id === 'peer')
      || rankingScore(b, preference) - rankingScore(a, preference));
}

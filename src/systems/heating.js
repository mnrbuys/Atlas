import { DAYS_PER_MONTH, MONTHS, MONTHS_PER_YEAR } from './Calendar.js';

export const FIREWOOD = 'Firewood';
export const HEAT_PER_FIREWOOD = 12;
export const STARTER_HEAT = 24 * HEAT_PER_FIREWOOD;
export const COLD_LIMIT = 21;

export function heatingDemand(day) {
  const month = Math.floor(Math.max(0, day) / DAYS_PER_MONTH) % MONTHS_PER_YEAR;
  const season = MONTHS[month].season;
  return season === 'winter' ? 6 : season === 'summer' ? 1 : 2;
}

// One hearth per occupied home; unhoused residents share a campfire.
// Give scarce fuel to the coldest households first, regardless of site order.
export function heatHouseholds(village, day) {
  const demand = heatingDemand(day);
  const households = new Map();
  for (const resident of village.residents) {
    const key = resident.home ?? null;
    if (!households.has(key)) households.set(key, []);
    households.get(key).push(resident);
  }
  const cold = residents => Math.max(...residents.map(p => p.coldDays ?? 0));
  let reserve = village.heatReserve ?? STARTER_HEAT;
  let unheated = 0;
  const exposed = [];
  for (const residents of [...households.values()].sort((a,b) => cold(b)-cold(a))) {
    if (reserve < demand) {
      const source = village.sites.find(b => !b.construction && !b.npcTown && (b.inventory?.output?.[FIREWOOD] ?? 0) >= 1);
      if (source) {
        source.inventory.output[FIREWOOD]--;
        reserve += HEAT_PER_FIREWOOD;
      }
    }
    const heated = reserve >= demand;
    if (heated) reserve -= demand;
    else unheated++;
    for (const p of residents) {
      const previous = p.coldDays ?? 0;
      p.coldDays = heated ? Math.max(0, previous-2) : demand === 6 ? previous+1 : Math.max(0, previous-1);
      if (p.coldDays >= COLD_LIMIT) exposed.push(p);
    }
  }
  village.heatReserve = reserve;
  if (unheated && demand === 6 && (!village.unheatedHearths || day % 7 === 0)) {
    village.note(`${unheated} ${unheated === 1 ? 'hearth needs' : 'hearths need'} firewood. Prolonged cold can be fatal.`);
  }
  village.unheatedHearths = unheated;
  return exposed;
}

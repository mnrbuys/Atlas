import { clamp, fade, mix } from "../math.js";

export const DAYS_PER_MONTH = 30;
export const MONTHS_PER_YEAR = 12;
export const FIRST_YEAR = 1066;
export const TIME_SPEEDS = Object.freeze([0, 1, 3, 10]);
const SECONDS_PER_DAY_AT_NORMAL_SPEED = 3;

export const MONTHS = Object.freeze([
  ["January", "Mid Winter", "winter", "mid"],
  ["February", "Late Winter", "winter", "late"],
  ["March", "Early Spring", "spring", "early"],
  ["April", "Mid Spring", "spring", "mid"],
  ["May", "Late Spring", "spring", "late"],
  ["June", "Early Summer", "summer", "early"],
  ["July", "Mid Summer", "summer", "mid"],
  ["August", "Late Summer", "summer", "late"],
  ["September", "Early Autumn", "autumn", "early"],
  ["October", "Mid Autumn", "autumn", "mid"],
  ["November", "Late Autumn", "autumn", "late"],
  ["December", "Early Winter", "winter", "early"],
].map(([name, stage, season, phase]) => Object.freeze({name, stage, season, phase})));

export function seasonIntensity(month, fraction) {
  const {phase} = MONTHS[month - 1];
  const progress = clamp(fraction, 0, 1);
  if (phase === "early") return mix(.1, .4, fade(progress));
  if (phase === "late") return mix(.4, .1, fade(progress));
  // The middle of the season stays at peak, with shoulders joining the adjacent months.
  return mix(.4, 1, fade(clamp(Math.min(progress, 1 - progress) / .19, 0, 1)));
}

export class Calendar {
  #tick;
  #speed = 1;

  constructor({year = FIRST_YEAR, month = 1, day = 1, speed = 1} = {}) {
    const integer = (value, low, high) => Number.isFinite(value) ? clamp(Math.floor(value), low, high) : low;
    const years = integer(year, FIRST_YEAR, 9999) - FIRST_YEAR;
    const months = integer(month, 1, MONTHS_PER_YEAR) - 1;
    const days = integer(day, 1, DAYS_PER_MONTH) - 1;
    this.#tick = (years * MONTHS_PER_YEAR + months) * DAYS_PER_MONTH + days;
    this.setSpeed(speed);
  }

  // Elapsed simulation days, including the fraction since the last midnight.
  get tick() { return this.#tick; }
  get day() { return Math.floor(this.#tick % DAYS_PER_MONTH) + 1; }
  get month() { return Math.floor(this.#tick / DAYS_PER_MONTH) % MONTHS_PER_YEAR + 1; }
  get year() { return FIRST_YEAR + Math.floor(this.#tick / (DAYS_PER_MONTH * MONTHS_PER_YEAR)); }
  get speed() { return this.#speed; }
  get monthProgress() { return (this.#tick % DAYS_PER_MONTH) / DAYS_PER_MONTH; }
  get period() { return MONTHS[this.month - 1]; }
  get seasonIntensity() { return seasonIntensity(this.month, this.monthProgress); }

  setSpeed(speed) {
    if (TIME_SPEEDS.includes(speed)) this.#speed = speed;
  }

  // Loading a saved game resumes the clock exactly where it stopped.
  restore(tick, speed = this.#speed) {
    if (Number.isFinite(tick) && tick >= 0) this.#tick = tick;
    this.setSpeed(speed);
  }

  advance(seconds) {
    if (Number.isFinite(seconds) && seconds > 0) this.#tick += seconds * this.#speed / SECONDS_PER_DAY_AT_NORMAL_SPEED;
  }
}

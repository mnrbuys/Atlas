import { TERRAIN_TILE_SPAN } from "../config.js";
import { clamp, fade, hash, mix } from "../math.js";
import { geoToTile } from "../world/britain.js";

export const CONDITIONS = Object.freeze({
  clear: { icon: "☀️", label: "Clear Skies" },
  shower: { icon: "🌦️", label: "Passing Showers" },
  rain: { icon: "🌧️", label: "Overcast & Rain" },
  snow: { icon: "❄️", label: "Snow Flurries" },
  storm: { icon: "⛈️", label: "Thunderstorms" },
});

const WEST_TO_EAST = [.97437, .22495];
const BELTS = [[-1.42, 51.12], [-3.48, 52.62], [-3.57, 54.45], [-5.20, 56.85]].map(
  ([lon, lat]) => geoToTile(lon, lat)
);
const SKY_SHADE = "42,49,61";
const CLEAR = Object.freeze({type: "clear", strength: 0});

function climate(month) {
  if (month >= 10 || month <= 2) return {slots: 4, radius: [55, 70], velocity: [3, 4.9], days: [49, 86]};
  if (month <= 5) return {slots: 3, radius: [40, 55], velocity: [6.6, 9.2], days: [25, 46]};
  if (month === 9) return {slots: 3, radius: [45, 60], velocity: [4.4, 6], days: [41, 62]};
  return {slots: 2, radius: [40, 56], velocity: [4.1, 6.6], days: [37, 60]};
}

function conditionAt(month, chance, phase) {
  if (month >= 10 || month <= 2) {
    if (chance >= .87) return "clear";
    if ((month === 12 || month === 1) && chance < .63) return "snow";
    return "rain";
  }
  if (month <= 5) return chance < (month === 4 ? .78 : .66) && phase < .75 ? "shower" : "clear";
  if (month === 9) return chance < .48 ? "shower" : "clear";
  return chance < .13 && phase > .29 && phase < .63 ? "storm" : "clear";
}

export class Weather {
  constructor(seed = 1066) {
    this.seed = seed;
    this.fronts = [];
  }

  spawn(id, cycle, tick, profile, initial) {
    const roll = salt => hash(id + this.seed, cycle, salt);
    const extent = roll(51);
    const pace = roll(69);
    const radius = mix(...profile.radius, extent);
    const duration = mix(...profile.days, roll(83));
    const [east, south] = BELTS[id];
    const shift = initial ? (roll(71) - .5) * 45 : radius * 1.45 + roll(71) * 71;
    return {
      id, cycle, radius, extent, pace, duration, born: tick, sampledAt: tick, travel: 0,
      startU: east - shift * WEST_TO_EAST[0] * TERRAIN_TILE_SPAN,
      startV: south + ((roll(63) - .5) * 33 - shift * WEST_TO_EAST[1]) * TERRAIN_TILE_SPAN,
      chance: roll(89), initial,
    };
  }

  update(tick, month) {
    if (tick === this.tick && month === this.month) return;
    this.tick = tick;
    this.month = month;
    const profile = climate(month);
    this.fronts.length = profile.slots;
    for (let id = 0; id < profile.slots; id++) {
      let front = this.fronts[id];
      if (!front || tick < front.born) {
        front = this.spawn(id, Math.floor(tick / 30), tick, profile, true);
      }
      while (tick >= front.born + front.duration) {
        front = this.spawn(id, front.cycle + 1, front.born + front.duration, profile, false);
      }
      const age = tick - front.born;
      const elapsed = tick - front.sampledAt;
      front.sampledAt = tick;
      front.travel += elapsed * mix(...profile.velocity, front.pace);
      front.radius = mix(front.radius, mix(...profile.radius, front.extent), 1 - Math.exp(-elapsed * .26));
      const phase = age / front.duration;
      front.u = front.startU + front.travel * WEST_TO_EAST[0] * TERRAIN_TILE_SPAN;
      front.v = front.startV + front.travel * WEST_TO_EAST[1] * TERRAIN_TILE_SPAN;
      front.type = conditionAt(month, front.chance, phase);
      front.activity = (front.initial ? 1 : fade(clamp(phase / .12, 0, 1)))
        * fade(clamp((1 - phase) / .18, 0, 1));
      this.fronts[id] = front;
    }
  }

  sample(u, v) {
    let type = "clear";
    let strength = 0;
    for (const front of this.fronts) {
      if (front.type === "clear") continue;
      const distance = Math.hypot(u - front.u, v - front.v) / (front.radius * TERRAIN_TILE_SPAN);
      if (distance >= 1) continue;
      const amount = fade(clamp((1 - distance) / .32, 0, 1)) * front.activity
        * (front.type === "shower" ? .65 : 1);
      if (amount > strength) {
        type = front.type;
        strength = amount;
      }
    }
    return strength > .005 ? {type, strength} : CLEAR;
  }
}

export function makeWeatherEffects(container) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  container.appendChild(canvas);
  const context = canvas.getContext("2d");
  let width = 0, height = 0, ratio = 1;
  let time = 0, alpha = 0, type = "clear";
  let lastPaint = -Infinity;
  let dirty = true;
  const seeds = Array.from({length: 310}, (_, i) => [
    hash(i, 1, 788), hash(i, 1, 789), hash(i, 1, 790), hash(i, 1, 791),
  ]);
  const wrap = (value, span) => ((value % span) + span) % span;

  return {
    resize(w, h) {
      width = w;
      height = h;
      ratio = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.ceil(width * ratio);
      canvas.height = Math.ceil(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      dirty = true;
    },
    draw(local, now, dt, motion) {
      const strength = local.strength;
      const next = motion ? mix(alpha, strength, 1 - Math.exp(-dt * 5)) : strength;
      const running = motion && (strength > 0 || alpha > .003);
      if (running) time += dt;
      dirty ||= Math.abs(next - alpha) > .001 || local.type !== type && strength > 0;
      alpha = Math.abs(next - strength) < .003 ? strength : next;
      if (strength > 0) type = local.type;
      if ((!dirty && !running) || now - lastPaint < 32) return;
      lastPaint = now;
      dirty = false;
      context.clearRect(0, 0, width, height);
      if (alpha <= .004) {
        type = "clear";
        return;
      }
      const shade = context.createRadialGradient(width * .5, height * .44, 0,
        width * .5, height * .44, Math.hypot(width, height) * .61);
      shade.addColorStop(0, "rgba(" + SKY_SHADE + "," + alpha * .45 + ")");
      shade.addColorStop(1, "rgba(" + SKY_SHADE + "," + alpha * .32 + ")");
      context.fillStyle = shade;
      context.fillRect(0, 0, width, height);
      const snow = type === "snow";
      const count = Math.min(seeds.length, Math.floor(width * height / (snow ? 4600 : 3400) * alpha));
      for (let i = 0; i < count; i++) {
        const [sx, sy, weight, variation] = seeds[i];
        const fall = snow ? 20 + weight * 36 : 490 + weight * 330;
        const wind = snow ? 8 + weight * 19 : 85 + weight * 68;
        const x = wrap(sx * width + time * wind + (snow ? Math.sin(time * .95 + sy * 13) * 12 : 0), width + 20) - 10;
        const y = wrap(sy * height + time * fall, height + 24) - 12;
        context.beginPath();
        if (snow) {
          context.fillStyle = "rgba(237,246,255," + (.39 + variation * .45) * alpha + ")";
          context.arc(x, y, .55 + weight * 1.57, 0, Math.PI * 2);
          context.fill();
        } else {
          const length = 8 + variation * 16;
          context.strokeStyle = "rgba(184,205,228," + (.15 + variation * .30) * alpha + ")";
          context.lineWidth = .65 + weight * .43;
          context.moveTo(x, y);
          context.lineTo(x + length * wind / fall, y + length);
          context.stroke();
        }
      }
    },
  };
}

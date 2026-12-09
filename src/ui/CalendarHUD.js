import { TIME_SPEEDS } from "../systems/Calendar.js";
import { CONDITIONS } from "../systems/Weather.js";

export function createCalendarHUD(container, calendar) {
  const date = container.querySelector("#calendar-date");
  const weather = container.querySelector("#calendar-weather");
  const icon = container.querySelector("#weather-icon");
  const controls = container.querySelector(".time-controls");
  const names = ["Pause", "Normal", "Fast", "Ultra"];
  const symbols = ["❚❚", "▸", "▸▸", "▸▸▸"];
  let dateText = "";
  let weatherType = "";
  let pressedSpeed;
  const buttons = TIME_SPEEDS.map((speed, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.speed = speed;
    button.setAttribute("aria-label", names[i] + ", " + speed + "×");
    button.title = names[i] + " (" + speed + "×)";
    const symbol = document.createElement("span");
    symbol.setAttribute("aria-hidden", "true");
    symbol.textContent = symbols[i];
    button.append(symbol);
    if (speed > 0) button.append(document.createTextNode(" " + speed + "×"));
    button.addEventListener("click", () => {
      calendar.setSpeed(speed);
      updateSpeed();
    });
    controls.append(button);
    return button;
  });

  function updateSpeed() {
    if (calendar.speed === pressedSpeed) return;
    pressedSpeed = calendar.speed;
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(TIME_SPEEDS[i] === pressedSpeed)));
  }

  return {
    update(local) {
      const {name, stage} = calendar.period;
      const next = "Year " + calendar.year + " — " + name + " (" + stage + ") · Day " + calendar.day;
      if (next !== dateText) {
        date.textContent = next;
        dateText = next;
      }
      if (weatherType !== local.type) {
        const condition = CONDITIONS[local.type];
        icon.textContent = condition.icon;
        weather.textContent = condition.label;
        weatherType = local.type;
      }
      updateSpeed();
    },
  };
}

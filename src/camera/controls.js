import { clamp } from "../math.js";

const movementKeys = new Set(["w", "a", "s", "d", "arrowup", "arrowleft", "arrowdown", "arrowright"]);

export function bindCameraControls(camera, map, { labels, resetCamera }, onMapClick) {
  const keys = new Set();
  const pointers = new Map();
  let pinch = null;
  let gestureMoved = false;

  document.addEventListener("wheel", event => {
    if (!map.contains(event.target) && !labels.contains(event.target)) return;
    event.preventDefault();
    const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? camera.height : 1);
    camera.aimZoom(camera.targetZoom * Math.exp(-clamp(pixels, -1200, 1200) * .0017), event.clientX, event.clientY);
  }, {passive: false});

  document.addEventListener("pointerdown", event => {
    const marker = event.pointerType === "touch" && labels.contains(event.target)
      ? event.target.closest("button")
      : null;
    if (!map.contains(event.target) && !marker) return;
    if ((event.pointerType === "mouse" && event.button !== 0) || pointers.size >= 2) return;
    if (pointers.size === 0) gestureMoved = false;
    (marker || map).setPointerCapture(event.pointerId);
    map.classList.add("grabbing");
    const point = {x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY};
    pointers.set(event.pointerId, point);
    camera.flyTo(camera.x, camera.y, camera.zoom);
    if (pointers.size === 2) {
      gestureMoved = true;
      const [a, b] = pointers.values();
      const [x, y] = camera.worldAt((a.x + b.x) / 2, (a.y + b.y) / 2);
      pinch = {x, y, zoom: camera.zoom, distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))};
    }
  });

  document.addEventListener("pointermove", event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const point = {...previous, x: event.clientX, y: event.clientY};
    pointers.set(event.pointerId, point);
    if (Math.hypot(point.x - point.startX, point.y - point.startY) > 5) gestureMoved = true;
    if (pinch) {
      const [a, b] = pointers.values();
      const zoom = pinch.zoom * Math.hypot(a.x - b.x, a.y - b.y) / pinch.distance;
      camera.pinchTo(zoom, (a.x + b.x) / 2, (a.y + b.y) / 2, pinch.x, pinch.y);
    } else {
      camera.pan(previous.x - point.x, previous.y - point.y);
    }
  });

  function endPointer(event) {
    if (!pointers.delete(event.pointerId)) return;
    pinch = null;
    if (!pointers.size) map.classList.remove("grabbing");
  }
  document.addEventListener("pointerup", event => {
    const point = pointers.get(event.pointerId);
    if(point && pointers.size===1 && !gestureMoved && map.contains(event.target)
      && Math.hypot(event.clientX-point.startX,event.clientY-point.startY)<=5) {
      onMapClick?.(event.clientX,event.clientY);
    }
    endPointer(event);
  });
  document.addEventListener("pointercancel", endPointer);
  document.addEventListener("lostpointercapture", endPointer);
  labels.addEventListener("click", event => {
    if (event.pointerType === "touch" && gestureMoved) event.stopPropagation();
  }, {capture: true});

  window.addEventListener("keydown", event => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key.toLowerCase();
    const target = event.target;
    const editing = target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(target.tagName);
    // Road tools leave focus on their surface radio buttons or placement selector.
    // Preserve camera movement in that mode, but never intercept actual text entry.
    const roadActive = map.classList.contains("placing-road");
    const roadOption = roadActive && (target.closest?.("#road-options") || target.closest?.("#road-toggle"));
    const textEntry = target.isContentEditable || target.tagName === "TEXTAREA" ||
      (target.tagName === "INPUT" && !["radio", "checkbox", "button"].includes(target.type));
    if (textEntry || (editing && !roadOption)) return;
    if (movementKeys.has(key)) {
      event.preventDefault();
      keys.add(key);
    } else if (key === "+" || key === "=" || key === "-") {
      event.preventDefault();
      camera.aimZoom(camera.targetZoom * (key === "-" ? 1 / 1.28 : 1.28));
    } else if (key === "r") {
      resetCamera();
    }
  });
  window.addEventListener("keyup", event => keys.delete(event.key.toLowerCase()));
  window.addEventListener("blur", () => keys.clear());

  return {
    step(dt) {
      if (keys.size) {
        const dx = Number(keys.has("d") || keys.has("arrowright")) - Number(keys.has("a") || keys.has("arrowleft"));
        const dy = Number(keys.has("s") || keys.has("arrowdown")) - Number(keys.has("w") || keys.has("arrowup"));
        const length = Math.hypot(dx, dy);
        if (length) {
          const distance = Math.min(dt, .05) * 525 / length;
          camera.pan(dx * distance, dy * distance);
        }
      }
      return camera.step(dt, pointers.size > 0);
    },
  };
}

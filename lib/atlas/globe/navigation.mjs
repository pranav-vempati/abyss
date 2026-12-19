// Pointer capture keeps a drag or pinch distinct from a tap, even if one
// finger leaves the globe or a gesture is interrupted by the browser.
export function navigation(el, { rotate, zoom, pick, inspect, leave, fit, focus }) {
  const pointers = new Map();
  let start,
    previous,
    dragging = false;
  const abort = new AbortController();
  function listen(name, handler) {
    el.addEventListener(name, handler, { signal: abort.signal, passive: false });
  }
  function local(e) {
    const rect = el.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }
  function gesture() {
    const [a, b] = pointers.values();
    if (!b) return a;
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span: Math.max(2, Math.hypot(a.x - b.x, a.y - b.y)) };
  }
  listen('pointerdown', (e) => {
    if (e.button !== 0) return;
    el.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, local(e));
    previous = gesture();
    if (pointers.size === 1) {
      start = previous;
      dragging = false;
    } else {
      dragging = true;
      leave();
    }
  });
  listen('pointermove', (e) => {
    const point = local(e);
    if (!pointers.has(e.pointerId)) {
      if (!pointers.size && e.pointerType !== 'touch') inspect(point);
      return;
    }
    pointers.set(e.pointerId, point);
    const p = gesture();
    if (!dragging && Math.hypot(p.x - start.x, p.y - start.y) < 5) return;
    dragging = true;
    el.classList.add('grabbing');
    leave();
    if (previous.span && p.span) zoom(Math.log2(p.span / previous.span), p);
    rotate(previous.x - p.x, p.y - previous.y);
    previous = p;
  });
  function release(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (e.type === 'pointerup' && !dragging && !pointers.size) {
      const p = local(e);
      if (Math.hypot(p.x - start.x, p.y - start.y) < 5) pick(p);
    }
    if (!pointers.size) el.classList.remove('grabbing');
    else previous = gesture();
  }
  listen('pointerup', release);
  listen('pointercancel', release);
  listen('lostpointercapture', release);
  listen('pointerleave', leave);
  listen('wheel', (e) => {
    if (e.ctrlKey || el === document.activeElement || e.shiftKey) {
      e.preventDefault();
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
      zoom(Math.max(-1, Math.min(1, -delta / (e.ctrlKey ? 120 : 360))), local(e));
    }
  });
  listen('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const step = e.shiftKey ? 90 : 24;
    const action = {
      ArrowLeft: () => rotate(-step, 0),
      ArrowRight: () => rotate(step, 0),
      ArrowUp: () => rotate(0, step),
      ArrowDown: () => rotate(0, -step),
      '+': () => zoom(1),
      '=': () => zoom(1),
      '-': () => zoom(-1),
      Home: fit,
      f: focus,
      Enter: () => pick({ x: el.clientWidth / 2, y: el.clientHeight / 2 }),
    };
    if (Object.hasOwn(action, e.key)) {
      e.preventDefault();
      action[e.key]();
    }
  });
  return () => abort.abort();
}

const corners = {nw: [-1, -1], ne: [1, -1], sw: [-1, 1], se: [1, 1]};
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const MAX_WIDTH = 4096;
const selectedImages = new WeakMap();

function selectTouchImage(doc, host, disarm) {
  if (!selectedImages.has(doc)) {
    doc.addEventListener("pointerdown", event => {
      const active = selectedImages.get(doc);
      if (!active || active.host.contains(event.target)) return;
      active.disarm();
      selectedImages.set(doc, null);
    }, true);
    selectedImages.set(doc, null);
  }
  selectedImages.set(doc, {host, disarm});
}
const widthValue = input => /^\d{1,4}$/.test(String(input)) ? clamp(Number(input), 0, MAX_WIDTH) : 0;
const turnValue = input => /^[0-3]$/.test(String(input)) ? Number(input) : 0;

export function imageLayout(width, turns) {
  return {width: widthValue(width), turns: turnValue(turns)};
}

export function imageLayoutSuffix(width, turns) {
  const layout = imageLayout(width, turns);
  return layout.width || layout.turns ? ` <!--mm-image:${layout.width}:${layout.turns}-->` : "";
}

export function createNoteImage(image, slot, {editable, edit, change, label = text => text}) {
  const doc = image.ownerDocument;
  const host = doc.createElement("div");
  host.className = "mm-note-image";
  const surface = doc.createElement("button");
  surface.type = "button";
  surface.className = "mm-image-surface embedded-image";
  surface.setAttribute("aria-label", label("Open image editor") + ": " + image.alt);
  surface.append(image);
  host.append(surface);
  let layout = imageLayout(slot.dataset.imgWidth, slot.dataset.imgTurns);
  let drag = null, tap = null, touch = false;
  const ratio = () => {
    const natural = image.naturalWidth / image.naturalHeight;
    return (layout.turns % 2 ? 1 / natural : natural) || 1;
  };
  const refresh = () => {
    if (!image.naturalWidth) return;
    const aspect = ratio();
    const initialWidth = Math.min(layout.turns % 2 ? image.naturalHeight : image.naturalWidth, 640);
    host.style.setProperty("--mm-image-width", layout.width ? `${layout.width}px` : `min(${initialWidth}px, ${Math.round(aspect * 52)}dvh)`);
    host.style.aspectRatio = String(aspect);
    image.style.width = layout.turns % 2 ? `${100 / aspect}%` : "100%";
    image.style.height = layout.turns % 2 ? `${100 * aspect}%` : "100%";
    image.style.transform = `translate(-50%, -50%) rotate(${layout.turns * 90}deg)`;
    host.classList.add("image-ready");
  };
  const commit = () => {
    slot.dataset.imgWidth = String(layout.width);
    slot.dataset.imgTurns = String(layout.turns);
    change();
  };
  const open = () => { tap = null; edit(); };
  const disarm = () => { host.classList.remove("image-selected"); tap = null; };
  surface.addEventListener("pointerdown", event => {
    touch = event.pointerType === "touch" || event.pointerType === "pen";
    if (touch) selectTouchImage(doc, host, disarm);
  });
  surface.addEventListener("click", event => {
    if (event.detail === 0 || !editable || !image.naturalWidth) { open(); return; }
    if (!touch) return;
    const now = performance.now();
    if (tap && now - tap.time < 420 && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < 30) open();
    else {
      tap = {time: now, x: event.clientX, y: event.clientY};
      host.classList.add("image-selected");
    }
  });
  surface.addEventListener("dblclick", event => {
    event.preventDefault();
    if (!touch && editable) open();
  });
  image.addEventListener("load", refresh);
  image.addEventListener("error", () => {
    host.classList.remove("image-ready");
    surface.classList.add("image-unavailable");
    openFallbackLabel.textContent = image.alt + " · " + label("Open image");
  });
  const openFallbackLabel = doc.createElement("span");
  openFallbackLabel.textContent = image.alt;
  surface.append(openFallbackLabel);
  if (image.complete) refresh();
  if (!editable) return host;

  const maximum = () => Math.max(1, Math.min(MAX_WIDTH, Math.floor(slot.clientWidth || MAX_WIDTH)));
  const resize = width => {
    layout.width = clamp(Math.round(width), Math.min(48, maximum()), maximum());
    refresh();
  };
  for (const [key, [x, y]] of Object.entries(corners)) {
    const handle = doc.createElement("button");
    handle.type = "button";
    handle.className = `mm-image-handle mm-image-${key}`;
    handle.setAttribute("aria-label", label({nw:"Resize image from top left", ne:"Resize image from top right", sw:"Resize image from bottom left", se:"Resize image from bottom right"}[key]));
    host.append(handle);
    handle.addEventListener("pointerdown", event => {
      if (event.button !== 0 || drag) return;
      event.preventDefault();
      event.stopPropagation();
      const rect = host.getBoundingClientRect();
      drag = {id: event.pointerId, x: event.clientX, y: event.clientY, width: rect.width, saved: layout.width, changed: false};
      handle.setPointerCapture(event.pointerId);
      host.classList.add("image-resizing");
    });
    handle.addEventListener("pointermove", event => {
      if (drag?.id !== event.pointerId) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y, slope = 1 / ratio();
      if (!drag.changed && Math.hypot(dx, dy) < 3) return;
      drag.changed = true;
      resize(drag.width + (x * dx + y * dy * slope) / (1 + slope * slope));
    });
    const finish = (event, keep) => {
      if (drag?.id !== event.pointerId) return;
      const {saved, changed} = drag;
      drag = null;
      host.classList.remove("image-resizing");
      if (keep && changed) commit();
      else if (changed) { layout.width = saved; refresh(); }
    };
    handle.addEventListener("pointerup", event => finish(event, true));
    handle.addEventListener("pointercancel", event => finish(event, false));
    handle.addEventListener("lostpointercapture", event => finish(event, false));
    handle.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      const step = event.shiftKey ? 40 : 8;
      resize(host.getBoundingClientRect().width + (event.key === "ArrowLeft" || event.key === "ArrowDown" ? -step : step));
      commit();
    });
  }
  const rotate = doc.createElement("button");
  rotate.type = "button";
  rotate.className = "mm-image-rotate";
  rotate.title = label("Rotate image");
  rotate.setAttribute("aria-label", rotate.title);
  rotate.textContent = "↻";
  rotate.addEventListener("pointerdown", event => { event.stopPropagation(); });
  rotate.addEventListener("click", event => {
    event.stopPropagation();
    tap = null;
    layout.turns = (layout.turns + 1) % 4;
    refresh();
    commit();
  });
  host.append(rotate);
  return host;
}

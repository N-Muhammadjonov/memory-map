import {
  AmbientLight, AnimationMixer, Box3, DirectionalLight, Group, LoadingManager, OrthographicCamera,
  Scene, SRGBColorSpace, Vector3, WebGLRenderer, GLTFLoader,
} from "./vendor/three-gltf.js";

const LIMIT = 8 * 1024 * 1024;
const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;

function validateModel(data) {
  if (!(data instanceof ArrayBuffer) || data.byteLength < 24 || data.byteLength > LIMIT) {
    throw new Error("Choose a GLB model up to 8 MiB.");
  }
  const view = new DataView(data);
  if (view.getUint32(0, true) !== GLB_MAGIC || view.getUint32(4, true) !== 2 ||
      view.getUint32(8, true) !== data.byteLength || view.getUint32(16, true) !== JSON_CHUNK) {
    throw new Error("Choose a glTF 2.0 binary (.glb) model.");
  }
  const jsonLength = view.getUint32(12, true);
  if (jsonLength > 2 * 1024 * 1024 || jsonLength % 4 || jsonLength + 20 > data.byteLength) {
    throw new Error("The model header is incomplete or too large.");
  }
  const definition = JSON.parse(new TextDecoder("utf-8", {fatal: true}).decode(new Uint8Array(data, 20, jsonLength)));
  if (definition.asset?.version !== "2.0" || !definition.meshes?.length) throw new Error("Choose a GLB version 2 mesh.");
  for (const entry of [...(definition.images ?? []), ...(definition.buffers ?? [])]) {
    if (entry.uri != null && !/^data:(?:image\/(?:png|jpeg|webp)|application\/(?:gltf-buffer|octet-stream));base64,/i.test(entry.uri)) {
      throw new Error("Use a model with embedded images and buffers.");
    }
  }
}

async function openModel(canvas, buffer) {
  validateModel(buffer);
  const manager = new LoadingManager();
  manager.setURLModifier(url => {
    if (url.startsWith("data:") || url.startsWith("blob:")) return url;
    throw new Error("A 3D model cannot request external resources.");
  });
  const {scene: model, animations} = await new GLTFLoader(manager).parseAsync(buffer, "");
  const bounds = new Box3().setFromObject(model);
  const center = bounds.getCenter(new Vector3());
  const radius = bounds.getSize(new Vector3()).length() / 2;
  if (!Number.isFinite(radius) || radius <= 0) throw new Error("The 3D model has no visible mesh.");
  const scene = new Scene();
  scene.add(new AmbientLight(0xffffff, 1.4));
  for (const [coords, intensity] of [[[4, 6, 5], 3], [[-4, 2, -5], 1.8]]) {
    const light = new DirectionalLight(0xffffff, intensity);
    light.position.set(...coords);
    scene.add(light);
  }
  const pivot = new Group();
  const centered = new Group();
  centered.position.copy(center).negate();
  centered.add(model);
  pivot.add(centered);
  pivot.scale.setScalar(1 / radius);
  scene.add(pivot);

  const renderer = new WebGLRenderer({canvas, alpha: true, antialias: true, preserveDrawingBuffer: true});
  renderer.outputColorSpace = SRGBColorSpace;
  const camera = new OrthographicCamera(-1, 1, 1, -1, .1, 20);
  camera.position.z = 4;
  const mixer = new AnimationMixer(model);
  let active = -1;
  let disposed = false;
  return {
    radius,
    center: center.toArray(),
    animations: animations.map(({name, duration}, index) => ({index, name, duration}))
      .filter(clip => Number.isFinite(clip.duration) && clip.duration > 0),
    render({pitch, yaw, zoom, poster}, width, height) {
      if (disposed) return;
      const clip = poster?.clip ?? -1;
      if (clip !== active) mixer.stopAllAction();
      active = clip;
      if (clip >= 0) {
        const animation = animations[clip];
        const action = mixer.clipAction(animation);
        action.time = animation.duration * poster.frame / 100000;
        action.paused = true;
        action.play();
        mixer.update(0);
      }
      const horizontal = Math.max(1, width / height) * 1.12;
      const vertical = Math.max(1, height / width) * 1.12;
      camera.left = -horizontal;
      camera.right = horizontal;
      camera.top = vertical;
      camera.bottom = -vertical;
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
      const radians = Math.PI / 180;
      pivot.rotation.set(pitch * radians, yaw * radians, 0, "XYZ");
      if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false);
      renderer.render(scene, camera);
    },
    close() {
      if (disposed) return;
      disposed = true;
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
      const resources = new Set();
      model.traverse(object => {
        if (object.geometry) resources.add(object.geometry);
        for (const material of [object.material].flat()) {
          if (!material) continue;
          resources.add(material);
          for (const item of Object.values(material)) {
            if (item?.isTexture) resources.add(item);
          }
        }
      });
      for (const resource of resources) resource.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

function control(tag, content) {
  const element = document.createElement(tag);
  if (content) element.textContent = content;
  return element;
}

function encodedModel(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",", 2)[1]);
    reader.onerror = () => reject(new Error("The GLB file could not be read."));
    reader.readAsDataURL(file);
  });
}

export function openWordModel(viewer, session, reload, opener) {
  const dialog = control("dialog");
  dialog.className = "material-review word-model-dialog";
  dialog.setAttribute("aria-label", "3D Models");
  const form = control("form");
  const fields = control("div");
  fields.className = "word-page-settings";
  const stored = new Map();
  for (const element of viewer.container.querySelectorAll("[data-word-drawing]")) {
    const data = JSON.parse(element.dataset.wordDrawing);
    if (data.kind === "model3d") stored.set(String(data.id), data);
  }
  const modelLabel = control("label", "Drawing object");
  const selector = control("select");
  selector.add(new Option("Insert a new model", ""));
  for (const [id, item] of stored) selector.add(new Option(item.label, id));
  modelLabel.append(selector);
  modelLabel.hidden = !stored.size;
  fields.append(modelLabel);
  function field(label, type, attributes = {}) {
    const row = control("label", label);
    const input = Object.assign(control("input"), {type}, attributes);
    row.append(input);
    fields.append(row);
    return input;
  }
  const source = field("GLB model", "file", {accept: ".glb,model/gltf-binary", required: true});
  const name = field("Model name", "text", {maxLength: 100});
  const pitch = field("Vertical angle (°)", "number", {min: -90, max: 90, step: 1, value: 20, required: true});
  const yaw = field("Horizontal angle (°)", "number", {min: -180, max: 180, step: 1, value: 30, required: true});
  const zoom = field("Zoom (%)", "number", {min: 50, max: 150, step: 1, value: 100, required: true});
  const size = field("Size (pt)", "number", {min: 72, max: 432, step: 1, value: 225, required: true});
  const caption = control("label", "Insert after");
  const after = control("select");
  after.add(new Option("End of document", ""));
  for (const block of viewer.container.querySelectorAll(".word-page > [data-word-id], .word-sheet > [data-word-id]")) {
    const label = block.textContent.trim().replace(/\s+/g, " ").slice(0, 60);
    after.add(new Option(label || `Paragraph ${Number(block.dataset.wordId) + 1}`, block.dataset.wordId));
  }
  caption.append(after);
  fields.append(caption);
  const viewport = control("div");
  viewport.className = "word-model-preview";
  viewport.hidden = true;
  const animation = control("div");
  animation.className = "word-model-animation";
  animation.hidden = true;
  const clipLabel = control("label", "Animation");
  const clips = control("select");
  clips.setAttribute("aria-label", "Animation");
  clipLabel.append(clips);
  const frameLabel = control("label", "Poster frame (%)");
  const frame = Object.assign(control("input"), {type: "range", min: 0, max: 100, step: .001, value: 0});
  frameLabel.append(frame);
  const play = control("button", "Play animation");
  play.type = "button";
  animation.append(clipLabel, frameLabel, play);
  const status = control("p");
  status.setAttribute("role", "status");
  const actions = control("div");
  actions.className = "material-review-actions";
  const cancel = control("button", "Cancel");
  cancel.type = "button";
  cancel.onclick = () => dialog.close();
  const save = control("button", "Insert model");
  save.className = "primary";
  save.disabled = true;
  actions.append(cancel, save);
  form.append(control("h2", "3D Models"), fields, viewport, animation, status, actions);
  dialog.append(form);

  let model = null, file = null, surface = null, revision = 0, drag = null;
  let playback = null;
  const view = () => ({pitch: pitch.valueAsNumber, yaw: yaw.valueAsNumber, zoom: zoom.valueAsNumber / 100,
    poster: clips.value ? {clip: Number(clips.value), frame: Math.round(frame.valueAsNumber * 1000)} : null});
  const update = () => {
    if ([pitch, yaw, zoom].every(input => input.validity.valid)) model?.render(view(), 480, 480);
  };
  for (const input of [pitch, yaw, zoom]) input.addEventListener("input", update);
  function pause() {
    if (playback !== null) cancelAnimationFrame(playback);
    playback = null;
    play.textContent = "Play animation";
  }
  function updateAnimationControls() {
    frame.disabled = play.disabled = !clips.value;
    update();
  }
  clips.addEventListener("change", () => {
    pause();
    frame.value = 0;
    updateAnimationControls();
  });
  frame.addEventListener("input", () => { pause(); update(); });
  play.addEventListener("click", () => {
    if (playback !== null) return pause();
    const clip = model?.animations.find(entry => entry.index === Number(clips.value));
    if (!clip) return;
    play.textContent = "Pause animation";
    const start = performance.now() - frame.valueAsNumber * clip.duration * 10;
    function advance(now) {
      frame.value = ((now - start) / (clip.duration * 10)) % 100;
      update();
      playback = requestAnimationFrame(advance);
    }
    playback = requestAnimationFrame(advance);
  });

  function rotateWithPointer(canvas) {
    canvas.setAttribute("aria-label", "3D model preview");
    canvas.addEventListener("pointerdown", event => {
      canvas.setPointerCapture(event.pointerId);
      drag = {x: event.clientX, y: event.clientY, horizontal: yaw.valueAsNumber, vertical: pitch.valueAsNumber};
    });
    canvas.addEventListener("pointermove", event => {
      if (!drag) return;
      yaw.value = ((Math.round(drag.horizontal + event.clientX - drag.x) + 540) % 360 + 360) % 360 - 180;
      pitch.value = Math.min(90, Math.max(-90, Math.round(drag.vertical + event.clientY - drag.y)));
      update();
    });
    canvas.addEventListener("lostpointercapture", () => { drag = null; });
  }

  async function load(chosen, record) {
    const attempt = ++revision;
    pause();
    save.disabled = viewport.hidden = animation.hidden = true;
    model?.close();
    model = file = surface = drag = null;
    if (!chosen && !record) {
      status.textContent = "";
      return;
    }
    status.textContent = "Opening model…";
    let opened;
    try {
      if (chosen?.size > LIMIT) throw new Error("Choose a GLB model up to 8 MiB.");
      const canvas = control("canvas");
      const buffer = chosen ? await chosen.arrayBuffer() : await viewer.request(
        session.path + "?view=docx-model&id=" + record.id, {blob: true, signal: session.abort.signal}
      ).then(response => response.arrayBuffer());
      if (attempt !== revision) return;
      opened = await openModel(canvas, buffer);
      if (attempt !== revision) {
        opened.close();
        return;
      }
      model = opened;
      file = chosen;
      surface = canvas;
      if (record) {
        name.value = record.label;
        pitch.value = Math.round(record.modelView.pitch);
        yaw.value = Math.round(record.modelView.yaw);
        zoom.value = record.modelView.zoom;
        size.value = Math.round(record.width);
      } else {
        name.value = chosen.name.replace(/\.glb$/i, "").slice(0, 100);
      }
      rotateWithPointer(canvas);
      viewport.replaceChildren(canvas);
      viewport.hidden = false;
      clips.replaceChildren(new Option("Model pose", ""));
      for (const {index, name} of model.animations) clips.add(new Option(name || `Animation ${index + 1}`, index));
      const saved = record?.modelView.poster;
      clips.value = model.animations.some(clip => clip.index === saved?.clip) ? String(saved.clip) : "";
      frame.value = clips.value ? saved.frame / 1000 : 0;
      animation.hidden = !model.animations.length;
      updateAnimationControls();
      save.disabled = false;
      status.textContent = "";
    } catch (error) {
      opened?.close();
      if (attempt === revision) status.textContent = error.message;
    }
  }

  function selectModel() {
    const record = stored.get(selector.value);
    source.parentElement.hidden = caption.hidden = Boolean(record);
    source.required = !record;
    save.textContent = record ? "Save model view" : "Insert model";
    if (!record) {
      name.value = "";
      pitch.value = 20;
      yaw.value = 30;
      zoom.value = 100;
      size.value = 225;
      source.value = "";
    }
    void load(null, record);
  }
  selector.addEventListener("change", selectModel);
  source.addEventListener("change", () => void load(source.files[0], null));

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!model || save.disabled) return;
    pause();
    save.disabled = fields.inert = viewport.inert = animation.inert = true;
    status.textContent = "Saving model…";
    try {
      const record = stored.get(selector.value);
      const structure = {
        ...view(), title: name.value, size: size.valueAsNumber,
        radius: model.radius, center: model.center,
        preview: surface.toDataURL("image/png").split(",", 2)[1],
      };
      if (record) {
        structure.action = "edit-model3d";
        structure.id = record.id;
      } else {
        structure.action = "insert-model3d";
        structure.model = await encodedModel(file);
        structure.after = after.value ? Number(after.value) : undefined;
      }
      if (!dialog.open) return;
      const result = await viewer.request(session.path + "?view=docx-edit", {
        signal: session.abort.signal, body: {checksum: session.edit.checksum, structure},
      });
      dialog.close();
      await reload(result);
    } catch (error) {
      status.textContent = error.message;
      save.disabled = fields.inert = viewport.inert = animation.inert = false;
    }
  });
  const dismiss = () => dialog.close();
  session.abort.signal.addEventListener("abort", dismiss, {once: true});
  dialog.addEventListener("close", () => {
    revision++;
    pause();
    model?.close();
    session.abort.signal.removeEventListener("abort", dismiss);
    dialog.remove();
    if (!session.abort.signal.aborted && opener.isConnected) opener.focus({preventScroll: true});
  }, {once: true});
  document.body.append(dialog);
  dialog.showModal();
  if (stored.has(String(session.selectedWordDrawing))) {
    selector.value = session.selectedWordDrawing;
    selectModel();
  }
}

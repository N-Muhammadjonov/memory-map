const MAX_FILE = 64 * 1024 ** 2;
const MAX_FOLDER = 2 * 1024 ** 3;

export function folderPacket(files) {
  const source = files[0]?.webkitRelativePath.split("/")[0];
  if (!source || files.some(file => !file.webkitRelativePath.startsWith(source + "/"))) {
    throw new Error("Choose the whole vault folder.");
  }
  const entries = [];
  const skipped = [];
  let total = 4;
  for (const file of files) {
    const path = file.webkitRelativePath.slice(source.length + 1);
    if (path.split("/").some(part => part.startsWith("."))) continue;
    if (file.size > MAX_FILE) {
      skipped.push(path);
      continue;
    }
    entries.push({path, file});
    total += file.size;
  }
  if (!entries.length) throw new Error("No importable files found. Each file must be 64 MiB or smaller.");
  if (entries.length > 20_000) throw new Error("A folder may contain up to 20,000 files.");
  const manifest = new TextEncoder().encode(JSON.stringify({
    source, files: entries.map(({path, file}) => [path, file.size]),
  }));
  if (manifest.length > 4 * 1024 ** 2 || total + manifest.length > MAX_FOLDER) {
    throw new Error("Bir import hajmi 2 GiB gacha. Papkani alohida qismlarga ajrating.");
  }
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, manifest.byteLength);
  return {
    source, count: entries.length, skipped,
    body: new Blob([length, manifest, ...entries.map(({file}) => file)]),
  };
}

export function folderTree(container, items, row, active, openFolders, expanded = false, bindFolder = null) {
  const tree = {folders: new Map(), entries: []};
  for (const item of items) {
    const location = item.path ? [item.source, ...item.path.split("/").slice(0, -1)] : [];
    let branch = tree;
    for (const title of location) {
      if (!branch.folders.has(title)) branch.folders.set(title, {folders: new Map(), entries: []});
      branch = branch.folders.get(title);
    }
    branch.entries.push(item);
  }

  function descendants(branch) {
    return [...branch.entries, ...[...branch.folders.values()].flatMap(descendants)];
  }
  function decorate(branch, path) {
    const result = [];
    for (const [title, child] of [...branch.folders].sort(([a], [b]) => a.localeCompare(b))) {
      const key = path ? path + "/" + title : title;
      const item = document.createElement("li");
      const disclosure = document.createElement("details");
      disclosure.className = "folder-branch";
      disclosure.open = expanded || openFolders.has(key) || Boolean(active?.startsWith(key + "/"));
      disclosure.addEventListener("toggle", () => {
        if (!disclosure.isConnected || expanded) return;
        if (disclosure.open) openFolders.add(key);
        else openFolders.delete(key);
      });
      const header = document.createElement("summary");
      header.textContent = !path && /^(?:obsidian|notion) vault$/i.test(title) ? "Imported vault" : title;
      header.title = header.textContent;
      if (bindFolder && !expanded) bindFolder(header, descendants(child), key);
      const nested = document.createElement("ul");
      nested.className = "folder-children";
      nested.append(...decorate(child, key));
      disclosure.append(header, nested);
      item.append(disclosure);
      result.push(item);
    }
    result.push(...branch.entries.map(row));
    return result;
  }

  container.replaceChildren(...decorate(tree, ""));
}

/** Read native folder entries, including every batch from Chromium/WebKit's directory reader. */
export async function droppedFolders(entries) {
  const folders = [];
  for (const root of entries.filter(entry => entry.isDirectory)) {
    const files = [];
    let total = 0;
    async function visit(entry, path, depth = 0) {
      if (depth > 100) throw new Error("The folder nesting limit is 100 levels.");
      if (entry.name.startsWith(".")) return;
      if (entry.isDirectory) {
        const reader = entry.createReader();
        while (true) {
          const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
          if (!batch.length) break;
          for (const child of batch) await visit(child, `${path}/${child.name}`, depth + 1);
        }
      } else if (entry.isFile) {
        const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
        if (files.length >= 20000 || total + file.size > MAX_FOLDER) throw new Error("Folder import exceeds 20,000 files or 2 GiB.");
        total += file.size;
        // folderPacket uses only these properties and the actual Blob.
        Object.defineProperty(file, "webkitRelativePath", {value: path, configurable: true});
        files.push(file);
      }
    }
    await visit(root, root.name);
    if (files.length) folders.push(files);
  }
  if (!folders.length) throw new Error("The dropped folders contain no importable files.");
  return folders;
}

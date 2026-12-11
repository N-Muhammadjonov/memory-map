"use strict";

const assert = require("node:assert/strict");
const {readFile} = require("node:fs/promises");
const path = require("node:path");
const browsers = require(process.env.MEMORYMAP_PLAYWRIGHT || "playwright");
const web = path.resolve(__dirname, "../../web");
const screen = {width: 920, height: 640};
const image = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="1800" height="1150"%3E%3Crect width="1800" height="1150" fill="white"/%3E%3C/svg%3E';
const types = {".css":"text/css", ".js":"text/javascript", ".mjs":"text/javascript", ".html":"text/html"};
const html = `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/styles.css">
<input id="title" aria-label="Title"><input id="fixture-tags" aria-label="Tags"><div id="note-ribbon" hidden>
  <div class="note-format-ribbon">
    <select id="material-font"><option value="default">Default</option></select>
    <select id="font-size-select"><option value="">Size</option><option value="12">12 pt</option><option value="72">72 pt</option></select>
    <button data-note-format="highlight"></button>
    <button data-note-format="bold">Bold</button>
    <button data-note-format="italic">Italic</button>
    <button data-note-format="insertUnorderedList"></button>
    <button data-note-format="insertOrderedList"></button>
    <button data-note-format="wordMarks"></button>
    <input id="material-color" type="color">
    <div id="material-text-palette"></div>
    <div id="material-saved-styles"></div>
    <input id="material-style-name">
    <div id="material-style-status"></div>
  </div>
</div>
<main id="notion-editor"></main><div id="slash" hidden></div><div id="bubble" hidden><select class="bubble-block-pick"><option value="">Block type</option><option value="ul">Bullet list</option></select></div>`;
const address = "https://memorymap-fixture.test/";
async function routeFixture(page) {
  await page.route("https://memorymap-fixture.test/**", async route => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === "/") {
      return route.fulfill({status:200,contentType:"text/html",body:html,headers:{
        "content-security-policy":"default-src 'none'; script-src 'self'; style-src 'self'; img-src data: blob:; connect-src 'self';"
      }});
    }
    if (!/^\/(?:[a-z0-9-]+\/)*[a-z0-9_-]+\.(?:js|mjs|css)$/i.test(pathname)) return route.fulfill({status:404});
    try {
      const body = await readFile(path.join(web, pathname));
      return route.fulfill({status:200,contentType:types[path.extname(pathname)],body});
    } catch {
      return route.fulfill({status:404});
    }
  });
}
const attachId = "a".repeat(32);
const note = `First line\n\n![Graph](attachment:${attachId})\n\nLast line`;

async function start(browser, address, touch = false) {
  const page = await browser.newPage({viewport: touch ? {width:385,height:720} : screen, hasTouch:touch, isMobile:touch, reducedMotion:"reduce"});
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await routeFixture(page);
  await page.goto(address);
  await page.evaluate(async ({note, image}) => {
    const {NotionEditor} = await import("/notion-editor.js");
    const {createNoteImage} = await import("/note-image.js");
    const $ = id => document.getElementById(id);
    $("notion-editor").style.padding = "24px";
    $("notion-editor").style.width = "92%";
    window.opened = 0;
    window.editor = new NotionEditor($("notion-editor"), $("slash"), $("bubble"), {
      resolveImage(_, alt, slot) {
        const asset = document.createElement("img");
        asset.alt = alt;
        const wrapper = createNoteImage(asset, slot, {editable:true, edit:() => window.opened++, change:() => window.editor.emit()});
        asset.src = image;
        return wrapper;
      },
      onChange: () => {},
    });
    window.editor.setValue(note);
  }, {note, image});
  await page.locator(".mm-note-image.image-ready").waitFor();
  return {page, errors};
}

async function checkDesktop(browser, address) {
  const {page, errors} = await start(browser, address);
  const stage = page.locator(".mm-note-image");
  const area = page.locator(".n-img-slot");
  const handle = stage.locator(".mm-image-se");
  const rotate = stage.locator(".mm-image-rotate");
  const before = await stage.boundingBox();
  assert(before.width <= 640 && before.height <= screen.height * .53);
  assert.equal(await handle.isVisible(), false);
  await stage.locator(".mm-image-surface").hover();
  assert.equal(await stage.locator(".mm-image-handle:visible").count(), 4);
  const box = await handle.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x - 115, box.y - 70, {steps: 6});
  await page.mouse.up();
  const resized = await stage.boundingBox();
  assert(resized.width < before.width - 55);
  assert(Math.abs(resized.width / resized.height - before.width / before.height) < .015);
  assert.match(await page.evaluate(() => window.editor.getValue()), /<!--mm-image:\d+:0-->/);
  await stage.locator(".mm-image-surface").hover();
  await rotate.click();
  assert.equal(await area.getAttribute("data-img-turns"), "1");
  assert.match(await stage.locator("img").evaluate(el => el.style.transform), /rotate\(90deg\)/);
  const after = await stage.boundingBox();
  assert(Math.abs(after.height / after.width - before.width / before.height) < .015);
  await page.evaluate(() => {
    const saved = window.editor.getValue();
    window.editor.setValue(saved);
  });
  await stage.locator("img").evaluate(img => img.decode());
  await page.locator(".mm-note-image.image-ready").waitFor();
  assert.equal(await area.getAttribute("data-img-turns"), "1");
  assert.equal(Math.round((await stage.boundingBox()).width), Math.round(resized.width));
  await stage.locator(".mm-image-surface").click();
  assert.equal(await page.evaluate(() => window.opened), 0);
  await stage.locator(".mm-image-surface").dblclick();
  assert.equal(await page.evaluate(() => window.opened), 1);
  assert.deepEqual(errors, []);
  await page.close();
}

async function checkTouch(browser, address) {
  const {page, errors} = await start(browser, address, true);
  const image = page.locator(".mm-image-surface");
  const rotate = page.locator(".mm-image-rotate");
  assert.equal(await rotate.isVisible(), false);
  await image.tap();
  assert.equal(await rotate.isVisible(), true);
  assert.equal(await page.evaluate(() => window.opened), 0);
  await page.locator(".notion-doc p").first().tap();
  assert.equal(await rotate.isVisible(), false);
  await image.tap();
  await image.tap();
  assert.equal(await page.evaluate(() => window.opened), 1);
  assert.deepEqual(errors, []);
  await page.close();
}

async function checkEditing(browser, address) {
  const {page, errors} = await start(browser, address);
  const result = await page.evaluate(async () => {
    const selection = window.getSelection(), editor = window.editor;
    const {htmlForNotePaste} = await import("/note-clipboard.js");
    editor.setValue("Start ");
    editor.doc.focus();
    editor.placeCaretAtEnd(editor.doc.firstElementChild);
    const data = new DataTransfer();
    data.setData("text/plain", "bright and formatted");
    data.setData("text/html", '<span style="font-family: Cambria; font-size:13.25pt; color:rgb(36,70,112);background-color:rgb(117,226,145);font-weight:700"><u>bright</u> and <em>formatted</em></span><img src="" onerror="window.fail=1"><script>window.fail=2</script>');
    editor.doc.dispatchEvent(new ClipboardEvent("paste", {clipboardData:data,cancelable:true,bubbles:true}));
    const saved = editor.getValue();
    editor.setValue(saved);
    const word = [...editor.doc.querySelectorAll("u")].find(node => node.textContent === "bright");
    if (!word?.closest("mark")) return {saved, content:editor.doc.innerHTML, sanitized:htmlForNotePaste(data.getData("text/html"), document)};
    const color = getComputedStyle(word).color, size = getComputedStyle(word).fontSize, font = getComputedStyle(word).fontFamily;
    const bg = getComputedStyle(word.closest("mark")).backgroundColor;
    const wordText = document.createTreeWalker(word, NodeFilter.SHOW_TEXT).nextNode();
    selection.setBaseAndExtent(wordText,1,wordText,5);
    const output = new DataTransfer();
    editor.doc.dispatchEvent(new ClipboardEvent("copy", {clipboardData:output,cancelable:true,bubbles:true}));
    const copy = output.getData("text/html"), plain = output.getData("text/plain");
    editor.setValue('<span data-mm-size="12">equal</span>\n\n<span data-mm-size="12">length</span>');
    editor.doc.focus();
    const sizes = [];
    for (const node of editor.doc.querySelectorAll("[data-mm-size]")) {
      selection.collapse(node.firstChild, 2);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      sizes.push(document.querySelector(".mm-note-caret").getBoundingClientRect().height);
    }
    editor.setValue('<span data-mm-size="14">One two tail</span>');
    editor.doc.focus();
    const existing = editor.doc.querySelector("[data-mm-size]").firstChild;
    selection.setBaseAndExtent(existing,4,existing,7);
    const multiline = new DataTransfer();
    multiline.setData("text/plain","Red line\nOne item");
    multiline.setData("text/html", '<div><p style="text-align:center;color:#ac2020">Red line</p><ul><li><em>One item</em></li></ul></div>');
    editor.doc.dispatchEvent(new ClipboardEvent("paste", {clipboardData:multiline,cancelable:true,bubbles:true}));
    const blocks = [...editor.doc.children].map(block => [block.tagName, block.textContent.trim()]);
    const formattedBlocks = editor.getValue();
    editor.undo();
    const undo = editor.doc.textContent;
    editor.redo();
    const redo = editor.getValue();
    return {saved, color, size, font, bg, copy, plain, sizes, blocks, formattedBlocks, undo, redo, fail:window.fail || 0};
  });
  assert.match(result.saved, /data-mm-size="13\.25"/, JSON.stringify(result));
  assert.match(result.saved, /data-mm-font="Cambria"/);
  assert.match(result.saved, /data-mm-color="#244670"/);
  assert.match(result.saved, /data-mm-hl="#75e291"/);
  assert.equal(result.color, "rgb(36, 70, 112)");
  assert(Math.abs(parseFloat(result.size) - 17.6667) < .1);
  assert.match(result.font, /Cambria/);
  assert.equal(result.bg, "rgb(117, 226, 145)");
  assert.equal(result.plain, "righ");
  assert.match(result.copy, /Cambria/);
  assert.match(result.copy, /#75e291/);
  assert.deepEqual(result.blocks, [["P","One"],["P","Red line"],["UL","One item"],["P","tail"]]);
  assert.match(result.formattedBlocks, /data-mm-color="#ac2020"/);
  assert.match(result.formattedBlocks, /mm-paragraph/);
  assert.equal(result.undo, "One two tail");
  assert.equal(result.redo, result.formattedBlocks);
  assert.equal(result.fail, 0);
  assert(result.sizes[0] > 10);
  assert.equal(result.sizes[0], result.sizes[1]);
  assert.deepEqual(errors, []);
  await page.close();
}

async function checkRibbonFocus(browser, address) {
  const {page, errors} = await start(browser, address);
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.evaluate(() => {
    const editor = window.editor;
    document.querySelector("#note-ribbon").hidden = false;
    editor.setValue("TO MAKE PROGRESS\n\n- First bullet\n- Second bullet");
    editor.doc.focus();
    const text = editor.doc.querySelectorAll("li")[1].firstChild;
    document.getSelection().setBaseAndExtent(text, 0, text, 6);
    document.dispatchEvent(new Event("selectionchange"));
  });
  // Clicking a metadata field can remove the native selection in WebKit.
  await page.locator("#fixture-tags").fill("ielts");
  await page.evaluate(() => document.getSelection().removeAllRanges());
  await page.locator('[data-note-format="bold"]').click();
  assert.equal(await page.locator(".notion-doc li strong").textContent(), "Second");
  assert(await page.locator(".notion-doc").evaluate(doc => doc === document.activeElement));

  await page.evaluate(() => {
    const list = document.querySelector(".notion-doc ul");
    document.getSelection().collapse(list, 1);
    document.dispatchEvent(new Event("selectionchange"));
  });
  const cursor = page.locator(".mm-note-caret");
  await cursor.waitFor({state:"visible"});
  await page.waitForTimeout(680);
  assert.equal(await cursor.evaluate(el => getComputedStyle(el).opacity), "1");
  await page.keyboard.type("New ");
  assert.match(await page.locator(".notion-doc li").nth(1).textContent(), /^New Second bullet$/);

  // Styling tools must not reuse a body selection while the title is being edited.
  const paragraph = page.locator(".notion-doc p").first();
  await paragraph.click();
  await paragraph.evaluate(node => {
    document.getSelection().setBaseAndExtent(node.firstChild, 0, node.firstChild, 2);
    document.dispatchEvent(new Event("selectionchange"));
  });
  await page.locator("#title").fill("IELTS");
  await page.locator("#font-size-select").selectOption("72", {timeout:3000});
  assert.equal(await paragraph.locator("[data-mm-size='72']").count(), 0);
  assert.equal(await paragraph.textContent(), "TO MAKE PROGRESS");

  // A fresh note must not be formatted using the selection from the previous note.
  await page.evaluate(() => {
    const editor = window.editor;
    document.querySelector("#fixture-tags").focus();
    editor.setValue("Fresh paragraph", true);
    document.getSelection().removeAllRanges();
  });
  await page.locator('[data-note-format="italic"]').click();
  assert.equal(await page.locator(".notion-doc em").count(), 0);
  assert.equal(await page.locator(".notion-doc").textContent(), "Fresh paragraph");
  assert.deepEqual(errors, []);
  await page.close();
}

async function checkGraph(browser, address) {
  const page = await browser.newPage();
  await routeFixture(page);
  await page.goto(address);
  const selection = await page.evaluate(async () => {
    const {NoteGraph} = await import("/graph.js");
    const canvas = document.createElement("canvas");
    document.body.append(canvas);
    const front = {id:"front", x:102, y:100, radius:18};
    const rear = {id:"rear", x:90, y:100, radius:15};
    const tiny = {id:"tiny", x:135, y:100, radius:2};
    const rect = canvas.getBoundingClientRect();
    const graph = {canvas, projected:[rear,front,tiny], labelHits:[]};
    return [91, 77, 132, 116].map(x => NoteGraph.prototype.hit.call(graph, {clientX:x+rect.left,clientY:100+rect.top})?.id);
  });
  assert.deepEqual(selection, ["front", "rear", "tiny", "front"]);
  await page.close();
}

(async () => {
  const engine = process.env.MEMORYMAP_UI_ENGINE || "chromium";
  const browser = await browsers[engine].launch({headless:true, ...(process.env.MEMORYMAP_BROWSER_PATH ? {executablePath:process.env.MEMORYMAP_BROWSER_PATH} : {})});
  try {
    for (const check of [checkGraph, checkDesktop, checkTouch, checkEditing, checkRibbonFocus]) {
      await check(browser, address);
      console.log(engine, check.name, "passed");
    }
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

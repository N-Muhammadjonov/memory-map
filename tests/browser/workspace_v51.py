"""Real Chromium regression for V51 responsive note chrome and offline spelling."""
import os
import re
import json
import shutil
import sys
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile
from playwright.sync_api import expect, sync_playwright
from layout_v23 import boot
from inline_format_v45 import make_note, select_chars, PASSWORD

sys.path[:0] = [str(parent) for parent in Path(__file__).resolve().parents[1:3]]
from test_material_layouts import complex_docx, scanned_pdf


def spelling_marks(page):
    return page.evaluate("() => [...(CSS.highlights.get('mm-spelling') || [])].map(range => range.toString())")


def click_spelling_mark(page, word):
    x, y = page.evaluate("""word => {
        const range = [...CSS.highlights.get('mm-spelling')].find(range => range.toString() === word);
        const {left, top, width, height} = range.getBoundingClientRect();
        return [left + width / 2, top + height / 2];
    }""", word)
    page.mouse.click(x, y)


def attach_in_note(page, name, content):
    with page.expect_file_chooser() as picker:
        page.click('#note-add-attachment')
    picker.value.set_files({'name': name, 'mimeType': 'application/octet-stream', 'buffer': content})
    card = page.locator('.notion-doc .n-file-slot .note-file-card').filter(has_text=name)
    expect(card).to_be_visible()
    return card


def pdf_form():
    stream = b'BT /Helv 12 Tf 34 352 Td (Original PDF line) Tj ET'
    objects = [
        b'<< /Type /Catalog /Pages 2 0 R /AcroForm 6 0 R >>',
        b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 400] /Resources << /Font << /Helv 7 0 R >> >> /Annots [5 0 R] /Contents 4 0 R >>',
        f'<< /Length {len(stream)} >>\nstream\n'.encode() + stream + b'\nendstream',
        b'<< /Type /Annot /Subtype /Widget /FT /Tx /T (Full name) /V (Original) /P 3 0 R /F 4 /Rect [30 300 320 325] >>',
        b'<< /Fields [5 0 R] /DA (/Helv 11 Tf 0 g) /DR << /Font << /Helv 7 0 R >> >> >>',
        b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ]
    data = b'%PDF-1.7\n'
    offsets = []
    for index, item in enumerate(objects, 1):
        offsets.append(len(data))
        data += f'{index} 0 obj\n'.encode() + item + b'\nendobj\n'
    xref = len(data)
    data += f'xref\n0 {len(offsets) + 1}\n0000000000 65535 f \n'.encode()
    data += ''.join(f'{offset:010d} 00000 n \n' for offset in offsets).encode()
    return data + f'trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode()


def check_editable_documents(page):
    make_note(page, 'Editable materials', 'Keep the attachments here.')
    docx = BytesIO()
    with ZipFile(docx, 'w') as package:
        package.writestr('word/document.xml', '''<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
            <w:body><w:p><w:r><w:t>Original Word paragraph</w:t></w:r></w:p>
            <w:p><w:r><w:t>Next paragraph</w:t></w:r></w:p></w:body></w:document>''')
    word = attach_in_note(page, 'report.docx', docx.getvalue())
    word.locator('.note-file-toggle').click()
    word.locator('.word-page [data-word-id="0"]').click()
    expect(word.get_by_label('Word document')).to_be_visible()
    page.evaluate("""() => {
      const block = document.querySelector('[data-attachment-editor=word] [data-word-id]');
      const range = document.createRange();
      range.selectNodeContents(block);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }""")
    page.keyboard.insert_text('Updated Word paragraph')
    page.evaluate("""() => {
      const blocks = document.querySelectorAll('[data-attachment-editor=word] [data-word-id]');
      const range = document.createRange();
      range.setStart(blocks[0], 0);
      range.setEnd(blocks[1], blocks[1].childNodes.length);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }""")
    page.click('[data-note-format=bold]')
    page.click('[data-note-format=italic]')
    page.select_option('#font-size-select', '18')
    page.click('[data-note-format=highlight]')
    expect(page.locator('dialog[open]')).to_have_count(0)
    word.get_by_role('button', name='Save changes', exact=True).click()
    expect(word.locator('.edit-status')).to_have_text('Saved')
    expect(word.locator('.word-page')).to_contain_text('Updated Word paragraph')
    expect(word.locator('.word-page mark')).to_have_count(2)
    with page.expect_download() as download:
        word.get_by_role('button', name='Download report.docx').click()
    with ZipFile(download.value.path()) as saved:
        document = saved.read('word/document.xml')
    for fragment in (b'w:b', b'w:i', b'w:sz w:val="36"', b'w:highlight', b'Next paragraph'):
        assert fragment in document, document
    expect(page.locator('#viewer-panel')).to_be_hidden()
    pdf = attach_in_note(page, 'form.pdf', pdf_form())
    pdf.locator('.note-file-toggle').click()
    expect(pdf.locator('canvas[aria-label="PDF, page 1"]')).to_be_visible()
    pdf.get_by_role('button', name='Edit form fields').click()
    pdf.get_by_label('Full name').fill('Updated value')
    pdf.get_by_role('button', name='Save changes', exact=True).click()
    expect(pdf.locator('.edit-status')).to_have_text('Saved')
    pdf.locator('.note-file-toggle').click()
    pdf.locator('.note-file-toggle').click()
    pdf.get_by_role('button', name='Edit form fields').click()
    expect(pdf.get_by_label('Full name')).to_have_value('Updated value')
    pdf.get_by_role('button', name='Cancel', exact=True).click()
    pdf.get_by_role('button', name='Edit PDF text').click()
    expect(pdf.get_by_label('PDF page text')).to_contain_text('Original PDF line')
    page.evaluate("""() => {
      const block = document.querySelector('[data-pdf-id]');
      const range = document.createRange();
      range.selectNodeContents(block);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }""")
    page.keyboard.insert_text('Updated PDF line')
    page.evaluate("""() => {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector('[data-pdf-id]'));
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }""")
    page.click('[data-note-format=bold]')
    page.select_option('#font-size-select', '16')
    page.click('[data-note-format=highlight]')
    pdf.get_by_role('button', name='Save changes', exact=True).click()
    expect(pdf.locator('.edit-status')).to_have_text('Saved')
    with page.expect_download() as download:
        pdf.get_by_role('button', name='Download form.pdf').click()
    import pypdfium2 as pdfium
    with pdfium.PdfDocument(download.value.path()) as saved:
        pdf_page = saved[0]
        text_page = pdf_page.get_textpage()
        assert 'Updated PDF line' in text_page.get_text_range()
        assert 'Original PDF line' not in text_page.get_text_range()
        objects = pdf_page.get_objects(filter=[pdfium.raw.FPDF_PAGEOBJ_TEXT], textpage=text_page)
        edited = next(obj for obj in objects if 'Updated PDF line' in obj.extract())
        assert edited.get_font_size() == 16
        assert edited.get_font().get_weight() >= 600
        objects.close()
        text_page.close()
        pdf_page.close()
    pdf.get_by_role('button', name='Edit form fields').click()
    expect(pdf.get_by_label('Full name')).to_have_value('Updated value')
    pdf.get_by_role('button', name='Cancel', exact=True).click()
    expect(page.locator('#viewer-panel')).to_be_hidden()
    page.reload()
    expect(page.locator('#workspace')).to_be_visible()
    if page.locator('#workspace').evaluate("element => element.classList.contains('sidebar-closed')"):
        page.click('#toggle-sidebar')
    page.locator('#notes').get_by_role('button', name='Editable materials', exact=True).click()
    expect(page.locator('.notion-doc .n-file-slot')).to_have_count(2)


def check_complex_materials(page):
    make_note(page, "Layout and scans", "Edit these materials in this note.")
    docx = attach_in_note(page, "layout.docx", complex_docx())
    docx.locator(".note-file-toggle").click()
    expect(docx.locator(".word-inline-object img")).to_be_visible()
    sheets = docx.locator(".word-sheet")
    expect(sheets).to_have_count(2)
    expect(sheets.last).to_contain_text("Landscape appendix")
    for sheet, width in [(sheets.first, 612), (sheets.last, 842)]:
        assert sheet.evaluate("""(sheet, width) => {
          const reference = document.createElement('section');
          reference.style.inlineSize = `min(100%, ${width}pt)`;
          return sheet.style.inlineSize === reference.style.inlineSize;
        }""", width)
    expect(docx.locator('td[rowspan="2"][colspan="2"]')).to_contain_text("Merged heading")
    docx.locator(".word-linked-text").click()
    expect(docx.get_by_label("Word document")).to_be_visible()
    page.evaluate("""() => {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector('.word-linked-text'));
      const selection = getSelection();
      selection.removeAllRanges(); selection.addRange(range);
    }""")
    page.click('[data-note-format=bold]')
    page.locator(".material-colors summary").first.click()
    page.locator('[data-note-format="color"][data-value="#1d4ed8"]').click()
    docx.get_by_role("button", name="Review changes", exact=True).click()
    review = page.get_by_role("dialog", name="Review document changes")
    expect(review).to_contain_text("Text color #1d4ed8")
    review.get_by_role("button", name="Accept all").click()
    expect(docx.locator(".edit-status")).to_have_text("Saved")
    expect(docx.locator(".word-inline-object img")).to_be_visible()
    expect(docx.locator(".word-linked-text")).to_contain_text("Read the source")
    assert docx.locator(".word-linked-text").evaluate("element => getComputedStyle(element).color") == "rgb(29, 78, 216)"
    docx.get_by_role("button", name="Compare and versions").click()
    compare = page.get_by_role("dialog", name="Compare documents and versions")
    expect(compare).to_contain_text("Current document")
    expect(compare.get_by_role("button", name="Restore selected version")).to_be_enabled()
    compare.get_by_role("button", name="Close").click()
    docx.get_by_role("button", name="Edit text", exact=True).click()
    expect(docx.get_by_label("Word document")).to_be_visible()
    docx.get_by_label("Keep paste formatting").check()
    page.evaluate("""() => {
      const run = document.querySelector('.word-page [data-word-id="0"] span[data-word-run]');
      const range = document.createRange(); range.selectNodeContents(run); range.collapse(false);
      const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range);
      const data = new DataTransfer();
      data.setData('text/plain', ' formatted excerpt');
      data.setData('text/html', '<em style="color:#9f1239"> formatted excerpt</em>');
      run.dispatchEvent(new ClipboardEvent('paste', {clipboardData:data, bubbles:true, cancelable:true}));
    }""")
    docx.get_by_role("button", name="Save changes", exact=True).click()
    expect(docx.locator(".edit-status")).to_have_text("Saved")
    pasted = docx.locator('.word-page [data-word-id="0"] span').filter(has_text="formatted excerpt").last
    assert pasted.evaluate("element => getComputedStyle(element).color") == "rgb(159, 18, 57)"
    if not (sys.platform == "darwin" or shutil.which("tesseract")):
        return
    scan = attach_in_note(page, "scan.pdf", scanned_pdf())
    scan.locator(".note-file-toggle").click()
    expect(scan.locator('canvas[aria-label="PDF, page 1"]')).to_be_visible()
    scan.get_by_role("button", name="Recognize scan").click()
    editor = scan.get_by_label("Recognized PDF page text")
    expect(editor).to_contain_text("Memory Map scan original", timeout=20_000)
    page.evaluate("""() => {
      const line = document.querySelector('[data-pdf-id]');
      const range = document.createRange(); range.selectNodeContents(line);
      const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range);
    }""")
    page.keyboard.insert_text("Memory Map OCR saved")
    scan.get_by_role("button", name="Save changes", exact=True).click()
    expect(scan.locator(".edit-status")).to_have_text("Saved", timeout=20_000)
    with page.expect_download() as download:
        scan.get_by_role("button", name="Download scan.pdf").click()
    import pypdfium2 as pdfium
    with pdfium.PdfDocument(str(download.value.path())) as pdf:
        assert len(pdf) == 2
        assert "Memory Map OCR saved" in pdf[0].get_textpage().get_text_range()
    scan.get_by_role("button", name="Pages", exact=True).click()
    studio = page.get_by_role("dialog", name="PDF page studio")
    expect(studio.locator("article")).to_have_count(2)
    studio.locator("article").first.get_by_role("button", name="Rotate").click()
    studio.locator("article").first.get_by_role("button", name="Later").click()
    studio.get_by_role("button", name="Save page order").click()
    expect(studio).to_be_hidden()
    expect(scan.locator('canvas[aria-label="PDF, page 1"]')).to_be_visible()
    with page.expect_download() as download:
        scan.get_by_role("button", name="Download scan.pdf").click()
    with pdfium.PdfDocument(str(download.value.path())) as pdf:
        assert pdf[1].get_rotation() == 90
        assert "Memory Map OCR saved" in pdf[1].get_textpage().get_text_range()


def check_graph_workspace(page):
    data = {
        "IELTS": ["IELTS study plan", "Academic reading", "Speaking practice", "Essay feedback", "Grammar notes", "Vocabulary review", "Mock scores"],
        "Projects": ["Memory Map roadmap", "Desktop release", "Android layout", "Document editor", "Private vault", "Design QA", "Release checklist"],
        "Research": ["Knowledge graph", "Local language models", "Visual hierarchy", "Search design", "Graph clustering", "Accessibility", "Research journal"],
        "Personal": ["Weekly review", "Reading list", "New ideas", "Study routine", "Goals", "Journal", "Travel notes"],
    }
    hubs = [titles[0] for titles in data.values()]
    entries = []
    for group, titles in data.items():
        for index, title in enumerate(titles):
            links = [titles[0], titles[index - 1]] if index else [titles[1], hubs[(hubs.index(title) + 1) % len(hubs)]]
            text = "A working note with material, decisions, and follow-up tasks. " + " ".join(f"[[{link}]]" for link in links)
            entries.append((f"{group}/{title}.md", text.encode()))
    index = json.dumps({"source": "Example workspace", "files": [[name, len(body)] for name, body in entries]}).encode()
    packet = len(index).to_bytes(4, "big") + index + b"".join(body for _, body in entries)
    origin = page.evaluate("location.origin")
    token = page.evaluate("sessionStorage.getItem('xotira-launch')")
    response = page.request.post(origin + "/api/import/folder", data=packet, headers={
        "Authorization": "Bearer " + token, "Origin": origin, "Content-Type": "application/octet-stream",
    })
    assert response.ok, response.text()
    page.reload()
    expect(page.locator('#workspace')).to_be_visible()
    if not page.locator('#nav-map').is_visible():
        page.click('#toggle-sidebar')
    page.click('#nav-map')
    expect(page.locator('#graph-heading')).to_have_text('Knowledge graph')
    page.select_option('#graph-grouping', 'folder')
    for group in data:
        expect(page.locator('#graph-group option').filter(has_text=f'Example workspace / {group}')).to_have_count(1)
    page.click('#graph-legend summary')
    legend = page.locator('#graph-group-chips')
    projects = legend.get_by_role('button', name='Example workspace / Projects 7')
    projects.click()
    expect(projects).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('#graph-count')).to_contain_text('7 notes')
    projects.click()
    expect(page.locator('#graph-search')).to_have_count(0)
    expect(page.locator('#toggle-split')).to_have_count(0)
    page.click('#graph-controls-toggle')
    expect(page.locator('#relayout')).to_be_visible()
    page.click('#graph-heading')
    expect(page.locator('#relayout')).to_be_hidden()
    page.select_option('#graph-mode', 'list')
    page.locator('#graph-list-panel').get_by_role('button', name=re.compile('Memory Map roadmap')).click()
    page.select_option('#graph-mode', '3d')
    graph = page.locator('#graph')
    inspector = page.locator('#graph-inspector')
    expect(inspector).to_be_visible()
    expect(page.locator('#graph-item-title')).to_have_text('Memory Map roadmap')
    expect(page.locator('#graph-item-preview')).to_contain_text('working note')
    expect(page.locator('#graph-related')).to_contain_text('Desktop release')
    if screenshot := os.getenv('QA_GRAPH_SCREENSHOT'):
        page.wait_for_timeout(520)
        page.screenshot(path=screenshot, animations='disabled')
    page.click('#focus')
    expect(inspector.locator('#focus')).to_have_attribute('aria-pressed', 'true')
    first_count = int(page.locator('#graph-count').text_content().split()[0])
    page.select_option('#depth', '2')
    assert int(page.locator('#graph-count').text_content().split()[0]) > first_count
    page.click('#focus')
    page.select_option('#graph-mode', '2d')
    expect(graph).to_have_attribute('aria-label', '2D view knowledge graph')
    page.click('#zoom-in')
    expect(page.locator('#graph-zoom')).to_have_text('125%')
    page.click('#fit')
    expect(page.locator('#graph-zoom')).to_have_text('100%')
    page.select_option('#graph-mode', 'list')
    expect(graph).to_be_hidden()
    expect(page.locator('#graph-list-panel')).to_be_visible()
    page.locator('#graph-list-panel').get_by_role('button', name=re.compile('Desktop release')).click()
    expect(page.locator('#graph-item-title')).to_have_text('Desktop release')
    page.select_option('#graph-mode', '3d')
    for width, height in [(390, 844), (360, 450), (768, 550)]:
        page.set_viewport_size({'width': width, 'height': height})
        expect(inspector).to_be_visible()
        expect(page.locator('#graph-item-open')).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth') <= width + 1
        assert graph.evaluate('canvas => canvas.clientHeight') >= 100
    page.click('#graph-item-open')
    expect(page.locator('#title')).to_have_value('Desktop release')


def check_spelling_interactions(page):
    menu = page.locator(".spell-suggestions")
    paragraph = page.locator(".notion-doc p").first
    editor = page.locator(".notion-doc")
    spell_requests = []

    def on_request(request):
        if request.url.endswith("/api/spelling"):
            spell_requests.append((request.url, request.post_data_json))

    page.on("request", on_request)
    make_note(page, "Spelling interactions", "recieve")
    page.wait_for_timeout(400)
    assert spelling_marks(page) == []
    assert not any("recieve" in body.get("words", []) for _, body in spell_requests)
    expect(menu).to_be_hidden()
    page.keyboard.press("Space")
    page.wait_for_function("""() => [...(CSS.highlights.get('mm-spelling') || [])]
        .map(range => range.toString()).join() === 'recieve'""")
    expect(menu).to_be_hidden()
    assert editor.evaluate("el => !el.spellcheck && el.getAttribute('autocorrect') === 'off'")
    assert page.locator(".spell-overlay").count() == 0
    assert editor.evaluate("el => getComputedStyle(el, '::highlight(mm-spelling)').textDecorationStyle") == "dotted"
    original = paragraph.text_content()
    click_spelling_mark(page, "recieve")
    expect(menu.get_by_role("button").first).to_have_text("receive")
    assert paragraph.text_content() == original
    page.keyboard.press("Escape")
    expect(menu).to_be_hidden()
    assert paragraph.text_content() == original
    click_spelling_mark(page, "recieve")
    expect(menu).to_be_visible()
    page.click("#reader-path")
    expect(menu).to_be_hidden()
    assert paragraph.text_content() == original
    click_spelling_mark(page, "recieve")
    menu.get_by_role("button", name="receive", exact=True).click()
    expect(paragraph).to_have_text("receive")
    page.keyboard.press("Control+z")
    expect(paragraph).to_have_text("recieve")
    page.keyboard.press("Meta+Shift+z")
    expect(paragraph).to_have_text("receive")

    make_note(page, "Single letter corrections", "Speling,")
    suffix = 4
    select_chars(page, suffix, suffix + 3)
    page.locator('#bubble-bar [data-cmd="bold"]').click()
    page.keyboard.press("End")
    page.wait_for_timeout(250)
    expect(paragraph).to_have_text("Speling,")
    page.keyboard.press("Space")
    expect(paragraph).to_have_text("Spelling,")
    expect(paragraph.locator("b, strong")).to_have_text("ing")
    correction = page.get_by_role("button", name="Undo correction to Spelling")
    expect(correction).to_be_visible()
    correction.click()
    expect(paragraph).to_have_text("Speling,")
    page.keyboard.press("Control+z")
    expect(paragraph).to_have_text("Spelling,")
    expect(menu).to_be_hidden()
    expect(page.locator("#note-undo")).to_be_enabled()
    page.keyboard.press("Control+z")
    expect(paragraph).to_have_text("Speling,")
    expect(paragraph.locator("b, strong")).to_have_text("ing")
    page.keyboard.press("Control+Shift+z")
    expect(paragraph).to_have_text("Spelling,")
    page.keyboard.press("End")
    page.keyboard.type(" librery")
    page.keyboard.press("Space")
    page.keyboard.type("today")
    expect(paragraph).to_have_text("Spelling, library today")

    language = page.locator("#language-menu summary")
    if not language.is_visible():
        page.locator("#file-menu summary").click()
    language.click()
    expect(page.locator("#spell-toggle")).to_have_text("English spelling")
    expect(page.locator("#spell-language")).to_have_count(0)
    page.click("#reader-path")
    mixed = "Hello world! Salom, bugun. This is spelingg, please. It is qzxqzxqz. "
    make_note(page, "Mixed spelling and formatting", mixed)
    start = mixed.index("spelingg")
    select_chars(page, start, start + len("spelingg"))
    page.locator('#bubble-bar [data-cmd="bold"]').click()
    expect(paragraph.locator("b, strong")).to_have_text("spelingg")
    page.click("#reader-path")
    page.wait_for_function("""() => {
        const words = [...(CSS.highlights.get('mm-spelling') || [])].map(range => range.toString());
        return words.includes('spelingg') && words.includes('qzxqzxqz');
    }""")
    allowed = {"spelingg", "qzxqzxqz"}
    marks = spelling_marks(page)
    assert set(word.lower() for word in marks) <= allowed, (marks, paragraph.inner_html())
    with page.expect_response(lambda response: response.url.endswith("/api/spelling") and
                              response.request.post_data_json == {"action": "suggest", "word": "qzxqzxqz"}) as lookup:
        click_spelling_mark(page, "qzxqzxqz")
    assert lookup.value.json() == {"suggestions": []}
    expect(menu).to_be_hidden()
    make_note(page, 'Separate suggestions', 'This is a sinple test. ')
    page.click('#reader-path')
    page.wait_for_function("""() => [...(CSS.highlights.get('mm-spelling') || [])]
        .some(range => range.toString() === 'sinple')""")
    click_spelling_mark(page, 'sinple')
    expect(menu.get_by_role('button')).to_have_count(4)
    suggestions = menu.get_by_role('button').all()
    assert len({round(suggestion.bounding_box()['y']) for suggestion in suggestions}) == len(suggestions)
    page.locator('#notes').get_by_role('button', name='Mixed spelling and formatting', exact=True).click()
    page.wait_for_function("""() => [...(CSS.highlights.get('mm-spelling') || [])]
        .some(range => range.toString() === 'spelingg')""")
    click_spelling_mark(page, "spelingg")
    expect(menu.get_by_role("button").first).to_have_text("spelling")
    original = paragraph.text_content()
    menu.get_by_role("button", name="spelling", exact=True).click()
    assert paragraph.text_content() == original.replace("spelingg", "spelling")
    expect(paragraph.locator("b, strong")).to_have_text("spelling")
    page.click("#note-undo")
    expect(paragraph).to_have_text(mixed.strip())
    expect(paragraph.locator("b, strong")).to_have_text("spelingg")
    page.wait_for_function("""() => [...(CSS.highlights.get('mm-spelling') || [])]
        .some(range => range.toString() === 'spelingg')""")
    click_spelling_mark(page, "spelingg")
    expect(menu).to_be_visible()
    if not language.is_visible():
        page.locator("#file-menu summary").click()
    language.click()
    page.locator("#spell-toggle").click()
    expect(menu).to_be_hidden()
    assert spelling_marks(page) == []
    expect(page.locator("#spell-toggle")).to_have_attribute("aria-checked", "false")
    assert all(url.startswith("http://127.0.0.1:") for url, _ in spell_requests)
    page.remove_listener("request", on_request)
    page.locator("#spell-toggle").click()
    page.click("#reader-path")
    make_note(page, "Uzbek and English", "Salom bugun kitobimni o'qiyapman. You will recieve a message. ")
    page.click("#reader-path")
    page.wait_for_function("""() => [...(CSS.highlights.get('mm-spelling') || [])]
        .some(range => range.toString() === 'recieve')""")
    assert spelling_marks(page) == ["recieve"]
    expect(paragraph).to_have_text("Salom bugun kitobimni o'qiyapman. You will recieve a message.")


def main():
    server, url = boot(seed=False)
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv('QA_BROWSER'))
            page = browser.new_page(viewport={'width': 1440, 'height': 900})
            page.goto(url)
            page.wait_for_selector('#password:enabled')
            page.fill('#password', PASSWORD)
            page.fill('#confirmation', PASSWORD)
            page.click('#unlock-button')
            expect(page.locator('#workspace')).to_be_visible()
            make_note(page, 'Crime workspace test', 'The speling needs correction. Please recieve a message.')
            language = page.locator('#language-menu summary')
            if not language.is_visible():
                page.locator('#file-menu summary').click()
            language.click()
            if page.locator('#spell-toggle').get_attribute('aria-checked') != 'true':
                page.locator('#spell-toggle').click()
            page.click('#reader-path')
            expect(page.locator('#language-menu')).not_to_have_attribute('open', '')
            page.wait_for_function("""() => {
              const marks=CSS.highlights?.get('mm-spelling');
              return marks && [...marks].map(r=>r.toString()).join(',')==='speling,recieve';
            }""")
            expect(page.locator('.notion-doc p').first).to_have_text('The speling needs correction. Please recieve a message.')
            page.click('#cycle-cover')
            expect(page.locator('.cover-choice')).to_have_count(41)
            assert page.locator('.cover-choice img').count() == 40
            page.fill('#cover-search', 'Rainy day')
            expect(page.locator('#cover-empty')).to_be_visible()
            page.fill('#cover-search', 'Meeting notes')
            expect(page.locator('.cover-choice.cov-26')).to_be_visible()
            page.fill('#cover-search', 'Travel & adventure')
            expect(page.locator('.cover-choice')).to_have_count(1)
            page.locator('.cover-choice.cov-4').click()
            page.wait_for_function("() => document.querySelector('#note-cover-image').naturalWidth > 0")
            expect(page.locator('#note-cover-image')).to_have_attribute('src', '/assets/covers/cov-4.webp')
            page.click('#cycle-cover')
            page.fill('#cover-search', 'Psychology & reflection')
            expect(page.locator('.cover-choice')).to_have_count(1)
            page.locator('.cover-choice.cov-40').click()
            expect(page.locator('#note-cover')).to_have_class('note-cover cov-40')
            expect(page.locator('#note-cover-image')).to_have_attribute('src', '/assets/covers/cov-40.webp')
            page.wait_for_function("() => document.querySelector('#note-cover-image').naturalWidth > 0")
            cover = page.locator('#note-cover-image')
            assert cover.evaluate("img => Math.abs(img.clientWidth / img.clientHeight - img.naturalWidth / img.naturalHeight) < .04 && img.clientWidth <= img.naturalWidth")
            page.evaluate("""() => {
                const editor = document.querySelector('.notion-doc');
                editor.focus();
                window.getSelection().collapse(editor.querySelector('p').firstChild, 21);
            }""")
            card = attach_in_note(page, 'example.txt', b'Original attachment')
            assert card.evaluate("el => el.parentElement.previousElementSibling.textContent === 'The speling needs cor'")
            assert card.evaluate("el => el.parentElement.nextElementSibling.textContent.startsWith('rection.')")
            card.get_by_role('button', name='example.txt', exact=True).click()
            expect(card.locator('.note-file-preview')).to_contain_text('Original attachment')
            card.get_by_role('button', name='Edit text', exact=True).click()
            card.get_by_label('File text').fill('Edited attachment')
            card.get_by_role('button', name='Save changes', exact=True).click()
            expect(card.locator('.note-file-preview')).to_contain_text('Edited attachment')
            expect(page.locator('#viewer-panel')).to_be_hidden()
            expect(card).to_be_visible()
            card.locator('.note-file-menu summary').click()
            page.locator('.note-file-card .note-file-remove').click()
            expect(page.locator('.notion-doc .note-file-card')).to_have_count(0)
            page.click('#open-templates')
            expect(page.locator('#template-grid .template-card')).to_have_count(28)
            page.fill('#template-search', 'Career development plan')
            expect(page.locator('#template-grid .template-card')).to_have_count(1)
            page.locator('#template-grid .template-card').click()
            expect(page.locator('#title')).to_have_value(re.compile(r'^Career development plan'))
            expect(page.locator('.notion-doc')).to_contain_text('Skill gap')
            page.locator('#notes').get_by_role('button', name='Crime workspace test', exact=True).click()
            expect(page.locator('#title')).to_have_value('Crime workspace test')
            expect(page.locator('#note-cover')).to_have_class('note-cover cov-40')
            for w,h in [(1440,900),(1280,390),(1000,650),(900,600),(768,550),(540,600),(390,844),(360,450)]:
                page.set_viewport_size({'width':w,'height':h})
                page.wait_for_timeout(150)
                expect(page.locator('#font-size-select')).to_be_visible()
                result = page.evaluate("""() => {
                  const r = id => document.getElementById(id).getBoundingClientRect();
                  const path=document.querySelector('#reader-path');
                  return {document:document.documentElement.scrollWidth, stage:r('reading-panel').right,
                    size:r('font-size-select').right, path:path.clientWidth>=path.scrollWidth,
                    tab:!!document.querySelector('.note-tab:has(button[aria-pressed=true]) > .tab-close')};
                }""")
                assert result['document']<=w+1 and result['stage']<=w+1 and result['size']<=w+1 and result['path'] and result['tab'], (w,h,result)
                if page.locator('#note-more').is_visible():
                    page.locator('#note-more summary').click()
                    expect(page.locator('#note-more-actions #note-history')).to_be_visible()
                    bounds = page.locator('#note-more-actions').bounding_box()
                    assert bounds['x']>=0 and bounds['x']+bounds['width']<=w+1 and bounds['y']+bounds['height']<=h+1, (w,h,bounds)
                    page.click('#reader-path')
                    expect(page.locator('#note-more-actions')).to_be_hidden()
                if not page.locator('.library').is_visible():
                    page.click('#toggle-sidebar')
                scroll = page.locator('.library').evaluate("""el=>{
                  const m=el.querySelector('.library-scroll'), a=el.querySelector('.sidebar-top'), b=el.querySelector('.sidebar-bottom');
                  const top=a.getBoundingClientRect().top,bottom=b.getBoundingClientRect().bottom;
                  m.scrollTop=10000;
                  return {outer:el.scrollTop, fixed:top===a.getBoundingClientRect().top&&bottom===b.getBoundingClientRect().bottom, bottom};
                }""")
                assert scroll['outer']==0 and scroll['fixed'] and scroll['bottom']<=h+1, (w,h,scroll)
                if w<=1000:
                    page.click('#toggle-inspector')
                    expect(page.locator('.library')).to_be_hidden()
                    expect(page.locator('.editor')).to_be_visible()
                    page.click('#toggle-inspector')
            page.set_viewport_size({'width':1440,'height':900})
            if not page.locator("#nav-home").is_visible():
                page.click("#toggle-sidebar")
            check_spelling_interactions(page)
            check_editable_documents(page)
            check_complex_materials(page)
            check_graph_workspace(page)
            browser.close()
            print('PASS spelling, attachments, DOCX/PDF editing, covers, and the responsive graph workspace')
    finally:
        server.terminate()
        server.wait(timeout=10)


if __name__=='__main__':
    main()

"""Real Chromium regression for V51 responsive note chrome and offline spelling."""
import os
import re
from playwright.sync_api import expect, sync_playwright
from layout_v23 import boot
from inline_format_v45 import make_note, select_chars, PASSWORD


def spelling_marks(page):
    return page.evaluate("() => [...(CSS.highlights.get('mm-spelling') || [])].map(range => range.toString())")


def click_spelling_mark(page, word):
    x, y = page.evaluate("""word => {
        const range = [...CSS.highlights.get('mm-spelling')].find(range => range.toString() === word);
        const {left, top, width, height} = range.getBoundingClientRect();
        return [left + width / 2, top + height / 2];
    }""", word)
    page.mouse.click(x, y)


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
    page.locator('#ribbon-tab-text').click()
    select_chars(page, suffix, suffix + 3)
    bold = page.locator('#ribbon-text [data-note-format="bold"]')
    expect(bold).to_be_visible()
    expect(bold).to_be_enabled()
    bold.click()
    expect(paragraph.locator("b, strong")).to_have_text("ing")
    page.keyboard.press("End")
    page.wait_for_timeout(250)
    expect(paragraph).to_have_text("Speling,")
    page.keyboard.press("Space")
    expect(paragraph).to_have_text("Spelling,")
    expect(paragraph.locator("b, strong")).to_have_text("ing")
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

    # Auto-language mode intentionally does not spell-check an Uzbek clause
    # or an isolated unknown token without English context. Give the English
    # misspellings a clearly English clause and retain a separate Uzbek clause.
    # Both unknown words must still be checked by the actual local dictionary.
    mixed = "Hello world! Salom, bugun yaxshi. Please check the spelingg and qzxqzxqz. "
    mixed_request_start = len(spell_requests)
    make_note(page, "Mixed spelling and formatting", mixed)
    start = mixed.index("spelingg")
    page.locator('#ribbon-tab-text').click()
    select_chars(page, start, start + len("spelingg"))
    bold = page.locator('#ribbon-text [data-note-format="bold"]')
    expect(bold).to_be_visible()
    expect(bold).to_be_enabled()
    bold.click()
    expect(paragraph.locator("b, strong")).to_have_text("spelingg")
    page.click("#reader-path")
    page.wait_for_function("""() => {
        const words = [...(CSS.highlights.get('mm-spelling') || [])].map(range => range.toString());
        return words.includes('spelingg') && words.includes('qzxqzxqz');
    }""")
    marks = spelling_marks(page)
    assert set(word.lower() for word in marks) == {"spelingg", "qzxqzxqz"}, (marks, paragraph.inner_html())
    uzbek = {"salom", "bugun", "yaxshi"}
    submitted = {word.lower() for _, body in spell_requests[mixed_request_start:]
                 for word in body.get("words", [body["word"]] if "word" in body else [])}
    assert not submitted & uzbek, submitted
    # Verify the actual language filter, including the original ambiguous case.
    language_checks = page.evaluate("""async () => {
        const {acceptsEnglish} = await import('/spelling.js');
        return [
            acceptsEnglish('spelingg', 'bugun spelingg', 'auto'),
            acceptsEnglish('qzxqzxqz', 'qzxqzxqz', 'auto'),
            acceptsEnglish('spelingg', 'Please check the spelingg and qzxqzxqz', 'auto'),
            acceptsEnglish('qzxqzxqz', 'Please check the spelingg and qzxqzxqz', 'auto'),
            acceptsEnglish('salom', 'Please check the salom', 'en')
        ];
    }""")
    assert language_checks == [False, False, True, True, False], language_checks
    with page.expect_response(lambda response: response.url.endswith("/api/spelling") and
                              response.request.post_data_json == {"action": "suggest", "word": "qzxqzxqz"}) as lookup:
        click_spelling_mark(page, "qzxqzxqz")
    assert lookup.value.json() == {"suggestions": []}
    expect(menu).to_be_hidden()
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
    language = page.locator("#language-menu summary")
    if not language.is_visible():
        page.locator("#file-menu summary").click()
    language.click()
    page.locator("#spell-toggle").click()
    expect(menu).to_be_hidden()
    assert spelling_marks(page) == []
    expect(page.locator("#spell-toggle")).to_have_attribute("aria-checked", "false")
    assert all(url.startswith("http://127.0.0.1:") for url, _ in spell_requests)
    page.remove_listener("request", on_request)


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
            page.locator('#attachment-file').set_input_files({'name': 'example.txt', 'mimeType': 'text/plain', 'buffer': b'V51 attachment'})
            # V54 attaches text documents at the saved note cursor, not in
            # the legacy list. Assert actual visible document content.
            embedded = page.locator('.notion-doc .n-file-slot .note-document-block[data-file-name="example.txt"]')
            expect(embedded).to_have_count(1, timeout=20000)
            expect(embedded.locator('.note-document-content')).to_be_visible()
            expect(embedded.locator('.note-document-content')).to_contain_text('V51 attachment')
            # Move the same attachment to Trash using the note inspector.
            page.locator('#ribbon-tab-insert').click()
            page.locator('#note-attachments').click()
            remove = page.locator('#files').get_by_role('button', name='Move example.txt to Trash', exact=True)
            expect(remove).to_be_visible()
            with page.expect_response(lambda response: response.url.endswith('/api/trash') and
                                      response.request.method == 'POST') as moved:
                remove.click()
            assert moved.value.ok, moved.value.text()
            expect(embedded).to_have_count(0)
            expect(remove).to_have_count(0)
            if page.locator('aside.editor').is_visible():
                page.locator('#toggle-inspector').click()
            page.locator('#ribbon-tab-text').click()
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
            browser.close()
            print('PASS V51 spelling, attachments, templates, covers, menus and eight window sizes')
    finally:
        server.terminate()
        server.wait(timeout=10)


if __name__=='__main__':
    main()

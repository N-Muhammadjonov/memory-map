"""Real Chromium regression for V51 responsive note chrome and offline spelling."""
import os
import re
from playwright.sync_api import expect, sync_playwright
from layout_v23 import boot
from inline_format_v45 import make_note, PASSWORD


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
            page.fill('#cover-search', 'Dreams and reflection')
            expect(page.locator('.cover-choice')).to_have_count(1)
            page.locator('.cover-choice.cov-40').click()
            expect(page.locator('#note-cover')).to_have_class('note-cover cov-40')
            expect(page.locator('#note-cover-symbol')).to_have_text('🌙')
            page.locator('#attachment-file').set_input_files({'name': 'example.txt', 'mimeType': 'text/plain', 'buffer': b'V51 attachment'})
            expect(page.locator('#inline-file-list .note-file-preview')).to_contain_text('V51 attachment')
            page.locator('.note-file-card .note-file-remove').click()
            expect(page.locator('#inline-file-list .note-file-card')).to_have_count(0)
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
            browser.close()
            print('PASS V51 spelling, attachments, templates, covers, menus and eight window sizes')
    finally:
        server.terminate()
        server.wait(timeout=10)


if __name__=='__main__':
    main()

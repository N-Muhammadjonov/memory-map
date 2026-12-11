"""V54 maintenance: actual editor markup/CSS, overlay scrollbar clearance and caret/scroll regression."""
import os
from pathlib import Path
import re
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
WEB = ROOT / 'web'
TASKS = '- [ ] Reading at least 5 pages\n- [x] 30 day plan continue\n- [ ] Writing lesson\n- [x] Vocabulary topic pack CRIME\n- [ ] '


def editor_bundle():
    # Run the real JavaScript modules without the app bootstrap, vault API or
    # math renderer. The fixture only needs editor and folder functionality.
    seen, blocks = set(), []
    def add(name):
        if name in seen:
            return
        seen.add(name)
        if name == 'vendor/katex.mjs':
            blocks.append("modules['vendor/katex.mjs']={default:{render(){},renderToString(){return ''}}};")
            return
        source = (WEB / name).read_text(encoding='utf-8').replace('import.meta.url', '"https://audit.invalid/"')
        exports = []
        def imported(match):
            spec, dep = match[1], match[2]
            dep = str(Path(name).parent / dep.split('?', 1)[0].lstrip('/')).removeprefix('./')
            add(dep)
            return f'const {spec} = modules[{dep!r}]' + (';' if spec.startswith('{') else '.default;')
        source = re.sub(r'^import\s+(\{[\s\S]*?\}|[\w$]+)\s+from\s+["\']([^"\']+)["\'];', imported, source, flags=re.M)
        def exported(match):
            exports.append(match[2])
            return match[1] + ' ' + match[2]
        source = re.sub(r'^export\s+(async function|function|const|let|class)\s+([\w$]+)', exported, source, flags=re.M)
        assert not re.search(r'^import |^export ', source, re.M), name
        blocks.append(f'modules[{name!r}]=(()=>{{\n{source}\nreturn {{{",".join(exports)}}};}})();')
    add('notion-editor.js'); add('folder.js')
    return 'window.modules={};\n' + '\n'.join(blocks)


def run(page):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    full = (WEB / 'index.html').read_text(encoding='utf-8')
    body = re.search(r'<body[^>]*>([\s\S]*)</body>', full, re.I).group(1)
    body = re.sub(r'<script\b[^>]*>[\s\S]*?</script>', '', body, flags=re.I)
    page.set_content('<!doctype html><html><head><style>'+(WEB/'styles.css').read_text(encoding='utf-8')+'</style></head><body>'+body+'</body></html>')
    page.evaluate("""()=>{for(const name of ['localStorage','sessionStorage']){const m=new Map();Object.defineProperty(window,name,{configurable:true,value:{getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),clear:()=>m.clear()}})}}""")
    page.add_script_tag(content=editor_bundle())
    page.evaluate('''tasks => {
      const $ = id => document.getElementById(id);
      const {NotionEditor} = modules['notion-editor.js'];
      const {folderTree} = modules['folder.js'];
      $('gate').hidden = true; $('workspace').hidden = false; $('reading-panel').hidden = false;
      for (const el of document.querySelector('.stage').children) if (el.id && el.id !== 'reading-panel' && el !== $('reading-panel') && el.matches('article,section')) el.hidden = true;
      window.fixtureClicks = [];
      const row = n => {
        const li = document.createElement('li'); li.className='sidebar-note-row';
        const open = document.createElement('button'); open.className='sidebar-note-open';
        const name = document.createElement('span'); name.textContent=n.title; open.append(name);
        const pin = document.createElement('button'); pin.className='sidebar-note-pin'; pin.textContent='☆'; pin.setAttribute('aria-label','Pin '+n.title);
        pin.onclick=()=>fixtureClicks.push(n.id); li.append(open,pin); return li;
      };
      const data = Array.from({length:40},(_,i)=>({id:i,title:'Long note title number '+i,path:i<8?'Folder/Child/'+i+'.md':undefined}));
      folderTree($('notes'), data, row, null, new Set(['Folder','Folder/Child']), false, (header,items,path)=>{
        const menu=document.createElement('button'); menu.className='folder-menu-button'; menu.textContent='⋯'; menu.setAttribute('aria-label','Folder menu '+path);
        menu.onclick=e=>{e.preventDefault();e.stopPropagation();fixtureClicks.push(path)}; header.append(menu);
      });
      const ed = new NotionEditor($('notion-editor'),$('slash-popover'),$('bubble-bar'),{getNotes:()=>[],getMindMaps:()=>[],resolveImage:()=>null,onChange:()=>{},spellcheck:false});
      window.ed=ed;
      window.setTasks=()=>ed.setValue(tasks);
      setTasks();
      $('title').value='UI regression';
      for(const tab of document.querySelectorAll('[data-ribbon-tab]')) tab.addEventListener('click',()=>{
        for(const control of document.querySelectorAll('[data-ribbon-tab]')){
          const selected=control===tab;control.setAttribute('aria-selected',String(selected));$(control.getAttribute('aria-controls')).hidden=!selected;
        }
        $('note-ribbon').dataset.ribbonActive=tab.dataset.ribbonTab;
      });
    }''', TASKS)
    page.locator('#library-scroll').evaluate('e=>e.scrollTop=e.scrollHeight/2')
    pin = page.locator('#notes .sidebar-note-pin').nth(17)
    pin.scroll_into_view_if_needed()
    # Explicitly simulate a 16 px overlay scrollbar even when the test engine
    # uses classic scrollbars. Every interactive row must stay to its left.
    for control in (pin, page.locator('.folder-menu-button').first):
        control.scroll_into_view_if_needed()
        result = control.evaluate('''el=>{const scroller=el.closest('.library-scroll');const box=el.getBoundingClientRect(),r=scroller.getBoundingClientRect();return {clear:r.right-box.right,hit:el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))}}''')
        assert result['clear'] >= 16 and result['hit'], result
        control.click()
    assert page.evaluate('fixtureClicks.length') == 2
    print('PASS overlay scrollbar clearance, favorites and folder menu hit targets')

    # Click a completed checkbox, then type immediately. This must not insert
    # text outside its task span or move the caret under the checkbox.
    done = page.locator('.n-todo').nth(1)
    done.locator('input').click()
    expect(done.locator('input')).not_to_be_checked()
    assert done.locator('span').evaluate('e=>e.contains(getSelection().anchorNode)')
    page.keyboard.type(' now')
    expect(done.locator('span')).to_have_text('30 day plan continue now')
    assert '30 day plan continue now' in page.evaluate('ed.getValue()')
    # Exercise real boundary selections returned by WebKit at both ends of
    # a nonempty row. Typing must be placed in the span, not in the LI.
    for index, offset, typed, expected in [(0,0,'X ','X Reading at least 5 pages'),(2,2,' done','Writing lesson done')]:
        page.evaluate('''([i,offset])=>{ed.doc.focus();const li=ed.doc.querySelectorAll('.n-todo')[i];getSelection().collapse(li,offset);ed.syncEmptyCaret()}''',[index,offset])
        row=page.locator('.n-todo').nth(index)
        assert row.locator(':scope > span').evaluate('e=>e.contains(getSelection().anchorNode)')
        page.keyboard.type(typed)
        expect(row.locator(':scope > span')).to_have_text(expected)
        assert row.evaluate("el=>[...el.childNodes].every(n=>n.nodeType===1)")
    empty = page.locator('.n-todo').last.locator(':scope > span')
    empty.click(position={'x':4,'y':4})
    expect(empty).to_have_attribute('data-empty-caret','')
    page.keyboard.type('new task')
    expect(empty).to_have_text('new task')
    page.keyboard.press('End');page.keyboard.press('Enter');page.keyboard.type('another task')
    expect(page.locator('.n-todo').last.locator(':scope > span')).to_have_text('another task')
    snapshot=page.evaluate('ed.getValue()')
    page.evaluate('snapshot=>ed.setValue(snapshot)',snapshot)
    assert page.evaluate('ed.getValue()')==snapshot
    page.evaluate('ed.setValue("- [x] locked",true)')
    expect(page.locator('.n-todo input')).to_be_disabled()
    page.evaluate('setTasks()')
    print('PASS checkbox toggling, caret normalization, typing, Enter, read-only and Markdown round-trip')

    # Use long content so that the editor actually scrolls beneath the ribbon.
    page.evaluate('ed.setValue(Array.from({length:90},(_,i)=>"- [ ] Task "+i).join("\\n"))')
    for width,height in [(1536,960),(1200,800),(1100,650),(1000,650),(768,550),(540,600),(390,844),(360,450),(844,390)]:
        page.set_viewport_size({'width':width,'height':height})
        for sidebar,inspector in [(False,False),(True,False),(True,True)]:
            page.evaluate('''([sidebar,inspector])=>{const w=document.querySelector('#workspace');w.classList.toggle('sidebar-closed',!sidebar);w.classList.toggle('inspector-closed',!inspector)}''',[sidebar,inspector])
            for tab in ('text','insert','draw','layout','review','view'):
                page.locator('#ribbon-tab-'+tab).evaluate('e=>e.click()')
                result=page.evaluate('''()=>{const q=s=>document.querySelector(s),r=e=>e.getBoundingClientRect();const header=q('#reading-panel>.note-bar'),note=q('#reading-panel>.note-page'),progress=q('#reading-panel>.reading-progress');const before=r(header);note.scrollTop=note.scrollHeight;const a=r(header),b=r(note),p=r(progress);return {headerHeight:a.height,noteHeight:b.height,overlap:a.bottom-b.top,progress:p.height,scrolled:note.scrollTop,headerStable:Math.abs(a.top-before.top)<1,docWidth:document.documentElement.scrollWidth,viewport:innerWidth}}''')
                assert result['noteHeight']>=40 and result['overlap']<=0.5 and result['progress']>=1 and result['scrolled']>0 and result['headerStable'] and result['docWidth']<=width+1,(width,height,sidebar,inspector,tab,result)
    print('PASS ribbon/note scroll separation at nine sizes, three panel configurations and six tabs')
    assert not errors,errors


def main():
    with sync_playwright() as p:
        engine=os.getenv('MEMORYMAP_UI_ENGINE','chromium')
        opts={'executable_path':os.environ['QA_BROWSER']} if os.getenv('QA_BROWSER') else {}
        browser=getattr(p,engine).launch(**opts)
        try:
            page=browser.new_page(viewport={'width':1536,'height':960},reduced_motion='reduce')
            run(page)
        finally:
            browser.close()


if __name__=='__main__':
    main()

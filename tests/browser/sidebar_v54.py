"""Component browser regression: real editor/sidebar code, test API and no math rendering."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json, re, os
root=Path(__file__).resolve().parents[2]
web=root/'web'
html='''<!doctype html><html><head><link rel="stylesheet" href="/styles.css"><style>body{margin:20px}.notes{list-style:none;padding:0;width:260px}.fixture{display:grid;grid-template-columns:280px 1fr;gap:20px}.notion-doc{min-height:400px;width:100%}.fixture-editor{width:700px}#trash{margin-top:20px}</style></head><body><div class="fixture"><div><input id="search"><h3>Favorites</h3><ul class="notes" id="pinned-notes"></ul><h3>Notes</h3><ul class="notes" id="notes"></ul><button id="trash">Trash</button></div><div class="fixture-editor"><div id="editor"></div><div id="slash" hidden></div><div id="bubble" hidden></div></div></div><script type="module" src="/fixture.js"></script></body></html>'''
app=(web/'app.js').read_text(); a=app.index('let sidebarDrag = null, sidebarReorderPending = false;'); b=app.index('function makeTrashDraggable',a); component=app[a:b]
fixture='''import {NotionEditor} from '/notion-editor.js';
import {TrashDrop} from '/trash-drop.js';
import {folderTree,sortSidebarNotes,canReorderSidebarNote} from '/folder.js';
const $=id=>document.getElementById(id);
const state={unlocked:true,trash:false,tag:null,session:1,refreshSequence:0,data:{nodes:[{id:'a',title:'Alpha',pinned:true},{id:'b',title:'Beta',pinned:true},{id:'c',title:'Gamma',pinned:false},{id:'d',title:'Delta',pinned:false},{id:'e',title:'Epsilon',pinned:false,path:'Folder/E.md'},{id:'f',title:'Zeta',pinned:false,path:'Folder/F.md'}],noteOrder:{pinned:['a','b'],notes:['c','d','e','f']}}};
const changes=[], errors=[], trashMoves=[];
function button(text,callback,options={}){const btn=document.createElement('button');btn.type='button';btn.textContent=text;btn.title=options.title||'';if(options.pressed!==undefined)btn.setAttribute('aria-pressed',String(options.pressed));btn.addEventListener('click',callback);return btn;}
async function run(fn){try{await fn()}catch(e){errors.push(String(e));}}
async function request(path,options){changes.push(options.body);const {id,target,before}=options.body;const n=state.data.nodes.find(x=>x.id===id);const group=state.data.noteOrder[n.pinned?'pinned':'notes'];group.splice(group.indexOf(id),1);group.splice(group.indexOf(target)+(before?0:1),0,id);return {order:structuredClone(state.data.noteOrder)}}
async function refresh(){renderGraph()}
async function togglePin(id,pin){const n=state.data.nodes.find(x=>x.id===id);n.pinned=pin;for(const group of Object.values(state.data.noteOrder)){const i=group.indexOf(id);if(i>=0)group.splice(i,1);}state.data.noteOrder[pin?'pinned':'notes'].push(id);renderGraph()}
function openNote(){}
const trashDrag=new TrashDrop([$('trash')],()=>true,entry=>trashMoves.push(entry));
'''+component+'''
function renderGraph(){const {nodes,noteOrder}=state.data; $('pinned-notes').replaceChildren(...sortSidebarNotes(nodes.filter(n=>n.pinned),noteOrder,true).map(sidebarRow));folderTree($('notes'),sortSidebarNotes(nodes,noteOrder,false),sidebarRow,null,new Set(['Folder']),false,null,[],n=>!n.pinned)}
renderGraph();
const ed=new NotionEditor($('editor'),$('slash'),$('bubble'),{getNotes:()=>[],onChange:()=>{},getMindMaps:()=>[],resolveImage:()=>null,spellcheck:false});
window.test={ed,state,changes,errors,trashMoves,renderGraph};
ed.setValue('- [ ] Reading at least 5 pages\\n- [ ] 30 day plan continue\\n- [ ]');
'''
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True,args=['--no-sandbox'],**({'executable_path':os.environ['MEMORYMAP_CHROMIUM']} if 'MEMORYMAP_CHROMIUM' in os.environ else {}))
 page=browser.new_page(viewport={'width':1200,'height':850},reduced_motion='reduce')
 errors=[];page.on('pageerror',lambda e:errors.append(e.stack))
 def bundle():
  seen=set(); blocks=[]
  def add(name):
   if name in seen:return
   seen.add(name);source=fixture if name=='fixture.js' else 'export default {render(){},renderToString(){return ""}};' if name=='vendor/katex.mjs' else (web/name).read_text();exports=[]
   source=source.replace('import.meta.url','"https://audit.invalid/"')
   if name=='vendor/katex.mjs':source=source.replace('export default ','return {default:')[:-1]+'};'
   else:
    def imported(m):
     spec,dep=m[1],m[2];dep=str(Path(name).parent/dep.split('?',1)[0].lstrip('/')).removeprefix('./');add(dep)
     return f'const {spec} = modules[{dep!r}]'+(';' if spec.startswith('{') else '.default;')
    source=re.sub(r'^import\s+(\{[\s\S]*?\}|[\w$]+)\s+from\s+["\']([^"\']+)["\'];',imported,source,flags=re.M)
    def exported(m):exports.append(m[2]);return m[1]+' '+m[2]
    source=re.sub(r'^export\s+(async function|function|const|let|class)\s+([\w$]+)',exported,source,flags=re.M)
    assert not re.search(r'^import |^export ',source,re.M),name
    source+='\nreturn {'+','.join(exports)+'};'
   blocks.append(f'modules[{name!r}] = (()=>{{\n{source}\n}})();')
  add('fixture.js');return 'const modules={};\n'+'\n'.join(blocks)
 full=(web/'index.html').read_text()
 body=re.search(r'<body[^>]*>([\s\S]*)</body>',full,re.I).group(1)
 body=re.sub(r'<script\b[^>]*>[\s\S]*?</script>','',body,flags=re.I)
 page.set_content(html.replace('<link rel="stylesheet" href="/styles.css">','<style>'+(web/'styles.css').read_text()+'</style>').replace('<script type="module" src="/fixture.js"></script>','').replace('</body>','<div id="hidden-real-ui" hidden>'+body+'</div></body>'))
 page.evaluate("""()=>{const fixtureIds=[...document.querySelector('.fixture').querySelectorAll('[id]')].map(e=>e.id);for(const el of document.querySelectorAll('#hidden-real-ui [id]'))if(fixtureIds.includes(el.id))el.removeAttribute('id');}""")
 page.evaluate("""()=>{for(const name of ['localStorage','sessionStorage']){const m=new Map();Object.defineProperty(window,name,{configurable:true,value:{getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),clear:()=>m.clear()}})}}""")
 page.add_script_tag(content=bundle());page.wait_for_timeout(250);assert page.evaluate('!!window.test?.ed'),errors
 print('Rendered real editor and sidebar component; API is mocked, KaTeX excluded')
 page.locator('.n-todo > span').last.click(position={'x':5,'y':5});page.wait_for_timeout(150)
 assert page.locator('.n-todo > span').last.get_attribute('data-empty-caret')=='',page.locator('.notion-doc').inner_html()
 assert page.locator('.n-todo > span').last.evaluate("e=>getComputedStyle(e,'::after').width")=='2px'
 page.keyboard.type('New task');assert 'New task' in page.locator('.n-todo > span').last.inner_text()
 assert page.locator('.n-todo > span').last.get_attribute('data-empty-caret') is None
 page.keyboard.press('End');page.keyboard.press('Enter');page.wait_for_timeout(100)
 assert page.locator('.n-todo').count()==4
 assert page.locator('.n-todo > span').last.get_attribute('data-empty-caret')==''
 page.keyboard.type('Fourth');assert 'Fourth' in page.locator('.n-todo > span').last.inner_text();print('PASS checklist empty caret, typing, Enter, new item')
 for tag in ['p','h1','h2','h3','blockquote','li','td','th','summary','code']:
  def content(tag):
   if tag=='li':return '<ul><li><br></li></ul>'
   if tag in ('td','th'):return f'<table><tbody><tr><{tag}><br></{tag}></tr></tbody></table>'
   if tag=='summary':return '<details open><summary><br></summary></details>'
   if tag=='code':return '<pre class="n-code"><code><br></code></pre>'
   return f'<{tag}><br></{tag}>'
  info=page.evaluate('''([html,tag])=>{const ed=test.ed;ed.setEmptyCaret(null);ed.doc.innerHTML=html;ed.doc.focus();const el=ed.doc.querySelector(tag);ed.placeCaretAtStart(el);ed.syncEmptyCaret();return [el.hasAttribute('data-empty-caret'),getComputedStyle(el,'::after').width]}''',[content(tag),tag])
  assert info==[True,'2px'],(tag,info)
 print('PASS empty caret for 10 other block types')
 def order(group):return page.locator(group+' > .sidebar-note-row').evaluate_all('rows=>rows.map(r=>r.dataset.noteId)')
 def drag(a,b,before=True):
  x=page.locator(f'[data-note-id="{a}"] .sidebar-note-open');y=page.locator(f'[data-note-id="{b}"]');box=y.bounding_box();x.drag_to(y,target_position={'x':50,'y':3 if before else box['height']-3});page.wait_for_timeout(180)
 assert order('#pinned-notes')==['a','b'];assert order('#notes')==['c','d']
 drag('d','c');assert order('#notes')==['d','c'],(order('#notes'),page.evaluate('test.changes'))
 drag('b','a');assert order('#pinned-notes')==['b','a']
 n=page.evaluate('test.changes.length');drag('c','b');assert page.evaluate('test.changes.length')==n;assert order('#pinned-notes')==['b','a']
 drag('f','e');assert page.locator('.folder-children > .sidebar-note-row').evaluate_all('rows=>rows.map(r=>r.dataset.noteId)')==['f','e']
 n=page.evaluate('test.changes.length');drag('e','c');assert page.evaluate('test.changes.length')==n
 page.get_by_role('button',name='Pin Gamma').click();assert 'c' in order('#pinned-notes');assert 'c' not in order('#notes');page.get_by_role('button',name='Unpin Gamma').click();assert 'c' not in order('#pinned-notes');assert 'c' in order('#notes')
 page.locator('[data-note-id="c"] .sidebar-note-open').focus();page.keyboard.press('Alt+ArrowUp');page.wait_for_timeout(180);assert order('#notes')==['c','d'];assert page.evaluate('document.activeElement.closest(".sidebar-note-row").dataset.noteId')=='c'
 page.locator('[data-note-id="d"] .sidebar-note-open').drag_to(page.locator('#trash'));assert page.evaluate('test.trashMoves.at(-1)?.id')=='d'
 assert not errors,errors;assert not page.evaluate('test.errors'),page.evaluate('test.errors')
 print('PASS desktop drag order, pinned boundary, folder boundary, pin/unpin, keyboard and Trash')
 browser.close()

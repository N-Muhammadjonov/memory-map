"""Exercise the real V54 spelling and graph modules in a browser.

Run from the repository with Playwright Chromium installed. The tiny HTML
fixture supplies a deterministic spelling response; graph uses real canvas,
pointer events, RAF and projection code. No native backend is simulated as a
passing native launch test.
"""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]


def verify(browser):
    page = browser.new_page(viewport={"width": 1100, "height": 760})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_content("<!doctype html><html><head></head><body></body></html>")
    page.evaluate('''() => {
      document.head.innerHTML = '<style>body{margin:0;background:#15202f;color:#edf3ff;font:24px Arial}#editor{margin:55px;padding:12px;min-height:40px;outline:none;}#editor p{margin:0}.spell-undo{position:fixed}.spell-undo[hidden]{display:none}canvas{width:960px;height:475px;display:block;touch-action:none;}</style>';
      document.body.innerHTML = '<div id="editor" contenteditable="true"><p><br></p></div><canvas id="canvas" tabindex="0"></canvas>';
      document.documentElement.dataset.theme='dark';
    }''')
    page.evaluate('''async source => {
      const {LocalSpelling} = await import(URL.createObjectURL(new Blob([source],{type:'text/javascript'})));
      window.pending = [];
      window.corrections = {speling:'spelling',librery:'library'};
      window.edits = 0;
      window.s = new LocalSpelling(document.querySelector('#editor'),{
        request: (body, signal) => body.action === 'complete'
          ? new Promise(resolve => pending.push({word:body.word,resolve,signal}))
          : Promise.resolve({misspelled:[],suggestions:[]}),
        active:()=>true,commit:()=>{edits++}
      });
      s.setLanguage('en');s.setEnabled(true);
      window.resetText = () => {
        const editor=document.querySelector('#editor');
        editor.innerHTML='<p><br></p>'; editor.focus();
        const range=document.createRange();range.setStart(editor.firstChild,0);range.collapse(true);
        getSelection().removeAllRanges();getSelection().addRange(range);
        s.dismissUndo();pending.length=0;s.schedule();
      };
      window.answer = word => {
        const index=pending.findIndex(p=>p.word===word);
        if(index<0)throw Error('No spelling request for '+word);
        const req=pending.splice(index,1)[0];req.resolve({correction:corrections[word]||null});
      };
      resetText();
    }''', (ROOT / 'web/spelling.js').read_text(encoding='utf-8'))
    undo = page.locator('.spell-undo')
    text = page.locator('#editor')
    def complete(word):
        page.keyboard.type(word+' ')
        page.wait_for_function('(w)=>pending.some(p=>p.word===w)', arg=word)
    def answer(word):
        page.evaluate('(w)=>answer(w)',word)
    def visible():
        page.wait_for_function('!s.undoButton.hidden')
    def hidden():
        assert undo.is_hidden() and page.evaluate('s.undo===null')

    complete('speling'); answer('speling'); visible()
    assert text.inner_text().startswith('spelling')
    page.keyboard.type('n'); hidden()
    page.keyboard.type('ext'); assert text.inner_text().startswith('spelling next'); hidden()
    page.wait_for_timeout(150); hidden()
    # A correction can still be undone immediately, before the next word.
    page.evaluate('resetText()'); complete('speling'); answer('speling'); visible()
    undo.click(); hidden(); assert text.inner_text().startswith('speling')
    page.evaluate('resetText()'); complete('speling'); answer('speling'); visible()
    page.keyboard.press('Backspace'); hidden(); assert text.inner_text().startswith('speling')
    # Late response must never recreate the popup over subsequent typing.
    page.evaluate('resetText()'); complete('speling'); page.keyboard.type('next'); answer('speling')
    page.wait_for_function("document.querySelector('#editor').textContent.includes('spelling')")
    assert text.inner_text().startswith('spelling next'); hidden()
    # New correction creates its own Undo, an older response cannot replace it.
    page.evaluate('resetText()'); complete('speling'); complete('librery'); answer('librery'); visible()
    assert page.evaluate("s.undo.entry.source==='library'")
    answer('speling'); page.wait_for_function("document.querySelector('#editor').textContent.includes('spelling')")
    assert page.evaluate("s.undo.entry.source==='library'")
    page.keyboard.press('Escape'); hidden()
    page.evaluate('resetText()'); complete('speling'); answer('speling'); visible()
    page.keyboard.insert_text('another'); hidden()
    page.evaluate('resetText()'); complete('speling'); answer('speling'); visible()
    page.evaluate("document.querySelector('#editor').dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}))"); hidden()
    page.evaluate("document.querySelector('#editor').dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}))")
    print('Spelling: next word, immediate undo, Backspace, delayed responses, paste/IME and Escape PASS')

    page.evaluate('''async source => {
      const {NoteGraph}=await import(URL.createObjectURL(new Blob([source],{type:'text/javascript'})));
      window.opened=[];window.livingChanges=[];
      const canvas=document.querySelector('#canvas');
      window.g=new NoteGraph(canvas,id=>opened.push(id),()=>{},()=>{},()=>{},
        id=>g.focusNode(id),living=>livingChanges.push(living));
      g.flow=false;g.resize();
      const notes=Array.from({length:12},(_,i)=>({id:'n'+i,title:'Note '+i,group:'g'+(i%3),kind:'note'}));
      const edges=notes.slice(1).map(n=>['n0',n.id]);
      const positions=Object.fromEntries(notes.map((n,i)=>[n.id,[Math.cos(i*.54)*4,Math.sin(i*.54)*4,(i%4-1.5)*1.7]]));
      g.setData(notes,edges,null,['g0','g1','g2'],positions);g.resize();g.draw();
      window.snapshot=()=>({basis:g.basis.flat(),pan:g.pan.slice(),scale:g.scale});
      window.delta=(a,b)=>Math.max(...a.basis.map((x,i)=>Math.abs(x-b.basis[i])),...a.pan.map((x,i)=>Math.abs(x-b.pan[i])),Math.abs(a.scale-b.scale));
      window.centerError=()=>{const p=g.points.find(p=>p.id===g.focusedNode);const [x,y]=g.project(p);const [top,bottom]=g.viewportPadding();return Math.hypot(g.pan[0]+x*g.scale,g.pan[1]+y*g.scale-(top-bottom)/2);};
      window.orthoError=()=>Math.max(...g.basis.flatMap((a,i)=>g.basis.map((b,j)=>Math.abs(a.reduce((n,x,k)=>n+x*b[k],0)-(i===j?1:0)))));
    }''', (ROOT / 'web/graph.js').read_text(encoding='utf-8'))
    page.evaluate('g.toggleLiving()')
    page.wait_for_timeout(90)
    # Direct search/list selection interrupts a living view and starts one flight.
    page.evaluate('window.before=snapshot();g.orbitMomentum=[.07,.05];g.focusNode("n6")')
    assert page.evaluate('g.living && g.orbitMomentum.every(x=>x===0) && livingChanges.at(-1)===true')
    page.wait_for_timeout(160)
    assert page.evaluate('g.flyAnim!==null && delta(before,snapshot())>0.01')
    page.wait_for_function('g.flyAnim===null')
    assert page.evaluate('centerError()<.001 && g.scale>=before.scale && orthoError()<1e-9')
    assert page.evaluate('g.basis.flat().some((x,i)=>Math.abs(x-before.basis[i])>.01)')
    page.evaluate('window.settled=snapshot();g.pointAt(null)')
    page.wait_for_timeout(1000)
    assert page.evaluate('delta(settled,snapshot())<1e-9')
    # Resizing/insets keep a settled node centered, without a second spin.
    page.evaluate("g.canvas.style.width='790px';g.resize();g.setViewportInsets(60,115)")
    assert page.evaluate('centerError()<.001 && orthoError()<1e-9')
    # Native pointer hit, not just a direct method call.
    page.evaluate('g.focusNode("");g.fit();g.draw();window.resumed=snapshot()')
    page.wait_for_function('g.living && delta(resumed,snapshot())>.005')
    page.wait_for_timeout(90)
    x,y,ident = page.evaluate('''()=>{g.draw();const rect=g.canvas.getBoundingClientRect();const p=g.projected.find(p=>p.x>30&&p.x<g.width-30&&p.y>30&&p.y<g.height-30&&g.hit({clientX:p.x+rect.left,clientY:p.y+rect.top})?.id===p.id);return [p.x+rect.left,p.y+rect.top,p.id]}''')
    page.mouse.move(x,y)
    # Hover pauses only temporarily: the selected rotation preference stays on.
    page.wait_for_function('g.hover!==null')
    page.evaluate('window.paused=snapshot()')
    page.wait_for_timeout(250)
    assert page.evaluate('g.living && delta(paused,snapshot())<1e-9')
    page.mouse.move(5,5)
    page.wait_for_function('!g.hover && delta(paused,snapshot())>.005')
    assert page.evaluate('g.living && livingChanges.at(-1)===true')
    # Also clear hover when a sibling overlay takes the pointer.
    x,y,ident = page.evaluate('''()=>{g.draw();const r=g.canvas.getBoundingClientRect();const p=g.projected.find(p=>p.x>40&&p.y>40&&p.x<g.width-40&&p.y<g.height-40&&g.hit({clientX:p.x+r.left,clientY:p.y+r.top})?.id===p.id);return [r.left+p.x,r.top+p.y,p.id]}''')
    page.mouse.move(x,y)
    page.wait_for_function('g.hover!==null')
    page.evaluate('''()=>{window.paused=snapshot();const overlay=document.createElement("div");overlay.id="overlay";Object.assign(overlay.style,{position:"fixed",inset:"0",zIndex:"999"});document.body.append(overlay)}''')
    page.mouse.move(x+1,y+1)
    page.wait_for_function('!g.hover && delta(paused,snapshot())>.005')
    assert page.evaluate('g.living')
    page.evaluate('document.querySelector("#overlay").remove()')
    page.mouse.move(5,5)
    # Turning the mode off deliberately must not be undone by a hover cycle.
    page.evaluate('g.toggleLiving();window.paused=snapshot()')
    x,y,ident = page.evaluate('''()=>{g.draw();const r=g.canvas.getBoundingClientRect();const p=g.projected.find(p=>p.x>40&&p.y>40&&p.x<g.width-40&&p.y<g.height-40&&g.hit({clientX:p.x+r.left,clientY:p.y+r.top})?.id===p.id);return [r.left+p.x,r.top+p.y,p.id]}''')
    page.mouse.move(x,y);page.mouse.move(5,5);page.wait_for_timeout(250)
    assert page.evaluate('!g.living && delta(paused,snapshot())<1e-9')
    page.evaluate('g.toggleLiving()')
    x,y,ident = page.evaluate('''()=>{g.draw();const r=g.canvas.getBoundingClientRect();const p=g.projected.find(p=>p.x>40&&p.y>40&&p.x<g.width-40&&p.y<g.height-40&&g.hit({clientX:p.x+r.left,clientY:p.y+r.top})?.id===p.id);return [r.left+p.x,r.top+p.y,p.id]}''')
    page.mouse.move(x,y)
    page.wait_for_function('g.hover!==null')
    page.evaluate('window.paused=snapshot()')
    page.mouse.down();page.wait_for_timeout(150)
    assert page.evaluate('g.living && delta(paused,snapshot())<1e-9')
    page.mouse.up()
    # Selection pauses rotation until the inspector is closed.
    print('Graph: temporary hover, leave, overlay, explicit off and selection PASS',flush=True)
    page.wait_for_function('(id)=>g.focusedNode===id && g.flyAnim===null',arg=ident)
    assert page.evaluate('g.living && centerError()<.001')
    page.mouse.move(5,5)
    page.evaluate('window.settled=snapshot()')
    page.wait_for_timeout(800)
    assert page.evaluate('delta(settled,snapshot())<1e-9')
    # Closing the inspector uses this exact focus-clear method. Resume only when enabled.
    page.evaluate('g.focusNode("");g.fit();window.resumed=snapshot()')
    page.wait_for_function('g.living && delta(resumed,snapshot())>.005')
    page.evaluate('g.focusNode("n0");g.toggleLiving()')
    page.wait_for_function('g.flyAnim===null')
    page.evaluate('g.focusNode("");g.fit();window.paused=snapshot()')
    page.wait_for_timeout(250)
    assert page.evaluate('!g.living && delta(paused,snapshot())<1e-9')
    page.evaluate('g.focusNode("n0");g.toggleLiving()')
    page.wait_for_function('g.flyAnim===null')
    page.evaluate('window.paused=snapshot()')
    page.wait_for_timeout(250)
    assert page.evaluate('g.living && delta(paused,snapshot())<1e-9')
    page.evaluate('g.focusNode("");window.resumed=snapshot()')
    page.wait_for_function('delta(resumed,snapshot())>.005')
    # A second selection interrupts the first flight; 2D must not rotate.
    page.evaluate('g.focusNode("n1");g.focusNode("n2")')
    page.wait_for_function('g.flyAnim===null')
    assert page.evaluate('g.focusedNode==="n2" && centerError()<.001')
    page.evaluate('g.setMode("2d");window.before=snapshot();g.focusNode("n3")')
    page.wait_for_function('g.flyAnim===null')
    assert page.evaluate('centerError()<.001 && before.basis.every((x,i)=>Math.abs(x-g.basis.flat()[i])<1e-10)')
    # Reduced motion jumps directly to the final, stopped camera state.
    page.evaluate('g.setMode("3d");g.reducedMotion=true;g.focusNode("n4")')
    assert page.evaluate('!g.flyAnim && g.living && centerError()<.001 && orthoError()<1e-9')
    # Drag orbit is still usable, but has no tail spin while a node is selected.
    page.evaluate('g.reducedMotion=false;window.before=snapshot()')
    rect=page.locator('#canvas').bounding_box();sx=rect['x']+20;sy=rect['y']+20
    page.mouse.move(sx,sy);page.mouse.down();page.mouse.move(sx+90,sy+35,steps=6);page.mouse.up()
    page.evaluate('window.settled=snapshot()')
    page.wait_for_timeout(500)
    assert page.evaluate('delta(before,settled)>.01 && delta(settled,snapshot())<1e-9')
    # Measure actual canvas particles across five proportional, balanced batches.
    page.evaluate('''()=>{g.focusNode("");if(g.living)g.toggleLiving();g.flow=true;
      window.setupFlow=count=>{const nodes=Array.from({length:46},(_,i)=>({id:'p'+i,title:'P'+i,group:'g'+i%3,kind:'note'}));const edges=[];for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++)edges.push([nodes[i].id,nodes[j].id]);g.setData(nodes,edges.slice(0,count),null,['g0','g1','g2']);g.fit();cancelAnimationFrame(g.frame);g.frame=0;g.alpha=0;};
      const ctx=g.context,arc=ctx.arc,stroke=ctx.stroke;
      window.particles=time=>{const list=[];let lines=0;ctx.arc=function(x,y,r,...rest){if(r===1.1||r===1.65)list.push([x,y]);return arc.call(this,x,y,r,...rest)};ctx.stroke=function(...args){lines++;return stroke.apply(this,args)};try{g.draw(time)}finally{ctx.arc=arc;ctx.stroke=stroke}return {list,lines}};
      window.checkFlow=count=>{setupFlow(count);const period=4300/1.026,batches=Math.min(5,count),seen=new Set(),sizes=[];let maxErr=0;
        for(let j=0;j<batches;j++){const actual=particles((j+.25)*period),ids=g.links.map((_,i)=>i).filter(i=>Math.floor(g.flowRanks[i]*batches/count)===j);
          if(actual.list.length!==ids.length||actual.lines<count)throw Error('particle or line count');sizes.push(ids.length);
          ids.forEach((i,k)=>{if(seen.has(i))throw Error('repeated edge');seen.add(i);const [a,b]=g.links[i].map(l=>g.projected.find(p=>p.id===l.id));const pos=actual.list[k];maxErr=Math.max(maxErr,Math.hypot(pos[0]-a.x-(b.x-a.x)*.25,pos[1]-a.y-(b.y-a.y)*.25));});}
        const start=particles(period*.2).list,end=particles(period*(batches+.2)).list;
        if(start.length!==end.length||start.some((p,i)=>Math.hypot(p[0]-end[i][0],p[1]-end[i][1])>1e-6))throw Error('cycle');
        const later=particles(period*.2+4300/1.08*.25).list,i=g.flowRanks.findIndex(rank=>Math.floor(rank*batches/count)===0),[a,b]=g.links[i].map(l=>g.projected.find(p=>p.id===l.id)),d=[b.x-a.x,b.y-a.y];
        const ratio=((later[0][0]-start[0][0])*d[0]+(later[0][1]-start[0][1])*d[1])/(d[0]**2+d[1]**2)/.25;
        return {seen:seen.size,sizes,maxErr,ratio};};}''')
    for count in (1, 2, 3, 4, 5, 19, 20, 21, 100, 200, 276, 1000):
        result = page.evaluate('(count)=>checkFlow(count)', count)
        assert result['seen'] == count and result['maxErr'] < 1e-6, result
        assert abs(result['ratio']-.95) < 1e-8, result
        assert len(result['sizes']) == min(5, count), result
        assert max(result['sizes']) <= (count+4)//5 and max(result['sizes'])-min(result['sizes']) <= 1, result
    page.evaluate('g.focusNode("p0");cancelAnimationFrame(g.frame);g.frame=0')
    assert page.evaluate('particles(100).list.length===200')
    page.evaluate('g.flow=false')
    assert page.evaluate('particles(100).list.length===0')
    print('Graph: proportional fifths, all edges covered, exact preserved travel speed, focus and flow-off PASS',flush=True)
    assert not errors, errors
    print('Graph: real click, finite rotation/zoom, no drift, recenter, interruption, 2D, reduced motion and manual orbit PASS')
    page.close()


if __name__ == '__main__':
    with sync_playwright() as p:
        options={'headless':True}
        if os.environ.get('MEMORYMAP_CHROMIUM'):
            options['executable_path']=os.environ['MEMORYMAP_CHROMIUM']
        browser=p.chromium.launch(**options)
        try: verify(browser)
        finally: browser.close()

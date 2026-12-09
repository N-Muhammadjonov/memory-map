import {t} from "./i18n.js";
import {recognizeShape,drawingBounds,drawingRound,drawingPaths,drawingFit,drawingTranslate,drawingTransform,drawingHit,technicalShape} from "./shape-recognition.js?v=54-draw1";

const FORMATS = {
  bold: "**",
  italic: "*",
  strike: "~~",
  highlight: "==",
  "inline-code": "`",
};

const MARKERS = {h1: "# ", h2: "## ", h3: "### ", task: "- [ ] ", bullet: "- ", numbered: "1. ", quote: "> "};
const EXAMPLES = {h1: "Title", h2: "Title", h3: "Title", task: "Task", bullet: "Item", numbered: "Item", quote: "Quote"};

export function mergeSavedAttachments(before, current, saved) {
  const currentIds = new Set(current.map(file => file.id));
  const savedIds = new Set(saved.map(file => file.id));
  return [
    ...saved.filter(file => !before.has(file.id) || currentIds.has(file.id)),
    ...current.filter(file => !before.has(file.id) && !savedIds.has(file.id)),
  ];
}

export function formatSelection(input, type, range) {
  const marker = FORMATS[type];
  const {value} = input;
  let [start, end] = range;
  const selected = value.slice(start, end);
  const content = selected.trim();
  if (!marker || !content) return false;
  start += selected.length - selected.trimStart().length;
  end = start + content.length;
  let delimiter = marker;
  if ((type === "italic" || type === "bold") && content === selected) {
    const left = value.slice(0, start).match(/\*+$/)?.[0].length || 0;
    const right = value.slice(end).match(/^\*+/)?.[0].length || 0;
    if (left === right && left > 0 && left < 4) {
      start -= left;
      end += right;
      delimiter = "*".repeat(left ^ marker.length);
    }
  } else if (value.slice(Math.max(0, start - marker.length), start) === marker &&
             value.slice(end, end + marker.length) === marker) {
    start -= marker.length;
    end += marker.length;
    delimiter = "";
  } else if (type === "inline-code" && content.includes("`")) {
    const longest = Math.max(...Array.from(content.matchAll(/`+/g), match => match[0].length));
    delimiter = "`".repeat(longest + 1) + " ";
  }
  const closing = delimiter.endsWith(" ") ? " " + delimiter.trimEnd() : delimiter;
  input.setRangeText(delimiter + content + closing, start, end, "end");
  input.focus({preventScroll: true});
  input.setSelectionRange(start + delimiter.length, start + delimiter.length + content.length);
  return true;
}

export function insertBlock(input, type) {
  const {selectionStart: start, selectionEnd: end, value} = input;
  const selection = value.slice(start, end);
  const marker = MARKERS[type];
  if (marker !== undefined) {
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    const endOfLine = value.indexOf("\n", end);
    const lineEnd = endOfLine < 0 ? value.length : endOfLine;
    const existing = value.slice(lineStart, lineEnd);
    const text = existing ? existing.split("\n").map(line => marker + line.replace(/^#{1,6} +/, "")).join("\n")
      : marker + EXAMPLES[type];
    input.setRangeText(text, lineStart, lineEnd, "end");
    if (!existing) input.setSelectionRange(lineStart + marker.length, lineStart + text.length);
  } else {
    const prefix = start ? "\n\n" : "";
    const block = {
      callout: "> [!note] Note\n> " + (selection || "Text"),
      code: "```\n" + selection + "\n```",
      table: "| Column 1 | Column 2 |\n| --- | --- |\n| Value | Value |",
      divider: "---",
    }[type];
    if (block === undefined) return;
    input.setRangeText(prefix + block + "\n\n", start, end, "end");
    if (type === "code") input.setSelectionRange(start + prefix.length + 4, start + prefix.length + 4 + selection.length);
    if (type === "table") input.setSelectionRange(start + prefix.length + 2, start + prefix.length + 9);
  }
  input.focus();
}

export function resizePane(workspace, separator, pane, other, variable, direction, minimum) {
  let gesture = null;
  function setWidth(value) {
    const available = Math.max(minimum, workspace.clientWidth - other.offsetWidth - 335);
    const width = Math.round(Math.min(available, workspace.clientWidth * .52, Math.max(minimum, value)));
    workspace.style.setProperty(variable, width + "px");
    separator.setAttribute("aria-valuenow", String(width));
  }
  separator.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    event.preventDefault();
    separator.focus();
    separator.setPointerCapture(event.pointerId);
    gesture = {id: event.pointerId, x: event.clientX, width: pane.offsetWidth};
    workspace.classList.add("resizing");
  });
  separator.addEventListener("pointermove", event => {
    if (gesture?.id === event.pointerId) setWidth(gesture.width + direction * (event.clientX - gesture.x));
  });
  for (const eventName of ["pointerup", "pointercancel", "lostpointercapture"]) {
    separator.addEventListener(eventName, () => {
      gesture = null;
      workspace.classList.remove("resizing");
    });
  }
  function reset() {
    workspace.style.removeProperty(variable);
    separator.setAttribute("aria-valuenow", String(pane.offsetWidth));
  }
  separator.addEventListener("focus", () => separator.setAttribute("aria-valuenow", String(pane.offsetWidth)));
  separator.addEventListener("dblclick", reset);
  separator.addEventListener("keydown", event => {
    if (event.key === "Home") reset();
    else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      const sign = event.key === "ArrowLeft" ? -1 : 1;
      setWidth(pane.offsetWidth + sign * direction * (event.shiftKey ? 40 : 12));
    } else return;
    event.preventDefault();
  });
}

export function setupDrawing(dialog,onSave,onReload) {
  const get=k=>dialog.querySelector('#draw-'+k),canvas=get('surface'),ctx=canvas.getContext('2d'),paper='#f4f3ef',W=canvas.width,H=canvas.height;
  let draft=null,base=null,strokes=[],original=null,undo=[],redo=[],selected=-1,gesture=null,busy=false,timer=0;
  const flag=k=>get(k).getAttribute('aria-pressed')==='true',set=(k,v)=>get(k).setAttribute('aria-pressed',String(v));
  const snap=()=>({base,strokes,selected}),count=ss=>ss.reduce((n,s)=>n+s.points.length,0),changed=()=>original&&(base!==original.base||strokes!==original.strokes),selectedStroke=()=>strokes[selected];
  const notice=(msg='')=>{get('error').textContent=t(msg);get('error').hidden=!msg;get('reload').hidden=true;};
  function remember(old){undo.push(old);if(undo.length>100)undo.shift();redo=[];}
  function restore(s){({base,strokes,selected}=s);}
  function commit(next,sel=selected){if(busy||gesture)return false;if(next.length>4000||count(next)>30000){notice('Drawing limit: 4,000 objects or 30,000 points.');return false;}remember(snap());strokes=next;selected=sel;notice();redraw();return true;}
  function replace(s){s=fitVisual(s);if(!s||!selectedStroke()){notice('This transformation does not fit on the drawing.');return;}commit(strokes.map((v,i)=>i===selected?s:v));}
  function syncPens(){get('size-value').value=get('size').value;for(const b of dialog.querySelectorAll('[data-draw-pen]')){b.setAttribute('aria-pressed',String(!flag('select')&&!flag('eraser')&&get('shape').value==='Pen'&&get('color').value===b.dataset.drawPen&&Number(get('size').value)===Number(b.dataset.size)));b.disabled=busy||!!gesture;}}
  function mode(k){set('select',k==='select');set('eraser',k==='eraser');if(k!=='select')selected=-1;canvas.classList.toggle('draw-selecting',k==='select');canvas.style.cursor=k==='select'?'move':k==='eraser'?'cell':'crosshair';redraw();}
  const fmt=n=>String(Math.round(n*100)/100);
  const insetFor=s=>s.kind==='Text'?1:s.size/2+1;
  function fitVisual(s){if(!s)return null;const pts=drawingFit(s.points,W,H,insetFor(s));return pts?{...s,points:pts}:null;}
  function inkPoint(p){const m=Number(get('size').value)/2+1;return [Math.max(m,Math.min(W-m,p[0])),Math.max(m,Math.min(H-m,p[1]))].map(drawingRound);}
  function controls(){const locked=busy||!!gesture,s=selectedStroke(),b=s?drawingBounds(s.points):null;
    for(const k of ['shape','snap','color','size','select','grid','eraser','grid-snap','angle-snap','point-snap','grid-step','fill-on','fill-color','dash','scale','unit','label','font-size','layers','clear','cancel','reload'])get(k).disabled=locked;
    for(const k of ['duplicate','delete-stroke','rotate','style-stroke','front','back','forward','backward','apply-geometry','align-left','align-center','align-right','align-top','align-middle','align-bottom','x','y','width','height','rotation','lock-aspect'])get(k).disabled=locked||!s;
    get('apply-text').disabled=locked||s?.kind!=='Text';get('undo').disabled=locked||!undo.length;get('redo').disabled=locked||!redo.length;get('save').disabled=locked||!changed();get('clear').disabled=locked||(!strokes.length&&!base);
    if(!gesture){const layers=get('layers');const value=String(selected);layers.replaceChildren(new Option(t('Select a layer'),'-1'));for(let i=strokes.length-1;i>=0;i--){const v=strokes[i];layers.add(new Option(`${i+1} · ${t(v.kind||'Pen')}${v.kind==='Text'?' — '+v.text.slice(0,28):''}`,String(i)));}layers.value=value;
      if(b){for(const [key,val] of Object.entries({x:b[0],y:b[1],width:b[2]-b[0],height:b[3]-b[1]}))get(key).value=fmt(val);get('rotation').value='0';if(s.kind==='Text'&&document.activeElement!==get('label'))get('label').value=s.text;}
      get('measure').textContent=s?`${s.kind||'Pen'} · ${fmt(b[2]-b[0])} × ${fmt(b[3]-b[1])} px${['Line','Arrow','Double arrow','Dimension'].includes(s.kind)&&s.points.length>=2?' · length '+fmt(Math.hypot(s.points[1][0]-s.points[0][0],s.points[1][1]-s.points[0][1]))+' px':s.kind==='Angle'?' · '+fmt(angleValue(s))+'°':''}`:`${strokes.length} layers · ${count(strokes)} points${base?' · legacy raster base (locked)':''}`;
    }syncPens();
  }
  function paintStroke(s){ctx.save();ctx.strokeStyle=s.color;ctx.fillStyle=s.fill||s.color;ctx.lineWidth=s.size;ctx.lineCap='round';ctx.lineJoin='round';ctx.setLineDash(s.dash==='dash'?[12,8]:s.dash==='dot'?[2,7]:[]);
    if(s.kind==='Text'){
      const [a,b,,d]=s.points;ctx.setTransform((b[0]-a[0])/s.box[0],(b[1]-a[1])/s.box[0],(d[0]-a[0])/s.box[1],(d[1]-a[1])/s.box[1],a[0],a[1]);ctx.fillStyle=s.color;ctx.font=`${s.fontSize}px sans-serif`;ctx.textBaseline='top';s.text.split('\n').forEach((v,i)=>ctx.fillText(v,2,2+i*s.fontSize*1.3));
    }else{
      for(const p of drawingPaths(s)){ctx.beginPath();if(p.length===1){ctx.fillStyle=s.color;ctx.arc(...p[0],s.size/2,0,Math.PI*2);ctx.fill();continue;}ctx.moveTo(...p[0]);for(const q of p.slice(1))ctx.lineTo(...q);if(s.closed&&s.fill){ctx.closePath();ctx.fill();}ctx.stroke();}
      if(s.kind==='Dimension'&&s.points.length>=2){const [a,b]=s.points,dist=Math.hypot(b[0]-a[0],b[1]-a[1]),label=`${fmt(dist*(s.scale||1))} ${s.unit||'px'}`;ctx.font='16px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=s.color;const x=Math.max(ctx.measureText(label).width/2+3,Math.min(W-ctx.measureText(label).width/2-3,(a[0]+b[0])/2)),y=Math.max(12,Math.min(H-12,(a[1]+b[1])/2-14));ctx.fillStyle=paper;ctx.fillRect(x-ctx.measureText(label).width/2-3,y-10,ctx.measureText(label).width+6,20);ctx.fillStyle=s.color;ctx.fillText(label,x,y);}
      if(s.kind==='Angle'&&s.points.length>=3){const [a,b,c]=s.points,label=fmt(angleValue(s))+'°';const cx=(a[0]+c[0]+2*b[0])/4,cy=(a[1]+c[1]+2*b[1])/4;ctx.font='16px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=s.color;ctx.fillText(label,Math.max(28,Math.min(W-28,cx)),Math.max(12,Math.min(H-12,cy)));}
    }ctx.restore();
  }
  const step=()=>Number(get('grid-step').value)||24;
  function redraw(guides=true){ctx.fillStyle=paper;ctx.fillRect(0,0,W,H);if(base){const sc=Math.min(W/base.naturalWidth,H/base.naturalHeight),w=base.naturalWidth*sc,h=base.naturalHeight*sc;ctx.drawImage(base,(W-w)/2,(H-h)/2,w,h);}
    if(guides&&flag('grid')){ctx.save();ctx.strokeStyle='rgba(100,116,139,.23)';ctx.lineWidth=1;ctx.beginPath();for(let x=step();x<W;x+=step()){ctx.moveTo(x,0);ctx.lineTo(x,H);}for(let y=step();y<H;y+=step()){ctx.moveTo(0,y);ctx.lineTo(W,y);}ctx.stroke();ctx.restore();}
    for(const s of strokes)paintStroke(s);
    if(guides&&flag('select')&&selectedStroke()){const [l,t,r,b]=drawingBounds(selectedStroke().points);ctx.save();ctx.strokeStyle='#2563eb';ctx.fillStyle='#ffffff';ctx.lineWidth=1.5;ctx.setLineDash([6,4]);ctx.strokeRect(l-4,t-4,r-l+8,b-t+8);ctx.setLineDash([]);for(const p of [[l,t],[r,t],[r,b],[l,b]]){ctx.fillRect(p[0]-4,p[1]-4,8,8);ctx.strokeRect(p[0]-4,p[1]-4,8,8);}ctx.restore();}
    controls();
  }
  function pos(e){const r=gesture?.rect||canvas.getBoundingClientRect();return [Math.max(0,Math.min(W,(e.clientX-r.left)*W/r.width)),Math.max(0,Math.min(H,(e.clientY-r.top)*H/r.height))].map(drawingRound);}
  function grid(p){return get('grid-snap').checked?p.map((n,i)=>Math.max(0,Math.min(i?H:W,Math.round(n/step())*step()))):p;}
  function snapPoint(p){if(get('point-snap').checked){const source=gesture?.old.strokes||strokes,tol=10*W/canvas.getBoundingClientRect().width;let best=null,d=tol;for(const s of source){if(s.kind==='Pen')continue;for(const q of s.points){const v=Math.hypot(q[0]-p[0],q[1]-p[1]);if(v<d){best=q;d=v;}}}if(best)return [...best];}return grid(p);}
  function angleValue(s){const [a,b,c]=s.points;if(!a||!b||!c)return 0;const ux=a[0]-b[0],uy=a[1]-b[1],vx=c[0]-b[0],vy=c[1]-b[1];return Math.atan2(Math.abs(ux*vy-uy*vx),ux*vx+uy*vy)*180/Math.PI;}
  function endpoint(a,b,shift){if(shift||get('angle-snap').checked){const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy),an=Math.round(Math.atan2(dy,dx)/(Math.PI/12))*Math.PI/12;const x=Math.cos(an),y=Math.sin(an);const limit=Math.min(x>0?(W-a[0])/x:x<0?-a[0]/x:Infinity,y>0?(H-a[1])/y:y<0?-a[1]/y:Infinity);return [a[0]+x*Math.min(len,limit),a[1]+y*Math.min(len,limit)];}return snapPoint(b);}
  function style(){return {color:get('color').value,size:Number(get('size').value),...(get('dash').value!=='solid'?{dash:get('dash').value}:{})};}
  function textAt(p,text,fs){if(!text.trim()||text.length>400||text.split('\n').length>8||!Number.isFinite(fs)||fs<8||fs>96)return null;ctx.save();ctx.font=`${fs}px sans-serif`;const w=Math.max(8,...text.split('\n').map(v=>ctx.measureText(v).width))+5,h=text.split('\n').length*fs*1.3+5;ctx.restore();const points=drawingFit([[p[0],p[1]],[p[0]+w,p[1]],[p[0]+w,p[1]+h],[p[0],p[1]+h],[p[0],p[1]]],W,H);return points?fitVisual({...style(),kind:'Text',text,fontSize:fs,box:[w,h],points}):null;}
  function createShape(kind,a,b,e){const linear=['Line','Arrow','Double arrow','Dimension'].includes(kind),target=linear?endpoint(a,b,e.shiftKey):snapPoint(b);const sh=technicalShape(kind,a,inkPoint(target),W,H,Number(get('size').value)/2+1);if(!sh)return null;if(kind==='Dimension'&&(!Number.isFinite(Number(get('scale').value))||Number(get('scale').value)<.000001||Number(get('scale').value)>1000000)){notice('Units per pixel must be positive and within the allowed range.');return null;}return fitVisual({...style(),...sh,...(sh.closed&&get('fill-on').checked?{fill:get('fill-color').value}:{}),...(kind==='Dimension'?{scale:Number(get('scale').value)||1,unit:get('unit').value}: {})});}
  function transient(next,sel=selected){if(next.length>4000||count(next)>30000)return false;strokes=next;selected=sel;return true;}
  function hold(){clearTimeout(timer);if(!gesture||gesture.kind!=='Pen'||!get('snap').checked||gesture.snapped)return;timer=setTimeout(()=>{if(!gesture||gesture.kind!=='Pen')return;const s=strokes.at(-1),shape=recognizeShape(s.points);if(!shape)return;const points=drawingFit(shape.points,W,H,insetFor(s));if(points&&transient([...gesture.old.strokes,{...s,kind:shape.kind,points}])){gesture.snapped=true;get('hint').textContent=shape.kind+' snapped';redraw();}},610);}
  canvas.addEventListener('pointerdown',e=>{if(busy||gesture||e.isPrimary===false||(e.pointerType==='mouse'&&e.button!==0))return;e.preventDefault();notice();get('hint').textContent=t('Drag to draw. Hold a freehand stroke to recognize its shape.');let a=pos(e);const old=snap();
    if(flag('select')){let s=selectedStroke(),handle=-1;if(s){const [l,t,r,b]=drawingBounds(s.points),corners=[[l,t],[r,t],[r,b],[l,b]],tol=9*W/canvas.getBoundingClientRect().width;handle=corners.findIndex(q=>Math.hypot(q[0]-a[0],q[1]-a[1])<=tol);}
      if(handle>=0){gesture={id:e.pointerId,kind:'resize',a,old,index:selected,source:s,handle};}
      else{selected=drawingHit(strokes,a,7*W/canvas.getBoundingClientRect().width,true);if(selected<0){redraw();return;}gesture={id:e.pointerId,kind:'move',a,old,index:selected,source:strokes[selected]};}
    }else if(flag('eraser')){gesture={id:e.pointerId,kind:'erase',a,old};const i=drawingHit(strokes,a,10*W/canvas.getBoundingClientRect().width);if(i>=0)strokes=strokes.filter((_,j)=>j!==i);else if(base)get('hint').textContent='The legacy raster background is locked. Object eraser removes vector layers only.';}
    else {const kind=get('shape').value;if(kind==='Text'){const s=textAt(grid(a),get('label').value,Number(get('font-size').value));if(!s){notice('Enter a label (up to 400 characters, 8 lines) that fits on the paper.');return;}commit([...strokes,s],strokes.length);mode('select');return;}
      if(strokes.length>=4000||count(strokes)>=30000){notice('Drawing limit reached.');return;}a=inkPoint(snapPoint(a));gesture={id:e.pointerId,kind,a,old,hold:a};strokes=[...strokes,{...style(),kind:'Pen',points:[a]}];if(kind==='Pen')hold();}
    gesture.rect=canvas.getBoundingClientRect();try{canvas.setPointerCapture(e.pointerId);}catch(err){if(err.name!=='NotFoundError')throw err;}redraw();
  });
  function move(e){const g=gesture;if(!g||e.pointerId!==g.id||g.snapped)return;const p=pos(e),dx=p[0]-g.a[0],dy=p[1]-g.a[1];
    if(g.kind==='move'){const q=grid([g.a[0]+dx,g.a[1]+dy]),s=fitVisual(drawingTranslate(g.source,q[0]-g.a[0],q[1]-g.a[1],W,H));if(s&&(Math.abs(dx)+Math.abs(dy)>0.1||strokes!==g.old.strokes))transient(g.old.strokes.map((v,i)=>i===g.index?s:v),g.index);}
    else if(g.kind==='resize'){const [l,t,r,b]=drawingBounds(g.source.points),opp=[[r,b],[l,b],[l,t],[r,t]][g.handle],corner=[[l,t],[r,t],[r,b],[l,b]][g.handle],q=grid(p);let sx=(q[0]-opp[0])/(corner[0]-opp[0]||1),sy=(q[1]-opp[1])/(corner[1]-opp[1]||1);if(['Circle','Square','Cube','Text'].includes(g.source.kind)||get('lock-aspect').checked||e.shiftKey)sx=sy=Math.max(.01,Math.min(sx,sy));if(r-l<.01)sx=1;if(b-t<.01)sy=1;if(sx>0&&sy>0){const pts=g.source.points.map(([x,y])=>[opp[0]+(x-opp[0])*sx,opp[1]+(y-opp[1])*sy]);const m=insetFor(g.source);if(pts.every(([x,y])=>x>=m&&x<=W-m&&y>=m&&y<=H-m))transient(g.old.strokes.map((v,i)=>i===g.index?{...v,points:pts.map(q=>q.map(drawingRound))}:v),g.index);}}
    else if(g.kind==='erase'){const i=drawingHit(strokes,p,10*W/canvas.getBoundingClientRect().width);if(i>=0)strokes=strokes.filter((_,j)=>j!==i);}
    else if(g.kind==='Pen'){const s=strokes.at(-1),q=inkPoint(p);if(Math.hypot(q[0]-s.points.at(-1)[0],q[1]-s.points.at(-1)[1])>=.5){transient([...g.old.strokes,{...s,points:[...s.points,q]}]);if(Math.hypot(q[0]-g.hold[0],q[1]-g.hold[1])>6){g.hold=q;hold();}}}
    else {const s=createShape(g.kind,g.a,p,e);if(s)transient([...g.old.strokes,s]);}redraw();
  }
  canvas.addEventListener('pointermove',move);
  function end(e,cancel=false){const g=gesture;if(!g||e.pointerId!==g.id)return;clearTimeout(timer);if(cancel)restore(g.old);else{move(e);if(!['move','resize','erase','Pen'].includes(g.kind)&&strokes.at(-1)?.kind==='Pen'){const p=pos(e),short=Math.hypot(p[0]-g.a[0],p[1]-g.a[1])<3,m=Number(get('size').value)/2+1;if(short){const x=g.a[0]+(g.a[0]+100<W-m?100:-100),y=g.a[1]+(g.a[1]+80<H-m?80:-80);const shape=createShape(g.kind,g.a,[x,y],e);if(shape)transient([...g.old.strokes,shape]);else restore(g.old);}else{restore(g.old);notice('Drag to define a non-zero shape.');}}if(strokes!==g.old.strokes||base!==g.old.base)remember(g.old);}gesture=null;redraw();}
  canvas.addEventListener('pointerup',e=>end(e));canvas.addEventListener('pointercancel',e=>end(e,true));canvas.addEventListener('lostpointercapture',e=>end(e,true));
  get('select').onclick=()=>mode(flag('select')?'pen':'select');get('eraser').onclick=()=>mode(flag('eraser')?'pen':'eraser');get('grid').onclick=()=>{set('grid',!flag('grid'));redraw();};get('grid-step').onchange=()=>redraw();get('shape').onchange=()=>{mode('pen');if(get('shape').value==='Text')get('label').closest('details').open=true;get('hint').textContent=t(get('shape').value==='Text'?'Enter label, then click the paper.':'Drag to draw. Hold a freehand stroke to recognize its shape.');};
  get('color').oninput=syncPens;get('size').oninput=syncPens;
  for(const b of dialog.querySelectorAll('[data-draw-pen]'))b.onclick=()=>{if(busy||gesture)return;get('shape').value='Pen';get('size').value=b.dataset.size;get('color').value=b.dataset.drawPen;mode('pen');};
  get('layers').onchange=e=>{const i=Number(e.target.value);set('select',true);set('eraser',false);selected=i;canvas.classList.add('draw-selecting');redraw();};
  get('duplicate').onclick=()=>{const s=selectedStroke();if(s){const b=drawingBounds(s.points),dx=b[2]+24<=W?24:-24,dy=b[3]+24<=H?24:-24,q=fitVisual(drawingTranslate(s,dx,dy,W,H));if(q)commit([...strokes,q],strokes.length);}};
  get('delete-stroke').onclick=()=>{if(selectedStroke())commit(strokes.filter((_,i)=>i!==selected),-1);};
  get('rotate').onclick=()=>replace(drawingTransform(selectedStroke(),{angle:90},W,H));
  get('style-stroke').onclick=()=>{const s=selectedStroke();if(!s)return;const n={...s,kind:s.kind||'Pen',...style()};if(get('dash').value==='solid')delete n.dash;if(s.closed&&get('fill-on').checked)n.fill=get('fill-color').value;else delete n.fill;if(s.kind==='Dimension'){n.scale=Number(get('scale').value);if(!Number.isFinite(n.scale)||n.scale<.000001||n.scale>1000000){notice('Units per pixel must be positive and within the allowed range.');return;}n.unit=get('unit').value;}replace(n);};
  get('apply-text').onclick=()=>{const s=selectedStroke();if(s?.kind!=='Text')return;const text=get('label').value,fs=Number(get('font-size').value);const n=textAt(s.points[0],text,fs);if(!n){notice('Label is empty or too large.');return;}const [a,b,,d]=s.points,ux=(b[0]-a[0])/s.box[0],uy=(b[1]-a[1])/s.box[0],vx=(d[0]-a[0])/s.box[1],vy=(d[1]-a[1])/s.box[1];const points=drawingFit([[0,0],[n.box[0],0],[...n.box],[0,n.box[1]],[0,0]].map(([x,y])=>[a[0]+ux*x+vx*y,a[1]+uy*x+vy*y]),W,H);if(!points){notice('Edited text does not fit.');return;}replace({...n,color:s.color,points});};
  const layer=where=>{const i=selected,n=strokes.length;if(i<0)return;const j=where==='front'?n-1:where==='back'?0:where==='forward'?Math.min(n-1,i+1):Math.max(0,i-1);if(j===i)return;const next=[...strokes];next.splice(j,0,next.splice(i,1)[0]);commit(next,j);};for(const k of ['front','back','forward','backward'])get(k).onclick=()=>layer(k);
  for(const [k,fn] of Object.entries({'align-left':b=>[-b[0],0],'align-center':b=>[(W-b[0]-b[2])/2,0],'align-right':b=>[W-b[2],0],'align-top':b=>[0,-b[1]],'align-middle':b=>[0,(H-b[1]-b[3])/2],'align-bottom':b=>[0,H-b[3]]}))get(k).onclick=()=>{const s=selectedStroke();if(s)replace(drawingTranslate(s,...fn(drawingBounds(s.points)),W,H));};
  get('apply-geometry').onclick=()=>{const s=selectedStroke();if(!s)return;const [l,t,r,b]=drawingBounds(s.points),values=['x','y','width','height','rotation'].map(k=>Number(get(k).value));if(values.some(n=>!Number.isFinite(n))||values[2]<0||values[3]<0){notice('Enter valid geometry.');return;}const [x,y,w,h,a]=values;let sx=r>l?w/(r-l):1,sy=b>t?h/(b-t):1;if(get('lock-aspect').checked||['Circle','Square','Cube','Text'].includes(s.kind))sx=sy=r>l?sx:sy;if(sx<=0||sy<=0){notice('Width and height cannot collapse an object.');return;}const q=drawingTransform(s,{sx,sy,angle:a},W,H);if(!q){notice('Shape does not fit at that size.');return;}const qb=drawingBounds(q.points);const m=insetFor(s);if(x<m||y<m||x+qb[2]-qb[0]>W-m+.001||y+qb[3]-qb[1]>H-m+.001){notice('Requested position would clip the stroke. Use a position inside the paper margin.');return;}replace(drawingTranslate(q,x-qb[0],y-qb[1],W,H));};
  function history(back){if(busy||gesture)return;const stack=back?undo:redo;if(!stack.length)return;(back?redo:undo).push(snap());restore(stack.pop());notice();redraw();}get('undo').onclick=()=>history(true);get('redo').onclick=()=>history(false);
  dialog.addEventListener('keydown',e=>{if(e.target.matches('input,textarea,select'))return;if((e.metaKey||e.ctrlKey)&&['z','y'].includes(e.key.toLowerCase())){e.preventDefault();history(e.key.toLowerCase()==='z'&&!e.shiftKey);}else if(flag('select')&&selectedStroke()&&!busy&&!gesture){if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();get('delete-stroke').click();}else if(e.key.startsWith('Arrow')){const n=e.shiftKey?10:1;const [x,y]={ArrowLeft:[-n,0],ArrowRight:[n,0],ArrowUp:[0,-n],ArrowDown:[0,n]}[e.key]||[0,0];e.preventDefault();replace(drawingTranslate(selectedStroke(),x,y,W,H));}}});
  get('clear').onclick=()=>{if(busy||gesture||(!base&&!strokes.length))return;remember(snap());base=null;strokes=[];selected=-1;notice();redraw();};
  function cancel(){if(busy)return;if(changed()&&!window.confirm('Discard unsaved drawing changes?'))return;dialog.close();}get('cancel').onclick=cancel;dialog.addEventListener('cancel',e=>{e.preventDefault();cancel();});
  dialog.addEventListener('close',()=>{if(dialog.open)return;clearTimeout(timer);gesture=null;draft=base=original=null;strokes=[];selected=-1;undo=[];redo=[];notice();redraw();});
  dialog.querySelector('form').addEventListener('submit',async e=>{e.preventDefault();if(busy||gesture||!changed()||!draft)return;busy=true;try{redraw(false);const image=await new Promise(r=>canvas.toBlob(r,'image/png'));if(!image)throw Error('Could not render drawing.');await onSave(draft,{image,strokes,keepBase:!!base});dialog.close();}catch(err){notice(err.message);get('reload').hidden=!(err.status===409&&draft.file&&onReload);}finally{busy=false;redraw();}});
  async function load(next){let image=null;if(next.base){image=new Image();image.src='data:image/png;base64,'+next.base;await image.decode();}const ss=structuredClone(next.strokes||[]);if(ss.some(s=>!s.points?.length||s.points.some(p=>!p.every(Number.isFinite))))throw Error('Saved drawing has invalid points.');draft=next;base=image;strokes=ss;selected=-1;undo=[];redo=[];original=snap();get('shape').value='Pen';set('grid',false);mode('pen');get('heading').textContent=t(next.file?'Edit drawing':'New drawing');get('save').textContent=t(next.file?'Save':'Add to note');get('hint').textContent=t('Draw freely or choose a precise shape. Select a layer to edit its geometry.');notice();redraw();}
  get('reload').onclick=async()=>{if(busy||!draft?.file||!onReload||!window.confirm('Discard this draft and reload the saved version?'))return;busy=true;try{await load(await onReload(draft));}catch(e){notice(e.message);get('reload').hidden=false;}finally{busy=false;redraw();}};
  return async next=>{if(dialog.open||busy)return;busy=true;try{await load(next);dialog.showModal();}finally{busy=false;redraw();}};
}

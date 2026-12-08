import {t} from "./i18n.js";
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

export function sidebarFolder(note) {
  return note.path ? [note.source, ...note.path.split("/").slice(0, -1)].filter(Boolean).join("/") : "";
}
export function sortSidebarNotes(items, order, pinned) {
  const ids = order?.[pinned ? "pinned" : "notes"];
  const rank = new Map((Array.isArray(ids) ? ids : []).map((id, i) => [id, i]));
  return items.slice().sort((a,b)=>(rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity));
}
export function canReorderSidebarNote(source, target) {
  return Boolean(source && target && source.id !== target.id && Boolean(source.pinned) === Boolean(target.pinned) && (source.pinned || sidebarFolder(source) === sidebarFolder(target)));
}
export function folderTree(container, items, row, active, openFolders, expanded = false, bindFolder = null, extraFolders = [], showNote = () => true) {
  const tree = {folders: new Map(), entries: []};
  function branchAt(location) {
    let branch = tree;
    for (const title of location) {
      if (!branch.folders.has(title)) branch.folders.set(title, {folders: new Map(), entries: []});
      branch = branch.folders.get(title);
    }
    return branch;
  }
  for (const path of extraFolders) if(typeof path === "string" && path) branchAt(path.split("/"));
  for (const item of items) {
    const location = item.path ? [item.source, ...item.path.split("/").slice(0, -1)].filter(Boolean) : [];
    branchAt(location).entries.push(item);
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
      const label = document.createElement("span");
      label.className = "folder-name";
      label.textContent = title;
      header.append(label);
      header.dataset.folderPath = key;
      header.title = key;
      if (bindFolder && !expanded) bindFolder(header, descendants(child), key);
      const nested = document.createElement("ul");
      nested.className = "folder-children";
      nested.append(...decorate(child, key));
      disclosure.append(header, nested);
      item.append(disclosure);
      result.push(item);
    }
    result.push(...branch.entries.filter(showNote).map(row));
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

// Calculator modules bundled for the existing signed resource layout.
const mmCalculatorCore=(()=>{
/* Offline, bounded scientific calculator. No eval, Function, network, or dynamic code. */
const fail = message => { throw new Error(message); };
const checked = (x, message = 'Result is outside the real-number range.') => {
  if (!Number.isFinite(x)) fail(message);
  return Object.is(x, -0) ? 0 : x;
};
const positive = (x, name = 'Value') => { if (!(x > 0)) fail(`${name} must be greater than zero.`); return x; };
const nonnegative = (x, name = 'Value') => { if (x < 0) fail(`${name} must not be negative.`); return x; };
const integer = (x, name = 'Value') => { if (!Number.isSafeInteger(x)) fail(`${name} must be a safe integer.`); return x; };
const checkedNonzero=(value, nonzero)=>{if(value===0&&nonzero)fail('Result is below the numerical range.');return checked(value);};
const divide = (a, b) => b === 0 ? fail('Division by zero.') : checkedNonzero(a / b,a!==0);
const radians = (x, mode) => mode === 'deg' ? x * Math.PI / 180 : x;
const degrees = (x, mode) => mode === 'deg' ? x * 180 / Math.PI : x;
const trig = (x, mode, kind) => {
  const period = mode === 'deg' ? 360 : 2 * Math.PI;
  if (Math.abs(x / period) > 1e13) fail('Angle is too large for reliable reduction.');
  const q = (x % period) / (period / 4);
  // Only exact multiples of a quarter turn are snapped; near-zero inputs remain meaningful.
  if (Number.isInteger(q)) {
    const i = ((q % 4) + 4) % 4;
    if (kind === 'tan') return i % 2 ? fail('Tangent is undefined at this angle.') : 0;
    return kind === 'sin' ? [0, 1, 0, -1][i] : [1, 0, -1, 0][i];
  }
  return checked(Math[kind](radians(x % period, mode)));
};
const bounded = (x, name, lo, hi) => { integer(x, name); if (x < lo || x > hi) fail(`${name} must be between ${lo} and ${hi}.`); return x; };
const gcd = (a, b) => { a = Math.abs(integer(a)); b = Math.abs(integer(b)); while (b) [a, b] = [b, a % b]; return a; };
const factorial = x => { bounded(x, 'Factorial input', 0, 170); let n = 1; for (let i = 2; i <= x; i++) n *= i; return checked(n); };
const combinations = (n, r, perm = false) => {
  bounded(n, 'n', 0, 10000); bounded(r, 'r', 0, n);
  if (!perm) r = Math.min(r, n - r);
  let a = 1n;
  for (let i = 1; i <= r; i++) { a *= BigInt(n - i + 1); if (!perm) a /= BigInt(i); if (a.toString().length > 309) fail('Result is outside the numerical range.'); }
  return checked(Number(a));
};
const root = (x, n) => {
  if (n === 0) fail('Root degree cannot be zero.');
  if (x < 0) { if (!Number.isSafeInteger(n) || Math.abs(n) % 2 !== 1) fail('Negative radicand requires an odd integer root.'); return checked(-((-x) ** (1 / n))); }
  if (x === 0 && n < 0) fail('Division by zero.');
  return checked(x ** (1 / n));
};
const fn = (min, max, call) => ({min, max, call});
const unary = call => fn(1, 1, a => call(a[0]));
const binary = call => fn(2, 2, a => call(a[0], a[1]));
function mean(a){return a.reduce((s,v)=>s+v/a.length,0);}
function stddev(a,sample){const m=mean(a),scale=Math.max(...a.map(v=>Math.abs(v)));if(!scale)return 0;const norm=a.reduce((sum,v)=>sum+(v/scale-m/scale)**2,0)/(a.length-(sample?1:0));return checked(Math.sqrt(norm)*scale);}
const functions = Object.freeze({
  sqrt: unary(x => Math.sqrt(nonnegative(x))), cbrt: unary(Math.cbrt), root: binary(root),
  abs: unary(Math.abs), sign: unary(Math.sign), floor: unary(Math.floor), ceil: unary(Math.ceil), round: unary(Math.round), trunc: unary(Math.trunc),
  exp: unary(x=>checkedNonzero(Math.exp(x),true)), expm1: unary(Math.expm1), ln: unary(x => Math.log(positive(x))), log10: unary(x => Math.log10(positive(x))), log2: unary(x => Math.log2(positive(x))),
  log: fn(1, 2, a => a.length === 1 ? Math.log10(positive(a[0])) : (positive(a[1], 'Base') === 1 ? fail('Logarithm base cannot be one.') : divide(Math.log(positive(a[0])), Math.log(a[1])))),
  sin: fn(1,1,(a,c)=>trig(a[0],c.angle,'sin')), cos: fn(1,1,(a,c)=>trig(a[0],c.angle,'cos')), tan: fn(1,1,(a,c)=>trig(a[0],c.angle,'tan')),
  sec: fn(1,1,(a,c)=>divide(1,trig(a[0],c.angle,'cos'))), csc: fn(1,1,(a,c)=>divide(1,trig(a[0],c.angle,'sin'))), cot: fn(1,1,(a,c)=>divide(trig(a[0],c.angle,'cos'),trig(a[0],c.angle,'sin'))),
  asin: fn(1,1,(a,c)=>degrees(Math.asin(a[0]),c.angle)), acos: fn(1,1,(a,c)=>degrees(Math.acos(a[0]),c.angle)), atan: fn(1,1,(a,c)=>degrees(Math.atan(a[0]),c.angle)), atan2: fn(2,2,(a,c)=>{if(a[0]===0&&a[1]===0)fail('Angle at the origin is undefined.');return degrees(Math.atan2(a[0],a[1]),c.angle);}),
  sinh: unary(Math.sinh), cosh: unary(Math.cosh), tanh: unary(Math.tanh), asinh: unary(Math.asinh), acosh: unary(Math.acosh), atanh: unary(Math.atanh),
  fact: unary(factorial), ncr: binary((n,r)=>combinations(n,r)), npr: binary((n,r)=>combinations(n,r,true)), gcd: binary(gcd), lcm: binary((a,b)=>{const g=gcd(a,b);return g===0?0:integer(Math.abs(a/g*b),'LCM');}),
  mod: binary((a,b)=>b===0?fail('Division by zero.'):a%b), pow: binary((a,b)=>a===0&&b===0?fail('0^0 is indeterminate.'):a**b), hypot: fn(2,16,a=>Math.hypot(...a)),
  min: fn(1,64,a=>Math.min(...a)), max: fn(1,64,a=>Math.max(...a)), mean: fn(1,64,mean), median:fn(1,64,a=>{const s=a.slice().sort((x,y)=>x-y),i=s.length>>1;return s.length%2?s[i]:s[i-1]/2+s[i]/2;}), stddev:fn(1,64,a=>stddev(a,false)), stdev:fn(2,64,a=>stddev(a,true)), variance:fn(1,64,a=>stddev(a,false)**2), sum: fn(1,64,a=>a.reduce((s,v)=>checked(s+v),0)),
  percent: unary(x=>x/100), rad: unary(x=>x*Math.PI/180), deg: unary(x=>x*180/Math.PI)
});
const SCIENTIFIC_FUNCTIONS = Object.freeze(Object.keys(functions));
function tokenize(input) {
  if (typeof input !== 'string' || input.length > 600) fail('Expression is too long (maximum 600 characters).');
  input = input.replace(/[\u2212\u2013]/g,'-').replace(/[\u00d7\u22c5\u00b7]/g,'*').replace(/\u00f7/g,'/').replace(/\u03c0/g,'pi').replace(/\u03c4/g,'tau').replace(/\u221a/g,'sqrt').replace(/\u221b/g,'cbrt').replace(/[\u2070\u00b9\u00b2\u00b3\u2074-\u2079\u207b]+/g,s=>'^('+[...s].map(c=>'0123456789-'['\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079\u207b'.indexOf(c)]).join('')+')');
  const out=[]; let i=0;
  while(i<input.length) {
    const c=input[i];if(/\s/.test(c)){i++;continue;}
    const rest=input.slice(i),n=rest.match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/);
    if(n){const value=checked(Number(n[0]),'Number is outside the numerical range.');if(value===0&&/[1-9]/.test(n[0].split(/[eE]/)[0]))fail('Number is below the numerical range.');out.push({type:'num',value});i+=n[0].length;continue;}
    const id=rest.match(/^[a-zA-Z][a-zA-Z0-9_]*/);
    if(id){out.push({type:'id',value:id[0].toLowerCase()});i+=id[0].length;continue;}
    if('+-*/^(),!%'.includes(c)){out.push({type:c});i++;continue;}
    fail(`Unsupported character: ${c}`);
  }
  if(!out.length)fail('Enter an expression.');if(out.length>300)fail('Expression has too many tokens.');out.push({type:'end'});return out;
}
/* Pratt parser. Unary minus binds less tightly than powers; powers associate right. */
function evaluateExpression(input, options={}) {
  const context={angle:options.angle==='rad'?'rad':'deg',ans:checked(options.ans??0),x:options.x};
  const tokens=tokenize(input);let i=0,depth=0;
  const current=()=>tokens[i],take=()=>tokens[i++],expect=type=>{if(current().type!==type)fail(`Expected ${type}.`);return take();};
  function parse(min=0){
    if(++depth>60)fail('Expression is nested too deeply.');
    try{
      const tok=take();let value;
      if(tok.type==='num')value=tok.value;
      else if(tok.type==='+'||tok.type==='-')value=(tok.type==='-'?-1:1)*parse(25);
      else if(tok.type==='('){value=parse();expect(')');}
      else if(tok.type==='id'){
        const constants={pi:Math.PI,tau:Math.PI*2,e:Math.E,ans:context.ans};
        if(tok.value==='x'&&typeof context.x==='number')value=checked(context.x);
        else if(Object.hasOwn(constants,tok.value))value=constants[tok.value];
        else if(Object.hasOwn(functions,tok.value)){
          expect('(');const args=[];if(current().type!==')'){do{args.push(parse());if(current().type!==',')break;take();}while(true);}expect(')');
          const f=functions[tok.value];if(args.length<f.min||args.length>f.max)fail(`${tok.value} expects ${f.min===f.max?f.min:f.min+' to '+f.max} arguments.`);value=f.call(args,context);
        }else fail(`Unknown name: ${tok.value}`);
      }else fail('Expected a number, function or opening parenthesis.');
      value=checked(value);
      while(true){
        let op=current().type,precedence=({'!':40,'%':40,'^':30,'*':20,'/':20,'+':10,'-':10})[op],implicit=false;
        // Implicit multiplication for 2pi, 2(3+4), (a)(b), pi x; never join bare numbers.
        if(precedence===undefined&&(op==='('||op==='id'||(op==='num'&&[')', 'id', '!', '%'].includes(tokens[i-1]?.type)))){op='*';precedence=20;implicit=true;}
        if(precedence===undefined||precedence<min)break;
        if(!implicit)take();
        if(op==='!'){value=factorial(value);continue;}if(op==='%'){value/=100;continue;}
        const right=parse(precedence+(op==='^'?0:1));
        if(op==='+')value+=right;else if(op==='-')value-=right;else if(op==='*')value=checkedNonzero(value*right,value!==0&&right!==0);else if(op==='/')value=divide(value,right);else if(op==='^'){if(value===0&&right===0)fail('0^0 is indeterminate.');value=checkedNonzero(value**right,value!==0);}
        value=checked(value);
      }
      return checked(value);
    }finally{depth--;}
  }
  const result=parse();if(current().type!=='end')fail('Unexpected token; check parentheses and operators.');return result;
}
function formatNumber(value, precision=14) {
  checked(value);if(!Number.isInteger(precision)||precision<6||precision>16)fail('Invalid precision.');
  if(Number.isSafeInteger(value))return String(value);
  return String(Number(value.toPrecision(precision)));
}
const row=(label,value,power=0)=>({label,value:typeof value==='number'?checked(value):String(value),power});
const field=(name,label,example)=>({name,label,example:String(example)});
const fields=(...f)=>f.map(x=>field(...x));
const tool=(id,group,label,inputs,formula,calculate)=>({id,group,label,inputs,formula,calculate});
const angle=(a,b,c)=>{const scaled=Math.max(a,b,c);a/=scaled;b/=scaled;c/=scaled;return degrees(Math.atan2(4*triangleArea(a,b,c),b*b+c*c-a*a),'deg');};
function triangleArea(a,b,c){
  const [x,y,z]=[positive(a,'Side a'),positive(b,'Side b'),positive(c,'Side c')].sort((a,b)=>b-a);
  if(!(z>x-y))fail('Sides do not form a non-degenerate triangle.');
  // Kahan rearrangement, scale to avoid spurious overflow.
  const p=y/x,q=z/x;const area=.25*Math.sqrt((1+(p+q))*(q-(1-p))*(q+(1-p))*(1+(p-q)));
  return checked((area*x)*x);
}
function quadratic(a,b,c,format){
  if(a===0){if(b===0)return [row('Solution',c===0?'Every real x':'No solution')];return [row('x',divide(-c,b))];}
  const scale=2**Math.min(1023,Math.floor(Math.log2(Math.max(Math.abs(a),Math.abs(b),Math.abs(c)))));const aa=a/scale,bb=b/scale,cc=c/scale;
  if(!aa||(b!==0&&bb===0)||(c!==0&&cc===0)||(bb!==0&&bb*bb===0)||(cc!==0&&aa*cc===0))fail('Coefficient ratio is too extreme for reliable calculation.');
  const d=bb*bb-4*aa*cc;
  const originalD=(d*scale)*scale;
  const answer=[Number.isFinite(originalD)&&(d===0||originalD!==0)?row('Discriminant',originalD):row('Discriminant (scaled)',d)];
  if(d===0)return [...answer,row('x (double root)',divide(-bb,2*aa))];
  if(d<0){const real=divide(-bb,2*aa),imag=divide(Math.sqrt(-d),2*Math.abs(aa));return [...answer,row('x1',`${format(real)} + ${format(imag)}i`),row('x2',`${format(real)} - ${format(imag)}i`)];}
  const q=-.5*(bb+(bb>=0?1:-1)*Math.sqrt(d));const roots=[divide(q,aa),divide(cc,q)].sort((a,b)=>a-b);return [...answer,row('x1',roots[0]),row('x2',roots[1])];
}
function solve2(a,b,c,d,e,f){
  const s1=Math.max(Math.abs(a),Math.abs(b)),s2=Math.max(Math.abs(d),Math.abs(e));
  if(s1===0||s2===0){if((s1===0&&c!==0)||(s2===0&&f!==0))return [row('Solution','No solution')];return [row('Solution','Underdetermined; no unique solution')];}
  a/=s1;b/=s1;c=divide(c,s1);d/=s2;e/=s2;f=divide(f,s2);
  const det=a*e-b*d;
  if(det===0){return [row('Solution',a*f-c*d===0&&b*f-c*e===0?'Infinitely many solutions':'No solution')];}
  if(Math.abs(det)<1e-14)fail('System is nearly singular; a reliable solution cannot be displayed.');
  return [row('x',divide(c*e-b*f,det)),row('y',divide(a*f-c*d,det))];
}
const side=fields(['a','Side a',3],['b','Side b',4]);const threeSides=[...side,field('c','Side c',5)];
const radius=fields(['r','Radius',5]);const rh=[...radius,field('h','Height',8)];
const wh=fields(['w','Width',6],['h','Height',4]);
const xyz=fields(['x1','x1',0],['y1','y1',0],['x2','x2',3],['y2','y2',4]);
const L=(a,name)=>positive(a,name);
function alignedMatrix(values,format){
  const lines=values.map(r=>r.map(format));const widths=lines[0].map((_,i)=>Math.max(...lines.map(r=>r[i].length)));
  return lines.map(r=>r.map((v,i)=>v.padStart(widths[i])).join('   '));
}
function gaussian3(rows){
  // Normalize each equation, then use partial pivoting. Don't invent a
  // unique answer for a singular or ill-conditioned system.
  const a=rows.map(r=>{const scale=Math.max(...r.slice(0,3).map(Math.abs));if(!scale)return r.slice();return r.map(v=>divide(v,scale));});
  let rank=0;const cols=[];
  for(let j=0;j<3;j++){
    let pivot=rank;for(let k=rank+1;k<3;k++)if(Math.abs(a[k][j])>Math.abs(a[pivot][j]))pivot=k;
    if(Math.abs(a[pivot][j])<1e-14)continue;
    [a[rank],a[pivot]]=[a[pivot],a[rank]];
    const d=a[rank][j];a[rank]=a[rank].map(v=>divide(v,d));
    for(let k=0;k<3;k++)if(k!==rank){const factor=a[k][j];a[k]=a[k].map((v,i)=>checked(v-factor*a[rank][i]));}
    cols.push(j);rank++;
  }
  if(rank!==3){if(a.some(r=>r.slice(0,3).every(v=>Math.abs(v)<1e-14)&&Math.abs(r[3])>1e-12))return [row('Solution','No reliable unique solution (inconsistent or nearly singular)')];return [row('Solution','No reliable unique solution (singular or nearly singular)')];}
  const result=[a[0][3],a[1][3],a[2][3]];
  // Verify the residual of each original equation using scaled rows.
  for(const r of rows){const scale=Math.max(...r.map(Math.abs));if(!scale)continue;const residual=r.slice(0,3).reduce((sum,v,i)=>sum+v/scale*result[i],0)-r[3]/scale;const magnitude=r.slice(0,3).reduce((sum,v,i)=>sum+Math.abs(v/scale*result[i]),Math.abs(r[3]/scale));if(!Number.isFinite(residual)||!Number.isFinite(magnitude)||Math.abs(residual)>1e-10*Math.max(1,magnitude))fail('Solution failed residual verification.');}
  return ['x','y','z'].map((k,i)=>row(k,result[i]));
}
function exactFraction(a,b,c,d,operation){
  for(const x of [a,b,c,d])integer(x);if(b===0||d===0)fail('Denominator cannot be zero.');
  let A=BigInt(a),B=BigInt(b),C=BigInt(c),D=BigInt(d),n,q;
  if(operation==='add'){n=A*D+C*B;q=B*D;}else if(operation==='sub'){n=A*D-C*B;q=B*D;}else if(operation==='mul'){n=A*C;q=B*D;}else{if(C===0n)fail('Division by zero.');n=A*D;q=B*C;}
  if(q<0n){n=-n;q=-q;}let x=n<0n?-n:n,y=q;while(y)[x,y]=[y,x%y];n/=x;q/=x;return `${n}/${q}`;
}
const fractionFields=fields(['a','First numerator',2],['b','First denominator',3],['c','Second numerator',5],['d','Second denominator',7]);
function convertUnits(v,unit,power){nonnegative(v,'Quantity');const units={mm:.001,cm:.01,m:1,km:1000,in:.0254,ft:.3048,yd:.9144,mi:1609.344};if(!Object.hasOwn(units,unit))fail('Choose a source unit.');const suffix=power===2?'²':'³';return Object.entries(units).map(([u,f])=>row(u+suffix,v*(units[unit]/f)**power));}
const definitions=[
 tool('linear','Algebra','Linear equation',fields(['a','a',2],['b','b',-6]),'a*x + b = 0',({a,b})=>[row('x',a===0?(b===0?'Every real x':'No solution'):divide(-b,a))]),
 tool('quadratic','Algebra','Quadratic equation',fields(['a','a',1],['b','b',-5],['c','c',6]),'a*x^2 + b*x + c = 0',({a,b,c},ctx)=>quadratic(a,b,c,ctx.format)),
 tool('system2','Algebra','Two linear equations',fields(['a','a1',2],['b','b1',1],['c','c1',5],['d','a2',1],['e','b2',-1],['f','c2',1]),'a1*x + b1*y = c1\na2*x + b2*y = c2',({a,b,c,d,e,f})=>solve2(a,b,c,d,e,f)),
 tool('fraction','Algebra','Simplify fraction',fields(['a','Numerator',42],['b','Denominator',56]),'a / b, reduced by gcd',({a,b})=>{integer(a);integer(b);if(!b)fail('Denominator cannot be zero.');const g=gcd(a,b),sign=b<0?-1:1;return [row('Reduced fraction',`${a/g*sign}/${Math.abs(b/g)}`),row('Decimal',divide(a,b))];}),
 tool('percent','Algebra','Percentage and change',fields(['a','Base / original',120],['b','Percentage / new value',15]),'a * b / 100; (b-a)/a * 100',({a,b})=>[row('b percent of a',a*(b/100)),row('a increased by b%',a*(1+b/100)),row('a decreased by b%',a*(1-b/100)),row('Change from a to b (%)',a===0?'Undefined':divide(b-a,a)*100)]),
 tool('arithmetic','Algebra','Arithmetic sequence',fields(['a','First term',2],['d','Common difference',3],['n','Number of terms',10]),'a_n = a + (n-1)d; S_n = n(a+a_n)/2',({a,d,n})=>{bounded(n,'n',1,1000000);const last=checked(a+(n-1)*d);return [row('nth term',last),row('Sum',n*(a/2+last/2))];}),
 tool('geometric','Algebra','Geometric sequence',fields(['a','First term',2],['r','Common ratio',3],['n','Number of terms',5]),'a_n = a*r^(n-1); S_n = a*(r^n-1)/(r-1)',({a,r,n})=>{bounded(n,'n',1,10000);let term=a,total=a;for(let i=1;i<n;i++){term=checked(term*r);total=checked(total+term);}return [row('nth term',term),row('Sum',total)];}),
 tool('matrix2','Algebra','2 x 2 matrix',fields(['a','Top left',4],['b','Top right',7],['c','Bottom left',2],['d','Bottom right',6]),'det = ad-bc; inverse = [d,-b;-c,a]/det',({a,b,c,d},ctx)=>{const scale=Math.max(Math.abs(a),Math.abs(b),Math.abs(c),Math.abs(d));if(!scale)return [row('Determinant',0),row('Inverse','Singular')];const aa=a/scale,bb=b/scale,cc=c/scale,dd=d/scale,det=aa*dd-bb*cc;return [row('Determinant',(det*scale)*scale),...(det===0?[row('Inverse','Singular')]:Math.abs(det)<1e-14?[row('Inverse','Nearly singular; not computed')]:[...alignedMatrix([[dd/det/scale,-bb/det/scale],[-cc/det/scale,aa/det/scale]],ctx.format).map((v,i)=>row('Inverse row '+(i+1),v))])];}),
 tool('fractions','Algebra','Exact fraction arithmetic',fractionFields,'Add, subtract, multiply, divide; exact integer fractions',({a,b,c,d})=>[row('Sum',exactFraction(a,b,c,d,'add')),row('Difference',exactFraction(a,b,c,d,'sub')),row('Product',exactFraction(a,b,c,d,'mul')),row('Quotient',c===0?'Undefined (division by zero)':exactFraction(a,b,c,d,'div'))]),
 tool('exponential','Algebra','Exponential equation',fields(['a','Base',2],['b','Right-hand side',32]),'a^x = b; x = ln(b)/ln(a)',({a,b})=>{L(a,'Base');L(b,'Right-hand side');if(a===1)return [row('Solution',b===1?'Every real x':'No solution')];return [row('x',divide(Math.log(b),Math.log(a)))];}),
 tool('system3','Algebra','Three linear equations',fields(['a','a1',1],['b','b1',1],['c','c1',1],['d','d1',6],['e','a2',2],['f','b2',-1],['g','c2',1],['h','d2',3],['i','a3',1],['j','b3',2],['k','c3',-1],['l','d3',2]),'a1*x + b1*y + c1*z = d1\na2*x + b2*y + c2*z = d2\na3*x + b3*y + c3*z = d3',({a,b,c,d,e,f,g,h,i,j,k,l})=>gaussian3([[a,b,c,d],[e,f,g,h],[i,j,k,l]])),
 tool('complex','Algebra','Complex arithmetic',fields(['a','A real',2],['b','A imaginary',3],['c','B real',4],['d','B imaginary',-1]),'A = a + bi; B = c + di',({a,b,c,d},ctx)=>{const complex=(x,y)=>`${ctx.format(x)} ${y<0?'-':'+'} ${ctx.format(Math.abs(y))}i`;const scale=Math.max(Math.abs(c),Math.abs(d));let quotient='Undefined (division by zero)';if(scale){const x=c/scale,y=d/scale,den=x*x+y*y;quotient=complex((a/scale*x+b/scale*y)/den,(b/scale*x-a/scale*y)/den);}return [row('A + B',complex(a+c,b+d)),row('A - B',complex(a-c,b-d)),row('A * B',complex(a*c-b*d,a*d+b*c)),row('A / B',quotient),row('|A|',Math.hypot(a,b)),row('|B|',Math.hypot(c,d))];}),
 tool('polynomial','Algebra','Cubic polynomial value',fields(['a','x cubed coefficient',2],['b','x squared coefficient',-3],['c','x coefficient',4],['d','Constant',5],['x','x',2]),'f(x) = ax^3 + bx^2 + cx + d; derivative = 3ax^2 + 2bx + c',({a,b,c,d,x})=>[row('f(x)',((a*x+b)*x+c)*x+d),row("f'(x)",(3*a*x+2*b)*x+c)]),
 tool('rectangle','Plane geometry','Rectangle',wh,'A = w*h; P = 2(w+h); d = sqrt(w^2+h^2)',({w,h})=>{L(w,'Width');L(h,'Height');return [row('Area',w*h,2),row('Perimeter',2*(w+h),1),row('Diagonal',Math.hypot(w,h),1)];}),
 tool('square','Plane geometry','Square',fields(['s','Side',5]),'A = s^2; P = 4s; d = s*sqrt(2)',({s})=>{L(s,'Side');return [row('Area',s*s,2),row('Perimeter',4*s,1),row('Diagonal',s*Math.SQRT2,1)];}),
 tool('circle','Plane geometry','Circle',radius,'A = pi*r^2; C = 2*pi*r',({r})=>{L(r,'Radius');return [row('Area',Math.PI*r*r,2),row('Circumference',2*Math.PI*r,1),row('Diameter',2*r,1)];}),
 tool('annulus','Plane geometry','Annulus / ring',fields(['r','Outer radius',7],['i','Inner radius',3]),'A = pi*(R-r)*(R+r)',({r,i})=>{L(r,'Outer radius');nonnegative(i,'Inner radius');if(i>=r)fail('Inner radius must be less than outer radius.');return [row('Area',Math.PI*(r-i)*(r+i),2),row('Outer circumference',2*Math.PI*r,1),row('Inner circumference',2*Math.PI*i,1)];}),
 tool('sector','Plane geometry','Circular sector',fields(['r','Radius',6],['a','Central angle (degrees)',60]),'A = pi*r^2*angle/360; L = r*angle*pi/180',({r,a})=>{L(r,'Radius');if(a<=0||a>360)fail('Central angle must be greater than 0 and at most 360 degrees.');const theta=a*Math.PI/180;return [row('Area',r*r*theta/2,2),row('Arc length',r*theta,1),row('Chord',2*r*Math.sin(theta/2),1)];}),
 tool('triangle','Plane geometry','Triangle (three sides)',threeSides,'Heron area; angles by side lengths',({a,b,c})=>[row('Area',triangleArea(a,b,c),2),row('Perimeter',a+b+c,1),row('Angle A (degrees)',angle(a,b,c)),row('Angle B (degrees)',angle(b,c,a)),row('Angle C (degrees)',angle(c,a,b))]),
 tool('righttriangle','Plane geometry','Right triangle',side,'c = hypot(a,b); A = ab/2',({a,b})=>{L(a,'Leg a');L(b,'Leg b');return [row('Hypotenuse',Math.hypot(a,b),1),row('Area',a*b/2,2),row('Angle opposite a (degrees)',degrees(Math.atan2(a,b),'deg')),row('Angle opposite b (degrees)',degrees(Math.atan2(b,a),'deg'))];}),
 tool('triangleSAS','Plane geometry','Triangle (side-angle-side)',fields(['a','Side a',5],['b','Side b',7],['c','Included angle (degrees)',60]),'A = a*b*sin(C)/2; c^2 = (a-b)^2 + 4ab*sin(C/2)^2',({a,b,c})=>{L(a,'Side a');L(b,'Side b');if(!(c>0&&c<180))fail('Angle must be between 0 and 180 degrees.');const t=radians(c,'deg'),length=Math.hypot(a-b,2*Math.sqrt(a)*Math.sqrt(b)*Math.sin(t/2));return [row('Area',a*b*Math.sin(t)/2,2),row('Third side',length,1),row('Perimeter',a+b+length,1)];}),
 tool('parallelogram','Plane geometry','Parallelogram',fields(['b','Base',8],['s','Other side',5],['h','Perpendicular height',4]),'A = b*h; P = 2(b+s)',({b,s,h})=>{L(b,'Base');L(s,'Side');L(h,'Height');if(h>s)fail('Height cannot exceed the other side.');return [row('Area',b*h,2),row('Perimeter',2*(b+s),1)];}),
 tool('trapezoid','Plane geometry','Trapezoid',fields(['a','Parallel side a',5],['b','Parallel side b',9],['h','Height',4]),'A = (a+b)*h/2',({a,b,h})=>{L(a,'Side a');L(b,'Side b');L(h,'Height');return [row('Area',(a/2+b/2)*h,2),row('Midline',(a+b)/2,1)];}),
 tool('ellipse','Plane geometry','Ellipse',fields(['a','Semi-axis a',6],['b','Semi-axis b',4]),'A = pi*a*b; perimeter (Ramanujan approximation)',({a,b})=>{L(a,'Semi-axis a');L(b,'Semi-axis b');const h=((a-b)/(a+b))**2;return [row('Area',Math.PI*a*b,2),row('Perimeter (approx.)',Math.PI*(a+b)*(1+3*h/(10+Math.sqrt(4-3*h))),1)];}),
 tool('polygon','Plane geometry','Regular polygon',fields(['n','Number of sides',6],['s','Side length',5]),'A = n*s^2/(4*tan(pi/n)); P = n*s',({n,s})=>{bounded(n,'Sides',3,100000);L(s,'Side length');return [row('Area',n*s*s/(4*Math.tan(Math.PI/n)),2),row('Perimeter',n*s,1),row('Interior angle (degrees)',180-360/n),row('Apothem',s/(2*Math.tan(Math.PI/n)),1)];}),
 tool('rhombus','Plane geometry','Rhombus from diagonals',fields(['a','Diagonal 1',6],['b','Diagonal 2',8]),'A = d1*d2/2; side = hypot(d1/2,d2/2)',({a,b})=>{L(a,'Diagonal 1');L(b,'Diagonal 2');const side=Math.hypot(a/2,b/2);return [row('Area',a*b/2,2),row('Side',side,1),row('Perimeter',4*side,1)];}),
 tool('triangleASA','Plane geometry','Triangle (angle-side-angle)',fields(['a','Angle A (degrees)',30],['b','Included side c',10],['c','Angle B (degrees)',60]),'C = 180-A-B; a/sin(A) = b/sin(B) = c/sin(C)',({a,b,c})=>{L(b,'Included side');if(!(a>0&&c>0&&a+c<180))fail('Angles must be positive and sum to less than 180 degrees.');const C=180-a-c,sideA=divide(b*trig(a,'deg','sin'),trig(C,'deg','sin')),sideB=divide(b*trig(c,'deg','sin'),trig(C,'deg','sin'));return [row('Angle C (degrees)',C),row('Side a',sideA,1),row('Side b',sideB,1),row('Area',sideA*sideB*trig(C,'deg','sin')/2,2)];}),
 tool('segment','Plane geometry','Circular segment',fields(['r','Radius',5],['a','Central angle (degrees)',90]),'A = r^2*(theta-sin(theta))/2; theta in radians',({r,a})=>{L(r,'Radius');if(!(a>0&&a<=360))fail('Central angle must be greater than 0 and at most 360 degrees.');const t=radians(a,'deg'),s=Math.abs(t)<1e-3?t**3/6-t**5/120+t**7/5040:t-Math.sin(t);return [row('Area',r*r*s/2,2),row('Arc length',r*t,1),row('Chord',2*r*Math.sin(t/2),1)];}),
 tool('cube','Solid geometry','Cube',fields(['s','Edge',5]),'V = s^3; A = 6s^2; d = s*sqrt(3)',({s})=>{L(s,'Edge');return [row('Volume',s**3,3),row('Surface area',6*s*s,2),row('Space diagonal',s*Math.sqrt(3),1)];}),
 tool('cuboid','Solid geometry','Rectangular prism',fields(['l','Length',7],['w','Width',5],['h','Height',4]),'V = l*w*h; A = 2(lw+lh+wh)',({l,w,h})=>{L(l,'Length');L(w,'Width');L(h,'Height');return [row('Volume',l*w*h,3),row('Surface area',2*(l*w+l*h+w*h),2),row('Space diagonal',Math.hypot(l,w,h),1)];}),
 tool('sphere','Solid geometry','Sphere',radius,'V = 4*pi*r^3/3; A = 4*pi*r^2',({r})=>{L(r,'Radius');return [row('Volume',4/3*Math.PI*r**3,3),row('Surface area',4*Math.PI*r*r,2)];}),
 tool('hemisphere','Solid geometry','Hemisphere',radius,'V = 2*pi*r^3/3; curved A = 2*pi*r^2',({r})=>{L(r,'Radius');return [row('Volume',2/3*Math.PI*r**3,3),row('Curved surface',2*Math.PI*r*r,2),row('Total surface',3*Math.PI*r*r,2)];}),
 tool('cylinder','Solid geometry','Cylinder',rh,'V = pi*r^2*h; A = 2*pi*r(r+h)',({r,h})=>{L(r,'Radius');L(h,'Height');return [row('Volume',Math.PI*r*r*h,3),row('Lateral area',2*Math.PI*r*h,2),row('Total surface',2*Math.PI*r*(r+h),2)];}),
 tool('cone','Solid geometry','Cone',rh,'V = pi*r^2*h/3; slant = hypot(r,h)',({r,h})=>{L(r,'Radius');L(h,'Height');const l=Math.hypot(r,h);return [row('Volume',Math.PI*r*r*h/3,3),row('Slant height',l,1),row('Lateral area',Math.PI*r*l,2),row('Total surface',Math.PI*r*(l+r),2)];}),
 tool('pyramid','Solid geometry','Square pyramid',fields(['s','Base side',6],['h','Vertical height',8]),'V = s^2*h/3; A = s^2 + 2*s*slant',({s,h})=>{L(s,'Base side');L(h,'Height');const l=Math.hypot(s/2,h);return [row('Volume',s*s*h/3,3),row('Slant height',l,1),row('Total surface',s*s+2*s*l,2)];}),
 tool('frustum','Solid geometry','Conical frustum',fields(['r','Radius 1',6],['s','Radius 2',3],['h','Height',8]),'V = pi*h*(R^2+Rr+r^2)/3',({r,s,h})=>{L(r,'Radius 1');L(s,'Radius 2');L(h,'Height');const l=Math.hypot(r-s,h);return [row('Volume',Math.PI*h*(r*r+r*s+s*s)/3,3),row('Slant height',l,1),row('Total surface',Math.PI*(r*r+s*s+(r+s)*l),2)];}),
 tool('prism','Solid geometry','Prism / pyramid from base area',fields(['a','Base area (unit squared)',20],['h','Vertical height',7]),'Prism V = A*h; pyramid V = A*h/3',({a,h})=>{L(a,'Base area');L(h,'Height');return [row('Prism volume',a*h,3),row('Pyramid volume',a*h/3,3)];}),
 tool('torus','Solid geometry','Torus (ring)',fields(['r','Major radius',5],['s','Tube radius',2]),'V = 2*pi^2*R*r^2; A = 4*pi^2*R*r',({r,s})=>{L(r,'Major radius');L(s,'Tube radius');if(s>=r)fail('Major radius must be greater than tube radius.');return [row('Volume',2*Math.PI**2*r*s*s,3),row('Surface area',4*Math.PI**2*r*s,2)];}),
 tool('coordinates','Coordinates & vectors','Two points / slope',xyz,'d = hypot(dx,dy); midpoint = (P+Q)/2; slope = dy/dx',({x1,y1,x2,y2},ctx)=>{const dx=x2-x1,dy=y2-y1;return [row('Distance',Math.hypot(dx,dy),1),row('Midpoint',`(${ctx.format(x1/2+x2/2)}, ${ctx.format(y1/2+y2/2)})`),row('Slope',dx===0?(dy===0?'Undefined (same point)':'Undefined (vertical)'):divide(dy,dx)),row('Direction (degrees)',dx===0&&dy===0?'Undefined':degrees(Math.atan2(dy,dx),'deg'))];}),
 tool('coordinates3','Coordinates & vectors','Two 3D points',fields(['x1','x1',0],['y1','y1',0],['z1','z1',0],['x2','x2',3],['y2','y2',4],['z2','z2',12]),'d = hypot(dx,dy,dz); midpoint = (P+Q)/2',({x1,y1,z1,x2,y2,z2},ctx)=>[row('Distance',Math.hypot(x2-x1,y2-y1,z2-z1),1),row('Midpoint',`(${ctx.format(x1/2+x2/2)}, ${ctx.format(y1/2+y2/2)}, ${ctx.format(z1/2+z2/2)})`)]),
 tool('pointline','Coordinates & vectors','Point to line distance',fields(['a','Line coefficient a',3],['b','Line coefficient b',4],['c','Line constant c',-10],['x','Point x',2],['y','Point y',1]),'Line ax+by+c=0; distance = |ax+by+c|/hypot(a,b)',({a,b,c,x,y})=>{const n=Math.hypot(a,b);if(!n)fail('Line requires nonzero a or b.');return [row('Distance',Math.abs(a/n*x+b/n*y+c/n),1)];}),
 tool('vector3','Coordinates & vectors','3D vectors',fields(['ax','A.x',1],['ay','A.y',2],['az','A.z',3],['bx','B.x',4],['by','B.y',5],['bz','B.z',6]),'A dot B; A cross B; magnitudes; included angle',({ax,ay,az,bx,by,bz},ctx)=>{const am=Math.hypot(ax,ay,az),bm=Math.hypot(bx,by,bz);const dot=ax*bx+ay*by+az*bz;const cross=[ay*bz-az*by,az*bx-ax*bz,ax*by-ay*bx];let theta='Undefined (zero vector)';if(am&&bm){const a=[ax/am,ay/am,az/am],b=[bx/bm,by/bm,bz/bm];theta=degrees(Math.atan2(Math.hypot(a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]),a.reduce((s,x,i)=>s+x*b[i],0)),'deg');}return [row('Magnitude A',am),row('Magnitude B',bm),row('Dot product',dot),row('Cross product',`(${cross.map(ctx.format).join(', ')})`),row('Angle (degrees)',theta)];}),
 tool('polar','Coordinates & vectors','Polar to Cartesian',fields(['r','Radius',5],['a','Angle (degrees)',30]),'x = r*cos(theta); y = r*sin(theta)',({r,a})=>{nonnegative(r,'Radius');return [row('x',r*trig(a,'deg','cos'),1),row('y',r*trig(a,'deg','sin'),1)];}),
 tool('cartesian','Coordinates & vectors','Cartesian to polar',fields(['x','x',3],['y','y',4]),'r = hypot(x,y); theta = atan2(y,x)',({x,y})=>[row('Radius',Math.hypot(x,y),1),row('Angle (degrees)',x===0&&y===0?'Undefined':degrees(Math.atan2(y,x),'deg'))]),
 tool('areaconvert','Conversions','Area conversion',fields(['v','Area',1]),'Convert squared units using the square of the length conversion',({v},ctx)=>convertUnits(v,ctx.unit,2)),
 tool('volumeconvert','Conversions','Volume conversion',fields(['v','Volume',1]),'Convert cubed units using the cube of the length conversion',({v},ctx)=>convertUnits(v,ctx.unit,3)),
 tool('lengthconvert','Conversions','Length conversion',fields(['v','Length',1]),'m = input * selected length unit',({v},ctx)=>{nonnegative(v,'Length');const units={mm:.001,cm:.01,m:1,km:1000,in:.0254,ft:.3048,yd:.9144,mi:1609.344};if(!Object.hasOwn(units,ctx.unit))fail('Choose a length unit.');return Object.entries(units).map(([u,f])=>row(u,v*(units[ctx.unit]/f)));})
];
const CALCULATOR_TOOLS=Object.freeze(definitions.map(t=>Object.freeze({...t,inputs:Object.freeze(t.inputs.map(Object.freeze))})));
const lookup=new Map(CALCULATOR_TOOLS.map(t=>[t.id,t]));
const LENGTH_UNITS=Object.freeze(['','mm','cm','m','km','in','ft','yd','mi']);
function calculateTool(id, input, options={}) {
  const t=lookup.get(id);if(!t)fail('Unknown calculator tool.');
  const angle=options.angle==='rad'?'rad':'deg',unit=LENGTH_UNITS.includes(options.unit)?options.unit:'',precision=options.precision??14,format=x=>formatNumber(x,precision);
  const values={};for(const f of t.inputs){try{const raw=String(input[f.name]??'');if(t.id==='fraction'||t.id==='fractions'){if(!/^[+-]?\d{1,16}$/.test(raw.trim()))fail('Enter a whole integer, not an expression.');values[f.name]=integer(Number(raw));}else values[f.name]=evaluateExpression(raw,options);}catch(e){fail(`${f.label}: ${e.message}`);}}
  const rows=t.calculate(values,{angle,unit,format});
  return {title:t.label,formula:t.formula,inputs:[...t.inputs.map(f=>`${f.label} = ${format(values[f.name])}`),...(unit&&t.group!=='Algebra'?[`Length unit: ${unit}${t.id==='areaconvert'?'²':t.id==='volumeconvert'?'³':''}`]:[])],rows:rows.map(r=>({label:r.label,value:typeof r.value==='number'?format(r.value):r.value,unit:r.power&&unit?unit+(['','', '\u00b2','\u00b3'][r.power]||''):''})),number:rows.length===1&&typeof rows[0].value==='number'?rows[0].value:null};
}
function calculateScientific(expression,options={}){
 const angle=options.angle==='rad'?'rad':'deg';const n=evaluateExpression(expression,options);
 return {title:'Scientific calculation',formula:String(expression).trim(),inputs:[`Angle mode: ${angle==='deg'?'DEG':'RAD'}`],rows:[{label:'Result',value:formatNumber(n,options.precision??14),unit:''}],number:n};
}
// Clipboard uses readable plain text with a recognizable header, not HTML or executable data.
const CALC_HEADER='Memory Map calculation';
function resultText(result){return [CALC_HEADER,result.title,'',...result.formula.split('\n'),...result.inputs,'',...result.rows.map(r=>`${r.label}: ${r.value}${r.unit?' '+r.unit:''}`)].join('\n');}
function parseCalculationText(value){
 if(typeof value!=='string'||value.length>12000)return null;
 const normalized=value.replace(/\r\n?/g,'\n').replace(/\n$/,'');
 if(!normalized.startsWith(CALC_HEADER+'\n')||normalized.split('\n').length>100||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(normalized))return null;
 return normalized;
}

// Rich notes use a DOM block boundary. Source mode uses the end of a complete
// Markdown block; never insert a new fence inside a code, math or details block.
function calculationSourceOffset(source, cursor) {
  if(typeof source!=='string'||!Number.isInteger(cursor)||cursor<0||cursor>source.length)fail('Invalid source insertion point.');
  if(!source.length)return 0;
  const lines=[];let start=0;for(const raw of source.split('\n')){lines.push({start,end:start+raw.length,text:raw.replace(/\r$/,'')});start+=raw.length+1;}
  let wanted=lines.findIndex(l=>cursor<=l.end);if(wanted<0)wanted=lines.length-1;
  const blocks=[];let i=0;
  while(i<lines.length){
    const first=i,line=lines[i].text,marker=line.match(/^ {0,3}(`{3,}|~{3,})/),math=/^\s*\$\$\s*$/.test(line),details=/^\s*<details\b/i.test(line);
    if(!line.trim()){blocks.push({first,last:i,closed:true});i++;continue;}
    if(marker||math||details){
      const finish=t=>marker?new RegExp(`^ {0,3}${marker[1][0]}{${marker[1].length},}\\s*$`).test(t):math?/^\s*\$\$\s*$/.test(t):/<\/details>\s*$/i.test(t);
      if(details&&finish(line)){blocks.push({first,last:i,closed:true});i++;continue;}
      i++;while(i<lines.length&&!finish(lines[i].text))i++;
      const closed=i<lines.length;blocks.push({first,last:Math.min(i,lines.length-1),closed});if(closed)i++;continue;
    }
    i++;while(i<lines.length&&lines[i].text.trim()&&!/^ {0,3}(`{3,}|~{3,})/.test(lines[i].text)&&!/^\s*\$\$\s*$/.test(lines[i].text)&&!/^\s*<details\b/i.test(lines[i].text))i++;
    blocks.push({first,last:i-1,closed:true});
  }
  const block=blocks.find(b=>wanted>=b.first&&wanted<=b.last);if(!block?.closed)fail('Close the unfinished Markdown block before inserting a calculation.');return lines[block.last].end;
}

return {SCIENTIFIC_FUNCTIONS,evaluateExpression,formatNumber,CALCULATOR_TOOLS,LENGTH_UNITS,calculateTool,calculateScientific,CALC_HEADER,resultText,parseCalculationText,calculationSourceOffset};
})();
export const SCIENTIFIC_FUNCTIONS=mmCalculatorCore.SCIENTIFIC_FUNCTIONS;
export const evaluateExpression=mmCalculatorCore.evaluateExpression;
export const formatNumber=mmCalculatorCore.formatNumber;
export const CALCULATOR_TOOLS=mmCalculatorCore.CALCULATOR_TOOLS;
export const LENGTH_UNITS=mmCalculatorCore.LENGTH_UNITS;
export const calculateTool=mmCalculatorCore.calculateTool;
export const calculateScientific=mmCalculatorCore.calculateScientific;
export const CALC_HEADER=mmCalculatorCore.CALC_HEADER;
export const resultText=mmCalculatorCore.resultText;
export const parseCalculationText=mmCalculatorCore.parseCalculationText;
export const calculationSourceOffset=mmCalculatorCore.calculationSourceOffset;

const mmCalculatorUI=(()=>{
const {CALCULATOR_TOOLS, SCIENTIFIC_FUNCTIONS, LENGTH_UNITS, calculateScientific, calculateTool, resultText, parseCalculationText, formatNumber}=mmCalculatorCore;

// The readable plain-text form also works in other apps. On older WebKit
// runtimes, fall back to the native selection/copy command while the dialog is open.
async function copyCalculation(text, host=document.body){
  if(typeof text!=="string"||!text)throw new Error("Nothing to copy.");
  const fallback=()=>{
    const previous=document.activeElement, selection=window.getSelection(), range=selection?.rangeCount?selection.getRangeAt(0).cloneRange():null;
    const input=document.createElement("textarea");input.value=text;input.readOnly=true;input.setAttribute("aria-label","Copy calculation");
    Object.assign(input.style,{position:"fixed",left:"0",top:"0",width:"1px",height:"1px",opacity:"0"});host.append(input);
    try{input.focus({preventScroll:true});input.select();if(!document.execCommand("copy"))throw new Error("Clipboard unavailable. Select the result and copy it manually.");}
    finally{input.remove();if(previous?.isConnected)previous.focus({preventScroll:true});if(range&&selection){selection.removeAllRanges();selection.addRange(range);}}
  };
  // Prefer the synchronous path in a native WebView so the click's user
  // activation is not lost if navigator.clipboard is unavailable or rejects.
  if(!navigator.clipboard?.writeText){fallback();return;}
  try{await navigator.clipboard.writeText(text);}catch{fallback();}
}
function calculationCardHtml(text){
  const valid=parseCalculationText(text);if(!valid)return null;
  const escape=s=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
  // Never interpret a formula or a clipboard payload as HTML/Markdown.
  return `<section class="n-calculation" contenteditable="false"><header><span>Calculation</span><button type="button" data-calc-copy aria-label="Copy calculation">Copy</button><button type="button" data-bact="delete" aria-label="Remove calculation">×</button></header><pre tabindex="0">${escape(valid)}</pre><span class="sr-only" data-calc-feedback aria-live="polite"></span></section>`;
}
function setupCalculator(dialog,{insert,canInsert,onClose}={}){
 const $=id=>dialog.querySelector('#calc-'+id), expression=$('expression'), output=$('output'), toolSelect=$('tool'), fieldset=$('fields'), unit=$('unit'), angle=$('angle'), precision=$('precision'), status=$('status'), history=$('history');
 let mode='scientific',last=null,lastNumber=0,entries=[],currentTool=null,context=null;
 const setStatus=(s,error=false)=>{status.textContent=t(s);status.classList.toggle('error',error);};
 const refreshActions=()=>{$('copy').disabled=!last;$('copy-value').disabled=!last||last.rows.length!==1;$('insert').disabled=!last||!canInsert?.(context);};
 function invalidate(){last=null;output.textContent='';setStatus('');refreshActions();}
 const options=()=>({angle:angle.value,unit:unit.value,precision:Number(precision.value),ans:lastNumber});
 function renderFields(){
   const tool=CALCULATOR_TOOLS.find(x=>x.id===toolSelect.value);currentTool=tool;fieldset.replaceChildren();
   if(!tool)return;
   for(const f of tool.inputs){const label=document.createElement('label'),input=document.createElement('input');label.textContent=t(f.label);label.dataset.uiSource=f.label;input.type='text';input.name=f.name;input.value=f.example;input.maxLength=180;input.autocomplete='off';input.spellcheck=false;input.setAttribute('aria-label',t(f.label));input.addEventListener('input',invalidate);label.append(input);fieldset.append(label);}
   $('formula').textContent=tool.formula;
   $('unit-wrap').hidden=tool.group==='Algebra';
   if(tool.group==='Conversions'&&!unit.value)unit.value='m';
   invalidate();
 }
 function placeEvaluate(){const button=$('evaluate');$(mode==='scientific'?'scientific-submit':'tools-submit').append(button);}
 function setMode(value){mode=value;placeEvaluate();expression.hidden=mode!=='scientific';$('scientific').hidden=mode!=='scientific';$('templates').hidden=mode!=='tools';for(const b of dialog.querySelectorAll('[data-calc-mode]'))b.setAttribute('aria-pressed',String(b.dataset.calcMode===mode));invalidate();if(mode==='scientific')expression.focus();else toolSelect.focus();}
 function renderHistory(){history.replaceChildren();if(!entries.length){const p=document.createElement('p');p.textContent=t('Calculations appear here for this session.');history.append(p);return;}
   entries.forEach((entry,i)=>{const b=document.createElement('button');b.type='button';b.className='calc-history-item';b.textContent=`${entry.result.title} — ${entry.result.rows[0].value}`;b.title='Reuse this calculation';b.addEventListener('click',()=>{setMode(entry.mode);angle.value=entry.angle;precision.value=entry.precision;unit.value=entry.unit;if(entry.mode==='scientific')expression.value=entry.expression;else{toolSelect.value=entry.tool;renderFields();for(const [key,value] of Object.entries(entry.inputs)){const input=fieldset.querySelector(`[name="${key}"]`);if(input)input.value=value;}}last=entry.result;if(last.number!==null)lastNumber=last.number;showResult();});history.append(b);});
 }
 // Group plain decimal numbers for display only; keep the parser, copy and note export exact.
 const readableNumber=value=>String(value).replace(/^-?\d+(?=(?:\.\d+)?$)/,digits=>digits.replace(/\B(?=(\d{3})+(?!\d))/g,'\u202f'));
 function showResult(){
   output.textContent=last.rows.map(r=>`${last.rows.length>1?t(r.label)+': ':''}${readableNumber(r.value)}${r.unit?' '+r.unit:''}`).join('\n');
   setStatus('');refreshActions();
 }
 function doCalculate(){
   try{
     const input=Object.fromEntries([...fieldset.querySelectorAll('input')].map(el=>[el.name,el.value]));
     const result=mode==='scientific'?calculateScientific(expression.value,options()):calculateTool(toolSelect.value,input,options());
     last=result;if(result.number!==null)lastNumber=result.number;
     entries.unshift({result,mode,expression:expression.value,inputs:input,tool:toolSelect.value,angle:angle.value,precision:precision.value,unit:unit.value});entries=entries.slice(0,30);showResult();renderHistory();
   }catch(e){last=null;output.textContent=t('No result');setStatus(e.message||'Could not calculate.',true);refreshActions();}
 }
 for(const group of [...new Set(CALCULATOR_TOOLS.map(t=>t.group))]){const optgroup=document.createElement('optgroup');optgroup.label=t(group);optgroup.dataset.uiSource=group;for(const tool of CALCULATOR_TOOLS.filter(tool=>tool.group===group))optgroup.append(new Option(t(tool.label),tool.id));toolSelect.append(optgroup);}
 for(const u of LENGTH_UNITS)unit.append(new Option(u||t('No unit'),u));
 const categories={"Basic":['sqrt','cbrt','root','abs','pow','exp','ln','log','log10','log2'],"Trigonometry":['sin','cos','tan','sec','csc','cot','asin','acos','atan','atan2','sinh','cosh','tanh','asinh','acosh','atanh','rad','deg'],"Statistics":['min','max','sum','mean','median','stddev','stdev','variance','ncr','npr'],"More functions":[]};
 const used=new Set(Object.values(categories).flat());categories['More functions']=SCIENTIFIC_FUNCTIONS.filter(f=>!used.has(f));
 let group='Basic';const labels={sqrt:'√x',cbrt:'∛x',root:'ⁿ√x',abs:'|x|',pow:'xʸ',log10:'log₁₀',log2:'log₂',fact:'n!',ncr:'nCr',npr:'nPr'};
 const examples={sqrt:'√(81) = 9',cbrt:'∛(27) = 3',root:'root(27, 3) = 3',pow:'pow(2, 8) = 256',log:'log(8, 2) = 3',log10:'log10(100) = 2',log2:'log2(32) = 5',abs:'abs(-5) = 5',ncr:'ncr(5, 2) = 10',npr:'npr(5, 2) = 20',mod:'mod(17, 5) = 2',atan2:'atan2(1, 1)',gcd:'gcd(12, 8) = 4',lcm:'lcm(12, 8) = 24',mean:'mean(2, 4, 6) = 4',median:'median(1, 3, 7) = 3',sum:'sum(2, 4, 6) = 12',hypot:'hypot(3, 4) = 5'};
 const insertKey=(key)=>{
   if(key.endsWith('('))$('key-hint').textContent=examples[key.slice(0,-1)]||`${key}x)`;
   const value=expression.value,a=expression.selectionStart??value.length,z=expression.selectionEnd??a,selected=value.slice(a,z);
   if(key==='1/'){
     // Reciprocal is a unary operation, not a string appended after the value.
     if(selected)expression.setRangeText(`1/(${selected})`,a,z,'end');
     else if(value.trim())expression.setRangeText(`1/(${value})`,0,value.length,'end');
     else{expression.setRangeText('1/()',a,z,'end');expression.setSelectionRange(a+3,a+3);}
   }else if(key===')'&&a===z&&value[a]===')'){
     // Step over an existing closing parenthesis inserted by a function key.
     expression.setSelectionRange(a+1,a+1);expression.focus({preventScroll:true});return;
   }else if(key.endsWith('(')){
     expression.setRangeText(key+selected+')',a,z,'end');expression.setSelectionRange(a+key.length,a+key.length+selected.length);
   }else if((key==='^2'||key==='^')&&selected){expression.setRangeText(`(${selected})${key}`,a,z,'end');}
   else expression.setRangeText(key,a,z,'end');
   expression.focus({preventScroll:true});invalidate();
 };
 function renderKeys(){const tabs=$('key-tabs'),keys=$('extra-keys');tabs.replaceChildren();keys.replaceChildren();for(const name of Object.keys(categories)){const button=document.createElement('button');button.type='button';button.textContent=t(name);button.setAttribute('aria-pressed',String(name===group));button.addEventListener('pointerdown',e=>e.preventDefault());button.addEventListener('click',()=>{group=name;renderKeys();expression.focus({preventScroll:true});});tabs.append(button);}for(const f of categories[group]){const button=document.createElement('button');button.type='button';button.textContent=labels[f]||f;button.dataset.function=f;button.title=f+'(…)';button.setAttribute('aria-label',f);button.addEventListener('pointerdown',e=>e.preventDefault());button.addEventListener('click',()=>insertKey(f+'('));keys.append(button);}}
 renderKeys();window.addEventListener('xotira-lang-change',()=>{renderKeys();for(const g of toolSelect.querySelectorAll('optgroup'))g.label=t(g.dataset.uiSource);for(const opt of toolSelect.options){const tool=CALCULATOR_TOOLS.find(x=>x.id===opt.value);if(tool)opt.textContent=t(tool.label);}for(const label of fieldset.querySelectorAll('label[data-ui-source]')){label.firstChild.nodeValue=t(label.dataset.uiSource);label.querySelector('input').setAttribute('aria-label',t(label.dataset.uiSource));}unit.options[0].textContent=t('No unit');if(last)showResult();else output.textContent='';if(!entries.length)renderHistory();});for(const b of dialog.querySelectorAll('[data-calc-example]'))b.addEventListener('click',()=>{expression.value=b.dataset.calcExample;if(b.dataset.calcExampleAngle)angle.value=b.dataset.calcExampleAngle;expression.focus();doCalculate();});
 for(const f of SCIENTIFIC_FUNCTIONS)$('function').append(new Option(f+'(…)',f));
 $('function').addEventListener('change',()=>{const f=$('function').value;if(!f)return;const a=expression.selectionStart,z=expression.selectionEnd;insertKey(f+'(');$('function').value='';});
 for(const b of dialog.querySelectorAll('[data-calc-mode]'))b.addEventListener('click',()=>setMode(b.dataset.calcMode));
 toolSelect.addEventListener('change',renderFields);expression.addEventListener('input',invalidate);angle.addEventListener('change',invalidate);precision.addEventListener('change',invalidate);unit.addEventListener('change',invalidate);
 for(const b of dialog.querySelectorAll('[data-calc-key]')){b.addEventListener('pointerdown',e=>e.preventDefault());b.addEventListener('click',()=>{const key=b.dataset.calcKey;if(key==='clear'){expression.value='';}else if(key==='back'){const a=expression.selectionStart,z=expression.selectionEnd,value=expression.value;if(a===z&&value[a-1]==='('&&value[a]===')'){const fn=value.slice(0,a-1).match(/[a-z][a-z0-9_]*$/i),start=fn&&SCIENTIFIC_FUNCTIONS.includes(fn[0].toLowerCase())?a-1-fn[0].length:a-1;expression.setRangeText('',start,a+1,'end');}else expression.setRangeText('',a===z?Math.max(0,a-1):a,z,'end');}else{insertKey(key);return;}expression.focus({preventScroll:true});invalidate();});}
 $('form').addEventListener('submit',e=>{e.preventDefault();doCalculate();});
 $('copy').addEventListener('click',async()=>{if(!last)return;try{await copyCalculation(resultText(last),dialog);setStatus('Calculation copied. Paste it in a note to insert a formatted block.');}catch(e){setStatus(e.message,true);}});
 $('copy-value').addEventListener('click',async()=>{if(!last||last.rows.length!==1)return;try{await copyCalculation(`${last.rows[0].value}${last.rows[0].unit?' '+last.rows[0].unit:''}`,dialog);setStatus('Value copied.');}catch(e){setStatus(e.message,true);}});
 $('insert').addEventListener('click',()=>{if(!last)return;try{if(!canInsert?.(context)||!insert?.(resultText(last),context))throw new Error('The note or insertion point changed. Close the calculator and select the target paragraph again.');dialog.close('inserted');}catch(e){setStatus(e.message,true);}});
 $('close').addEventListener('click',()=>dialog.close());$('clear-history').addEventListener('click',()=>{entries=[];renderHistory();setStatus('History cleared.');});
 dialog.addEventListener('close',()=>{const old=context;context=null;onClose?.(old,dialog.returnValue);});
 renderFields();renderHistory();placeEvaluate();
 return {open(anchor){if(dialog.open)return;context=anchor;dialog.returnValue='';dialog.showModal();refreshActions();if(mode==='scientific')expression.focus();else toolSelect.focus();},reset(){lastNumber=0;entries=[];expression.value='';last=null;context=null;angle.value='deg';precision.value='14';unit.value='';toolSelect.selectedIndex=0;renderFields();mode='scientific';placeEvaluate();expression.hidden=false;$('scientific').hidden=false;$('templates').hidden=true;for(const b of dialog.querySelectorAll('[data-calc-mode]'))b.setAttribute('aria-pressed',String(b.dataset.calcMode===mode));invalidate();renderHistory();if(dialog.open)dialog.close();}};
}

return {copyCalculation,calculationCardHtml,setupCalculator};
})();
export const copyCalculation=mmCalculatorUI.copyCalculation;
export const calculationCardHtml=mmCalculatorUI.calculationCardHtml;
export const setupCalculator=mmCalculatorUI.setupCalculator;

export function openImageRotation(image,name,saveBlob,insertCopy){
 if(!image?.naturalWidth||!image?.naturalHeight)return;
 const d=document.createElement('dialog');d.className='mm-image-rotation';let angle=0;const heading=document.createElement('h2');heading.textContent=t('Rotate image');const canvas=document.createElement('canvas');canvas.setAttribute('aria-label',t('Rotated preview'));const actions=document.createElement('div');actions.className='calc-actions';const b=(label,fn)=>{const button=document.createElement('button');button.type='button';button.textContent=t(label);button.addEventListener('click',fn);return button;};
 const paint=()=>{const w=image.naturalWidth,h=image.naturalHeight,scale=Math.min(1,4096/Math.max(w,h),Math.sqrt(16000000/(w*h))),sw=Math.max(1,Math.round(w*scale)),sh=Math.max(1,Math.round(h*scale));canvas.width=angle%180?sh:sw;canvas.height=angle%180?sw:sh;const ctx=canvas.getContext('2d');ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(angle*Math.PI/180);ctx.drawImage(image,-sw/2,-sh/2,sw,sh);};
 actions.append(b('Rotate left',()=>{angle=(angle+270)%360;paint();}),b('Rotate right',()=>{angle=(angle+90)%360;paint();}),b('Download rotated PNG',()=>canvas.toBlob(blob=>{if(blob)void saveBlob(blob,String(name||'image').replace(/\.[^.]+$/,'')+'-rotated.png');},'image/png')),b('Close',()=>d.close()));
 if(insertCopy){const add=b('Insert rotated copy into note',()=>{add.disabled=true;canvas.toBlob(async blob=>{try{if(!blob)throw Error(t('Could not rotate image'));await insertCopy(blob,String(name||'image').replace(/\.[^.]+$/,'')+'-rotated.png');d.close();}catch(e){message.textContent=e.message||String(e);add.disabled=false;}},'image/png');});actions.insertBefore(add,actions.lastChild);}
 const message=document.createElement('p');message.textContent=t('The original image is unchanged.');d.append(heading,canvas,message,actions);let outsidePress=false;const outside=e=>{const r=d.getBoundingClientRect();return e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom);};d.addEventListener('pointerdown',e=>{outsidePress=outside(e);});d.addEventListener('click',e=>{if(outsidePress&&outside(e)&&!d.querySelector('button:disabled'))d.close();outsidePress=false;});d.addEventListener('close',()=>d.remove(),{once:true});document.body.append(d);d.showModal();paint();
}

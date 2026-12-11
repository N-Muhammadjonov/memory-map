// Test-only stand-in for a browser canvas. No production methods are bypassed.
export function installGraphEnvironment(reducedMotion = false) {
  globalThis.window = {devicePixelRatio: 1, addEventListener() {}};
  globalThis.document = {documentElement: {dataset: {}}, addEventListener() {}};
  globalThis.matchMedia = () => ({matches: reducedMotion});
  globalThis.Path2D = class {moveTo() {} arc() {} rect() {}};
  globalThis.ResizeObserver = class { observe() {} };
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
}
export function graphCanvas(width = 0, height = 0) {
  const noop = () => {};
  const ctx = Object.fromEntries(['beginPath','fillRect','moveTo','lineTo','stroke','arc','fill','fillText','setTransform'].map(k=>[k,noop]));
  ctx.measureText = text=>({width:String(text).length*7});
  ctx.createLinearGradient = ctx.createRadialGradient = ()=>({addColorStop:noop});
  const canvas = {clientWidth:width,clientHeight:height,getContext:()=>ctx,addEventListener:noop,setPointerCapture:noop,
    getBoundingClientRect:()=>({left:0,top:0,width:width||1000,height:height||700}),classList:{toggle:noop,remove:noop,add:noop},
    ownerDocument:{addEventListener:noop,elementFromPoint:()=>canvas}};
  return canvas;
}

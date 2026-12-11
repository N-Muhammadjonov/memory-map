import assert from "node:assert/strict";
import {test} from "node:test";
import {NoteGraph} from "../web/graph.js";
import {imageLayout, imageLayoutSuffix} from "../web/note-image.js";
import {checkableSpellToken, acceptsEnglish} from "../web/spelling.js";
import {readStoredInlineStyle, storedSize, storedHighlight} from "../web/inline-format.js";

test("node picking follows paint order before considering padding", () => {
  const front = {id:"front",x:104,y:80,radius:16};
  const rear = {id:"rear",x:91,y:80,radius:11};
  const padding = {id:"padding",x:125,y:80,radius:3};
  const label = {id:"label"};
  const graph = {
    canvas:{getBoundingClientRect:()=>({left:10,top:20,width:200,height:200})},
    projected:[rear,front,padding],
    labelHits:[{left:128,right:143,top:73,bottom:88,point:{id:"earlier"}},{left:128,right:143,top:73,bottom:88,point:label}],
  };
  const pick = (x,y=80) => NoteGraph.prototype.hit.call(graph,{clientX:x+10,clientY:y+20})?.id;
  assert.equal(pick(92),"front");
  assert.equal(pick(83),"rear");
  assert.equal(pick(119),"front");
  assert.equal(pick(125),"padding");
  assert.equal(pick(132),"label");
  assert.equal(pick(1,1),undefined);
});

test("image layout metadata is bounded and backward compatible", () => {
  assert.deepEqual(imageLayout(undefined,undefined),{width:0,turns:0});
  assert.equal(imageLayoutSuffix(undefined,undefined),"");
  assert.equal(imageLayoutSuffix(321,3)," <!--mm-image:321:3-->");
  assert.deepEqual(imageLayout(9900,9),{width:4096,turns:0});
  assert.deepEqual(imageLayout("20px;","1x"),{width:0,turns:0});
});

test("fractional sizes, additional fonts and exact highlights round trip", () => {
  assert.equal(storedSize(13.25,"text"),'<span data-mm-size="13.25">text</span>');
  assert.equal(storedHighlight("#75e291","text"),'<mark data-mm-hl="#75e291">text</mark>');
  const font = readStoredInlineStyle('<span data-mm-font="Cambria"><mark data-mm-hl="#75e291">text</mark></span>');
  assert.equal(font.value,"Cambria");
  assert.equal(readStoredInlineStyle(font.inner).value,"#75e291");
  assert.equal(readStoredInlineStyle('<span data-mm-size="999">text</span>'),null);
});

test("English spelling ignores Uzbek, names and abbreviations", () => {
  for (const word of ["recieve","can't","dog's","learning","speling","similar"]) assert(checkableSpellToken(word),word);
  for (const word of ["o’quvchi","oʻquvchi","taʼlim","maktbda","bugun","yaxshi","Nurmuhammad","Shahzod","IELTS","word2","file/path"]) assert(!checkableSpellToken(word),word);
  assert(acceptsEnglish("spelingg","Please check the spelingg and qzxqzxqz."));
  assert(acceptsEnglish("recieve","recieve"));
  assert(!acceptsEnglish("nomaelum","Bugun nomaelum so'zlar bor"));
});

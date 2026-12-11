"""Candidate compatibility layer for Memory Map's V53 Notes ribbon format.

This is source-level code. It is not a replacement for the bundled exporter.
The caller must integrate it into the exact source checkout and run API/native QA.
"""
from __future__ import annotations
from dataclasses import dataclass
import json
import math
import re
from urllib.parse import unquote
from xml.etree import ElementTree as ET

FONT_NAMES = frozenset(('Arial', 'Calibri', 'Georgia', 'Times New Roman', 'Courier New', 'Verdana', 'Helvetica Neue', 'Avenir Next'))
SIZES = frozenset((8,9,10,11,12,14,16,18,20,22,24,26,28,32,36,48,72))
HIGHLIGHTS = frozenset(('yellow','green','blue','pink'))
NUMERIC = {'before':(0,144),'after':(0,144),'left':(0,144),'right':(0,144),'first':(-144,144),'line':(1,3)}
BOOLS = ('pageBreak','keepNext','keepLines','widowControl')
LAYOUT_RE = re.compile(r'^<!--mm-paragraph:([%a-zA-Z0-9_.!~*\'()-]+)-->$')
LIST_RE = re.compile(r'^(\s*)([-+*]|\d+[.)])\s+(.*)$')
STYLE_RE = re.compile(r'^<!--mm-(list|bullet):([1aAiI]|outline|disc|circle|square)-->\s*')
CODE_RE = re.compile(r'^ {0,3}(`{3,}|~{3,})(.*)$')
FRONTMATTER_RE = re.compile(r'^---\r?\n[\s\S]*?\r?\n---\r?\n*')
TAG_RE = re.compile(r'<(?:(span) data-mm-(size|color|font)="([^"<>]{1,40})"|(mark) data-mm-hl="([a-z]+)"|(u|sub|sup|strong|em|s)|/(span|mark|u|sub|sup|strong|em|s))>')
# Matches the existing inline constructs; extensions are limited to the editor's exact stored syntax.
MD_RE = re.compile(r'(?P<code>`[^`]+`)|(?P<bold>\*\*.+?\*\*)|(?P<italic>\*[^*]+?\*)|(?P<strike>~~.+?~~)|(?P<highlight>==.+?==)|(?P<wiki>\[\[[^\]]+\]\])|(?P<link>\[[^\]]+\]\([^)]*\))')


def decode_layout(encoded: str) -> dict:
    if len(encoded)>4096: return {}
    try: raw=json.loads(unquote(encoded, errors='strict'))
    except (ValueError, UnicodeError, RecursionError): return {}
    if not isinstance(raw,dict): return {}
    out={}
    if raw.get('align') in ('left','center','right','justify'): out['align']=raw['align']
    for key,(lo,hi) in NUMERIC.items():
        value=raw.get(key)
        if type(value) in (int,float) and lo<=value<=hi and math.isfinite(value): out[key]=value
    border=raw.get('border')
    if border in ('none','bottom','top','left','right','box'):
        sides=() if border=='none' else ('top','bottom','left','right') if border=='box' else (border,)
        out['borders']={side:{'width':.5,'style':'solid'} for side in sides}
    if 'shading' in raw and (raw['shading'] is None or isinstance(raw['shading'],str) and re.fullmatch(r'#[0-9a-fA-F]{6}',raw['shading'])):out['shading']=raw['shading']
    for key in BOOLS:
        if type(raw.get(key)) is bool:out[key]=raw[key]
    return out


def label_for(n:int,style:str,depth:int=0)->str:
    n=max(1,n)
    if style=='outline':style=('1','a','i')[min(depth,2)]
    if style in ('disc','circle','square'):return {'disc':'•','circle':'○','square':'▪'}[style]
    if style in ('a','A'):
        label=''
        while n:n,r=divmod(n-1,26);label=chr(97+r)+label
        return (label.upper() if style=='A' else label)+'.'
    if style in ('i','I') and n<=3999:
        chunks=[]
        for v,s in ((1000,'M'),(900,'CM'),(500,'D'),(400,'CD'),(100,'C'),(90,'XC'),(50,'L'),(40,'XL'),(10,'X'),(9,'IX'),(5,'V'),(4,'IV'),(1,'I')):
            q,n=divmod(n,v);chunks.append(s*q)
        label=''.join(chunks)
        return (label.lower() if style=='i' else label)+'.'
    return str(n)+'.'

@dataclass(frozen=True)
class ListSpec:
    style:str
    depth:int
    number:int
    frame:int

@dataclass(frozen=True)
class RibbonLine:
    text:str
    layout:dict
    marker:str|None=None
    original:str=''
    list_spec:ListSpec|None=None


def parse_lines(body:str)->list[RibbonLine]:
    """Interpret only validated Notes directives; preserve unrelated text and fenced literals.

    The returned line stream is suitable for a source-level integration in the
    existing note_export_blocks loop; existing table/attachment parsing stays in that loop.
    """
    result=[]; pending={}; frames=[]; fence=None; next_frame=0; fm=FRONTMATTER_RE.match(body)
    if fm:
        result.extend(RibbonLine(line,{},original=line) for line in fm.group().splitlines())
        body=body[fm.end():]
    for line in body.splitlines():
        fm=CODE_RE.match(line)
        if fence:
            result.append(RibbonLine(line,{},original=line))
            if fm and fm[1][0]==fence[0] and len(fm[1])>=len(fence) and not fm[2].strip():fence=None
            continue
        if fm:
            fence=fm[1];frames=[];pending={};result.append(RibbonLine(line,{},original=line));continue
        directive=LAYOUT_RE.fullmatch(line)
        if directive:
            pending=decode_layout(directive[1]);frames=[];continue
        if not line.strip():
            result.append(RibbonLine(line,{},original=line));frames=[];continue
        item=LIST_RE.match(line)
        # Task list syntax and non-list Markdown are intentionally left to the old parser.
        if not item or re.match(r'^\[[ xX]\]\s+',item[3]):
            frames=[];result.append(RibbonLine(line,pending,original=line));pending={};continue
        indent=len(item[1].expandtabs(4));ordered=item[2][0].isdigit();text=item[3]
        while frames and indent<frames[-1]['indent']:frames.pop()
        if frames and indent==frames[-1]['indent'] and ordered!=frames[-1]['ordered']:frames.pop()
        new_level=not frames or indent>frames[-1]['indent']
        style_match=STYLE_RE.match(text)
        valid=style_match and ((ordered and style_match[1]=='list' and style_match[2] in ('1','a','A','i','I','outline')) or (not ordered and style_match[1]=='bullet' and style_match[2] in ('disc','circle','square')))
        if new_level:
            style=style_match[2] if valid else ('1' if ordered else 'disc')
            next_frame+=1
            frames.append({'indent':indent,'ordered':ordered,'style':style,'layout':dict(pending),'id':next_frame})
        frame=frames[-1]
        if valid:
            frame['style']=style_match[2];text=text[style_match.end():]
        if pending:frame['layout']=dict(pending)
        layout=dict(frame['layout']);depth=len(frames)-1
        if depth:layout['left']=min(144,layout.get('left',0)+18*depth)
        n=int(item[2][:-1]) if ordered and len(item[2])<10 else 1
        marker=label_for(n,frame['style'],depth)
        result.append(RibbonLine(text,layout,marker,line,ListSpec(frame['style'],depth,max(1,n),frame['id'])));pending={}
    return result


def _opening(m):
    if m[1]:
        key,value=m[2],m[3]
        if key=='size' and value.isdigit() and int(value) in SIZES:return ('span',{'size':int(value)})
        if key=='font' and value in FONT_NAMES:return ('span',{'font':value})
        if key=='color' and re.fullmatch(r'#[0-9a-fA-F]{6}',value):return ('span',{'color':value.lower()})
    if m[4] and m[5] in HIGHLIGHTS:return ('mark',{'highlight':m[5]})
    if m[6]:
        tag=m[6]
        props={'u':{'underline':True},'sub':{'script':'subscript'},'sup':{'script':'superscript'},'strong':{'bold':True},'em':{'italic':True},'s':{'strike':True}}
        return tag,props[tag]
    return None


def _closing(text,first,tag):
    stack=[tag]
    for m in TAG_RE.finditer(text,first.end()):
        if m[7]:
            if stack[-1]!=m[7]:return None
            stack.pop()
            if not stack:return m
        else:
            opening=_opening(m)
            if not opening:return None
            stack.append(opening[0])
    return None


def inline_runs(text:str,style:dict|None=None,_depth:int=0)->list[dict]:
    """Parse the existing inline subset plus exact, balanced ribbon markup.

    Untrusted/unsupported HTML is returned as literal text, not executed.
    """
    style=dict(style or {});runs=[];offset=0
    if _depth>48:return [{'text':text,**style}] if text else []
    def emit(value,props=style):
        if not value:return
        if runs and {k:v for k,v in runs[-1].items() if k!='text'}==props:runs[-1]['text']+=value
        else:runs.append({'text':value,**props})
    def recurse(value,props):
        for run in inline_runs(value,props,_depth+1):emit(run['text'],{k:v for k,v in run.items() if k!='text'})
    while offset<len(text):
        a=TAG_RE.search(text,offset);b=MD_RE.search(text,offset)
        m=min((v for v in (a,b) if v),key=lambda v:v.start(),default=None)
        if not m:emit(text[offset:]);break
        emit(text[offset:m.start()]);offset=m.end()
        if m is a:
            opening=_opening(m)
            end=_closing(text,m,opening[0]) if opening else None
            if end:recurse(text[m.end():end.start()],{**style,**opening[1]});offset=end.end()
            else:emit(m[0])
        else:
            kind=m.lastgroup;raw=m[0]
            if kind=='code':emit(raw[1:-1],{**style,'font':'Courier New'})
            elif kind in ('bold','italic','strike','highlight'):
                width=1 if kind=='italic' else 2
                recurse(raw[width:-width],{**style,kind:'yellow' if kind=='highlight' else True})
            elif kind=='wiki':recurse(raw[2:-2].split('|')[-1],{**style,'color':'#215cab','underline':True})
            elif kind=='link':recurse(raw[1:raw.index('](')],{**style,'color':'#215cab','underline':True})
    return runs

W='http://schemas.openxmlformats.org/wordprocessingml/2006/main'

def _w(name):return '{'+W+'}'+name

def _put(parent,name,attrs):
    node=parent.find(_w(name))
    if node is None:node=ET.SubElement(parent,_w(name))
    for key,val in attrs.items():node.set(_w(key),str(val))
    return node

def apply_word_layout(paragraph:ET.Element,layout:dict)->None:
    """Apply the validated layout to an existing OOXML paragraph, preserving runs."""
    if not layout:return
    pp=paragraph.find(_w('pPr'))
    if pp is None:pp=ET.Element(_w('pPr'));paragraph.insert(0,pp)
    for key,tag in [('keepNext','keepNext'),('keepLines','keepLines'),('pageBreak','pageBreakBefore'),('widowControl','widowControl')]:
        if key in layout:_put(pp,tag,{'val':'1' if layout[key] else '0'})
    if 'borders' in layout:
        pb=_put(pp,'pBdr',{})
        for side in ('top','left','bottom','right'):
            data=layout['borders'].get(side)
            _put(pb,side,{'val':'single','sz':round(data['width']*8),'space':1,'color':'auto'} if data else {'val':'nil'})
    if 'shading' in layout:_put(pp,'shd',{'val':'clear','fill':layout['shading'][1:] if layout['shading'] else 'auto'})
    spacing={k:round(layout[k]*20) for k in ('before','after') if k in layout}
    if 'line' in layout:spacing.update(line=round(layout['line']*240),lineRule='auto')
    if spacing:_put(pp,'spacing',spacing)
    indent={k:round(layout[k]*20) for k in ('left','right') if k in layout}
    if 'first' in layout:indent['firstLine' if layout['first']>=0 else 'hanging']=round(abs(layout['first'])*20)
    if indent:_put(pp,'ind',indent)
    if 'align' in layout:_put(pp,'jc',{'val':'both' if layout['align']=='justify' else layout['align']})
    # CT_PPr property ordering matters in strict readers.
    order=['pStyle','keepNext','keepLines','pageBreakBefore','framePr','widowControl','numPr','suppressLineNumbers','pBdr','shd','tabs','suppressAutoHyphens','spacing','ind','contextualSpacing','mirrorIndents','jc','textDirection','textAlignment','rPr','sectPr','pPrChange']
    pp[:]=sorted(pp,key=lambda x:order.index(x.tag.rsplit('}',1)[-1]) if x.tag.rsplit('}',1)[-1] in order else len(order))

def apply_word_run_style(rpr:ET.Element,run:dict)->None:
    """Write properties absent from the existing V53 DOCX run renderer."""
    if run.get('font') in FONT_NAMES:_put(rpr,'rFonts',{'ascii':run['font'],'hAnsi':run['font']})
    if run.get('underline'):_put(rpr,'u',{'val':'single'})
    if run.get('script') in ('subscript','superscript'):_put(rpr,'vertAlign',{'val':run['script']})
    order='rStyle rFonts b bCs i iCs caps smallCaps strike dstrike outline shadow emboss imprint noProof snapToGrid vanish webHidden color spacing w kern position sz szCs highlight u effect bdr shd fitText vertAlign rtl cs em lang eastAsianLayout specVanish oMath rPrChange'.split()
    rpr[:]=sorted(rpr,key=lambda x:order.index(x.tag.rsplit('}',1)[-1]) if x.tag.rsplit('}',1)[-1] in order else len(order))

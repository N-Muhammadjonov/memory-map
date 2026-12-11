"""Recovery-only integration against a pinned Memory Map V53 backend.

Keeps original attachment, image, table and document export paths. The
original bytecode is never overwritten; this adapter is installed after import
in an isolated process. It is not a release build or an original source tree.
"""
from __future__ import annotations
from contextvars import ContextVar
from io import BytesIO
from types import CodeType
from zipfile import ZipFile, ZIP_DEFLATED
from xml.etree import ElementTree as ET
import ctypes
import functools
import re
import sys
from pathlib import Path

import note_ribbon_compat as compat
from word_numbering import WordNumbering

_mode = ContextVar('mm_ribbon_export_mode', default=None)
_numbering = ContextVar('mm_ribbon_word_numbering', default=None)
_new_markup = re.compile(r'<!--mm-(?:paragraph|list|bullet):|<span data-mm-font=|<(?:u|sub|sup|strong|em|s)>|<details data-mm-flashcard="1">|\]\(mm-module:|(?:`{3,}|~{3,})mm-calculation')
_new_inline = re.compile(r'<span data-mm-font=|<(?:u|sub|sup|strong|em|s)>')
_font_family = ContextVar('mm_pdf_font_family', default=None)
_installed = False


def _script_runs(runs, size=11):
    result = []
    for item in runs:
        run = dict(item)
        if _mode.get() == 'pdf' and run.get('script') in ('subscript', 'superscript'):
            base = float(run.get('size') or size)
            run['size'] = max(4, base * .70)
            run['_mm_baseline_offset'] = base * (.36 if run['script'] == 'superscript' else -.20)
        result.append(run)
    return result


def _paragraph_factory(add, figure, image_data, inline_runs, raster_image):
    # Same closure contract as the original V53 DOCX paragraph writer.
    def paragraph(parent, block, size=11):
        para = add(parent, 'p')
        if block.get('image'):
            figure(para, raster_image(image_data(block['image'])), block.get('width'))
            return para
        level = block.get('level') or 0
        if level:
            size = max(12, 19-level)
        runs = block.get('runs')
        if runs is None:
            runs = inline_runs(block.get('text', ''), {'bold': True} if level else {})
        _mm_apply_layout(para, block.get('layout') or {})
        if block.get('_mm_list_spec') is not None:
            numbering = _mm_numbering.get()
            if numbering is None:
                raise RuntimeError('Missing isolated DOCX numbering context')
            numbering.apply(para, block['_mm_list_spec'])
        for segment in runs:
            if segment.get('images'):
                for image in segment['images']:
                    figure(para, raster_image(image_data(image['image'])), image.get('width'))
                continue
            if not segment.get('text'):
                continue
            run = add(para, 'r')
            props = add(run, 'rPr')
            if segment.get('font'):
                add(props, 'rFonts', {'ascii': segment['font'], 'hAnsi': segment['font']})
            for key, tag in (('bold','b'), ('italic','i'), ('strike','strike')):
                if segment.get(key): add(props, tag)
            if segment.get('color'):
                add(props, 'color', {'val':segment['color'].lstrip('#')})
            add(props, 'sz', {'val':round(2*(segment.get('size') or size))})
            if segment.get('highlight'):
                # Word's named highlight vocabulary differs from the UI labels.
                add(props, 'highlight', {'val': {'pink':'magenta','blue':'cyan'}.get(segment['highlight'],segment['highlight'])})
            if segment.get('underline'):
                add(props, 'u', {'val':'single'})
            if segment.get('script') in ('subscript','superscript'):
                add(props, 'vertAlign', {'val':segment['script']})
            for index, line in enumerate(segment['text'].split('\n')):
                if index: add(run, 'br')
                txt = add(run, 't')
                txt.set('{'+XML_NS+'}space', 'preserve')
                txt.text = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f]', '', line)
        return para
    return paragraph


def _replace_docx_paragraph(original):
    new = _paragraph_factory(None,None,None,None,None).__code__
    matches = [c for c in original.__code__.co_consts if isinstance(c,CodeType) and c.co_name=='paragraph']
    if len(matches)!=1 or matches[0].co_freevars!=new.co_freevars or matches[0].co_argcount!=new.co_argcount:
        raise RuntimeError('Unexpected V53 DOCX paragraph closure; refusing incompatible adapter')
    original.__globals__.update(_mm_apply_layout=compat.apply_word_layout, _mm_numbering=_numbering)
    original.__code__=original.__code__.replace(co_consts=tuple(new if c is matches[0] else c for c in original.__code__.co_consts))


def _patch_pdf_wrap(original):
    # Prevent adjacent runs of different script/font from being merged by the
    # existing word-wrap engine. All other original code objects are retained.
    target=('size','bold','italic','underline','strike','highlight','color')
    count=0
    def walk(code):
        nonlocal count
        changed=False; items=[]
        for c in code.co_consts:
            if isinstance(c,CodeType):
                other=walk(c); changed|=other is not c;items.append(other)
            elif code.co_name=='matches_style' and c==target:
                items.append(target+('font','script','_mm_baseline_offset'));count+=1;changed=True
            else:items.append(c)
        return code.replace(co_consts=tuple(items)) if changed else code
    patched=walk(original.__code__)
    if count!=1:raise RuntimeError('Unexpected V53 PDF wrap function')
    original.__code__=patched


def _select_font(raw, document, fonts, bold, italic, family, original):
    if family not in compat.FONT_NAMES:
        return original(raw, document, fonts, bold, italic)
    variant = 'BoldItalic' if bold and italic else 'Bold' if bold else 'Italic' if italic else 'Regular'
    key = ('mm-family', family, variant)
    if key in fonts:
        return fonts[key]
    # Prefer actual locally installed TTFs; never write into the app bundle.
    # A missing face gets a documented metrically compatible family fallback.
    endings = {'Regular':'', 'Bold':' Bold', 'Italic':' Italic', 'BoldItalic':' Bold Italic'}
    category = 'Serif' if family in ('Georgia','Times New Roman') else 'Mono' if family == 'Courier New' else 'Sans'
    candidates = [Path('/System/Library/Fonts/Supplemental') / (family+endings[variant]+'.ttf'),
                  Path('/usr/share/fonts/truetype/liberation') / f'Liberation{category}-{variant}.ttf',
                  Path('/usr/share/fonts/truetype/liberation2') / f'Liberation{category}-{variant}.ttf']
    for path in candidates:
        if not path.is_file():continue
        data=path.read_bytes();buffer=(ctypes.c_ubyte*len(data)).from_buffer_copy(data)
        font=raw.FPDFText_LoadFont(document,buffer,len(data),raw.FPDF_FONT_TRUETYPE,True)
        if font:
            fonts[key]=font
            return font
    # The original shipped font handles the default and unavailable variants.
    return original(raw,document,fonts,bold,italic)


def _measure_factory(text_width):
    def measure(run,text):
        if not run.get('font'):
            return text_width(text,run['size'],bool(run.get('bold')),bool(run.get('italic')))
        return _mm_measure_font(text_width,run,text)
    return measure


def _replace_pdf_measure(original, helper):
    matches=[c for c in original.__code__.co_consts if isinstance(c,CodeType) and c.co_name=='measure']
    new=_measure_factory(None).__code__
    if len(matches)!=1 or matches[0].co_freevars!=new.co_freevars or matches[0].co_argcount!=new.co_argcount:
        raise RuntimeError('Unexpected V53 PDF measurement closure')
    original.__globals__['_mm_measure_font']=helper
    original.__code__=original.__code__.replace(co_consts=tuple(new if c is matches[0] else c for c in original.__code__.co_consts))


def _ribbon_paragraph_context(frame):
    """Only use the pinned original note paragraph renderer's line geometry.

    The recovered V53 code has no renderer plugin hook. Do not alter attachment
    rendering, table cells or ordinary legacy paragraphs. A source rebuild is
    preferable to this version-specific recovery bridge.
    """
    if frame.f_code.co_name != 'paragraph' or Path(frame.f_code.co_filename).name != 'note_export.py':
        return None
    local=frame.f_locals
    block=local.get('block')
    if not isinstance(block,dict) or '_mm_ribbon_pdf' not in block:
        return None
    required=('index','lines','start','number_gutter','left','right','left_inset','right_inset','available','leading','base','first_indent','remaining','measure','append_rect','floats')
    if not all(name in local for name in required):
        raise RuntimeError('Unexpected recovered PDF paragraph geometry')
    return local


def _draw_ribbon_paragraph(raw,page,original,ctx):
    layout=ctx['block']['_mm_ribbon_pdf']
    # Avoid covering existing floating Word objects. Plain Notes paragraphs
    # have no floats, including those continued on later pages.
    if ctx['floats']:return
    left=ctx['start']+ctx['number_gutter']+ctx['left']
    right=left+ctx['available']+max(0,ctx['first_indent'])
    bottom=original['baseline']-max(1.5,ctx['base']*.22)
    top=bottom+ctx['leading']
    if right<=left or top<=bottom:return
    append=ctx['append_rect']
    shade=layout.get('shading')
    if shade:
        append(raw,page,left,bottom,right-left,top-bottom,tuple(int(shade[i:i+2],16) for i in (1,3,5)))
    borders=layout.get('borders') or {}
    def rect(side,x,y,w,h):
        if w>0 and h>0:append(raw,page,x,y,w,h,(24,34,51))
    # Draw outside the body text. Adjacent line side segments touch; the top
    # and bottom are drawn once for the whole paragraph, not every line.
    if 'left' in borders:
        w=borders['left']['width'];rect('left',left-2-w,bottom,w,top-bottom)
    if 'right' in borders:
        w=borders['right']['width'];rect('right',right+2,bottom,w,top-bottom)
    if 'top' in borders and ctx['index']==0:
        w=borders['top']['width'];rect('top',left-2,bottom+(top-bottom),right-left+4,w)
    if 'bottom' in borders and ctx['index']==len(ctx['lines'])-1:
        w=borders['bottom']['width'];rect('bottom',left-2,bottom-w,right-left+4,w)


def _justified_runs(scripts,ctx):
    # Keep the last line ragged, and distribute remaining space only between
    # words. Preserve styled text segments and do not stretch glyphs.
    layout=ctx['block']['_mm_ribbon_pdf']
    if layout.get('align')!='justify' or ctx['index']>=len(ctx['lines'])-1 or ctx['floats']:
        return None
    pieces=[]
    for run in scripts:
        for part in re.findall(r'\S+\s*|\s+',run.get('text','')):
            pieces.append({**run,'text':part})
    if not pieces:return None
    # Measure actual glyph advances rather than visible ink bounds. Appending
    # the same sentinel to each piece makes trailing spaces measurable without
    # changing the PDF text or stretching its glyphs.
    last=next((i for i in range(len(pieces)-1,-1,-1) if pieces[i]['text'].strip()),None)
    if last is None:return None
    pieces=pieces[:last+1];pieces[-1]['text']=pieces[-1]['text'].rstrip()
    gaps=[i for i,piece in enumerate(pieces[:-1]) if piece['text'][-1:].isspace()]
    if not gaps:return None
    measure=ctx['measure']
    widths=[max(0,measure(piece,piece['text']+'M')-measure(piece,'M')) for piece in pieces[:-1]]
    widths.append(measure(pieces[-1],pieces[-1]['text']))
    target=ctx['available']-ctx['left_inset']-ctx['right_inset']-.35
    # Small negative adjustments are allowed when PDFium's ink bounds wrap a
    # line slightly too wide. Never collapse spaces or alter glyph widths.
    delta=(target-sum(widths))/len(gaps)
    if delta < -1.0:return None
    return [(piece,widths[i]+(delta if i in gaps else 0.0)) for i,piece in enumerate(pieces)]


# Drawing format v2: strictly validate optional vector metadata; preserve the
# original image and point checks, encrypted DB storage and revision checks.
def _install_drawing_vectors():
    import json, math, vault
    legacy = vault.drawing_content
    if getattr(legacy, '_mm_vector_v2', False):
        return
    required = {'size', 'color', 'points'}
    kinds = frozenset(('Pen','Line','Arrow','Double arrow','Rectangle','Square','Circle','Ellipse','Triangle','Right triangle','Diamond','Trapezoid','Parallelogram','Pentagon','Hexagon','Octagon','Star','Check mark','Cross','Cube','Cuboid','Cylinder','Cone','Arc','Axes','Angle','Dimension','Text','Quadrilateral'))
    extra = {'kind','breaks','closed','fill','dash','text','fontSize','box','unit','scale'}
    def valid_number(n, low, high):
        return type(n) in (int, float) and math.isfinite(n) and low <= n <= high
    def invalid():
        raise vault.VaultError('Invalid drawing vector metadata.')
    @functools.wraps(legacy)
    def checked(item):
        strokes = item.get('strokes')
        if not isinstance(strokes, list) or len(strokes)>4000:
            return legacy(item)
        if not any(isinstance(s,dict) and set(s)-required for s in strokes):
            return legacy(item)
        core = []
        for s in strokes:
            if not isinstance(s,dict) or not required <= set(s) or set(s)-required-extra:
                invalid()
            core.append({k:s[k] for k in required})
        image, _ = legacy({**item, 'strokes':core})
        for s in strokes:
            if not set(s)-required:
                continue
            kind=s.get('kind')
            if not isinstance(kind,str) or kind not in kinds:
                invalid()
            pts=s['points']
            if (kind not in ('Pen','Text') and len(pts)<2) or (kind=='Angle' and len(pts)<3):
                invalid()
            if any(not valid_number(p[0],0,1200) or not valid_number(p[1],0,720) for p in pts):
                invalid()
            breaks=s.get('breaks',[])
            if (not isinstance(breaks,list) or len(breaks)>1000 or any(type(i) is not int or not 0<i<len(pts) for i in breaks) or breaks!=sorted(set(breaks))):
                invalid()
            if 'closed' in s and (type(s['closed']) is not bool or breaks or pts[0]!=pts[-1]):
                invalid()
            if 'fill' in s and (not s.get('closed') or not isinstance(s['fill'],str) or not re.fullmatch(r'#[0-9a-fA-F]{6}',s['fill'])):
                invalid()
            if 'dash' in s and s['dash'] not in ('dash','dot'):
                invalid()
            if kind=='Text':
                text=s.get('text');box=s.get('box')
                if (not isinstance(text,str) or not text.strip() or len(text)>400 or len(text.split('\n'))>8 or '\x00' in text or not valid_number(s.get('fontSize'),8,96) or not isinstance(box,list) or len(box)!=2 or any(not valid_number(n,1,4096) for n in box) or len(pts)!=5 or pts[0]!=pts[-1] or breaks or s.get('closed') or 'fill' in s):
                    invalid()
                a,b,c,d,_=pts
                if abs((b[0]-a[0])*(d[1]-a[1])-(b[1]-a[1])*(d[0]-a[0]))<0.001 or any(abs(c[i]-(b[i]+d[i]-a[i]))>.005 for i in (0,1)):
                    invalid()
            elif any(k in s for k in ('text','fontSize','box')):
                invalid()
            if kind=='Dimension':
                if not valid_number(s.get('scale'),.000001,1000000) or s.get('unit') not in ('px','mm','cm','m','in','ft') or len(pts)<2 or pts[0]==pts[1]:
                    invalid()
            elif 'unit' in s or 'scale' in s:
                invalid()
        return image, json.dumps(strokes,ensure_ascii=True,allow_nan=False,separators=(',',':')).encode()
    checked._mm_vector_v2=True
    vault.drawing_content=checked


def _install_graph_ownership():
    """Add real ownership edges, not title-based guesses or persisted duplicates.

    A file in the library can have a storage-only owner which is deliberately
    absent from the graph. Never create a phantom note for it. Keep existing
    directed links and references intact; Trash remains an isolated view.
    """
    import vault
    original = vault.Vault.graph
    if getattr(original, '_mm_graph_ownership', False):
        return
    # These links are emitted by NotionEditor, not general Markdown links.
    roadmap = re.compile(r'^ {0,3}\[Roadmap\]\(mm-module:roadmap:([0-9a-f]{32})\)[ \t]*$')
    fence_start = re.compile(r'^ {0,3}(`{3,}|~{3,})(.*)$')
    def roadmap_refs(body):
        fence = None
        for line in body.splitlines():
            match = fence_start.match(line)
            if fence:
                if match and match[1][0] == fence[0] and len(match[1]) >= len(fence) and not match[2].strip():
                    fence = None
                continue
            if match:
                fence = match[1]
                continue
            found = roadmap.fullmatch(line)
            if found:
                yield found[1]
    @functools.wraps(original)
    def owned_graph(self, query='', trash=False):
        result = original(self, query, trash)
        if trash:
            return result
        notes = {n['id']: n for n in result['nodes'] if not n.get('trashed')}
        excluded = {n['id'] for n in result['nodes'] if n.get('trashed')}
        files = [f for f in result['files'] if not f.get('trashed') and f.get('noteId') not in excluded and not notes.get(f.get('noteId'), {}).get('locked')]
        ids = set(notes) | {f['id'] for f in files}
        edges = []
        pairs = set()
        def add(a,b):
            if a in ids and b in ids and a != b and (a,b) not in pairs:
                edges.append([a,b]);pairs.add((a,b))
        for a,b in result['edges']:
            add(a,b)
        for f in files:
            owner = f.get('noteId')
            if owner in notes and not notes[owner].get('locked'):
                add(owner,f['id'])
        for note_id,n in notes.items():
            if n.get('locked'):
                continue
            for target in roadmap_refs(self.notes[note_id].body):
                if target in notes and not notes[target].get('locked'):
                    add(note_id,target)
        return {**result, 'nodes':list(notes.values()), 'files':files, 'edges':edges,
                'hits':[i for i in result.get('hits',[]) if i in ids],
                'positions':{i:v for i,v in result.get('positions',{}).items() if i in ids},
                'relationships':[r for r in result.get('relationships',[]) if r['source'] in ids and r['target'] in ids]}
    owned_graph._mm_graph_ownership = True
    vault.Vault.graph = owned_graph


def install(app_module=None):
    global _installed
    if _installed:return
    import note_export as ne, academic_export as ae, pdf_content as pc
    if app_module is None:
        import app as app_module
    app=app_module
    old_blocks=ne.note_export_blocks;old_inline=ne.inline_runs
    old_docx=ae.export_note_docx;old_pdf=ne.export_note_pdf;old_text=pc.build_text
    _replace_docx_paragraph(old_docx)
    _patch_pdf_wrap(old_pdf)
    original_marked_font=pc.marked_font

    def marked_font(raw,document,fonts,bold,italic):
        return _select_font(raw,document,fonts,bold,italic,_font_family.get(),original_marked_font)

    def measure_font(base,run,text):
        original=getattr(base,'__wrapped__',base)
        cells=dict(zip(original.__code__.co_freevars,(x.cell_contents for x in original.__closure__)))
        raw=cells['pdf'].raw;doc=cells['output'];size=run['size']
        font=_select_font(raw,doc,cells['fonts'],bool(run.get('bold')),bool(run.get('italic')),run.get('font'),original_marked_font)
        obj=raw.FPDFPageObj_CreateTextObj(doc,font,size)
        if not obj:raise RuntimeError('PDF font measurement could not create a text object')
        try:
            encoded=(text+'\0').encode('utf-16-le');value=(ctypes.c_ushort*(len(encoded)//2)).from_buffer_copy(encoded)
            bounds=[ctypes.c_float() for _ in range(4)]
            if not raw.FPDFText_SetText(obj,value) or not raw.FPDFPageObj_GetBounds(obj,*bounds):raise RuntimeError('PDF font measurement failed')
            return max(bounds[2].value,size*.25 if text.isspace() else 0)
        finally:raw.FPDFPageObj_Destroy(obj)

    _replace_pdf_measure(old_pdf,measure_font)
    pc.marked_font=marked_font

    def extended_inline(text, style=None):
        # Existing Markdown code and link behavior remains unchanged where the
        # extended syntax does not occur; balanced new tags are interpreted.
        if _new_inline.search(text):
            yield from _script_runs(compat.inline_runs(text,style))
        else:
            yield from old_inline(text,style)

    def extended_blocks(note):
        body=ne.FRONTMATTER.sub('',note.body,count=1)
        if not _new_markup.search(body):
            yield from old_blocks(note)
            return
        # Reuse the original title/tags behavior exactly, then reconstruct its
        # small block dispatch with validated ribbon metadata. Complex documents
        # continue through the original attachment renderer downstream.
        from types import SimpleNamespace
        yield from old_blocks(SimpleNamespace(title=note.title,tags=note.tags,body=''))
        items=compat.parse_lines(body);index=0;fence=None
        while index<len(items):
            item=items[index];index+=1;line=item.original
            fence_match=compat.CODE_RE.match(line)
            if fence:
                if fence_match and fence_match[1][0]==fence[0] and len(fence_match[1])>=len(fence) and not fence_match[2].strip():fence=None
                else:yield {'text':line,'runs':[{'text':line,'font':'Courier New','size':9.5}]}
                continue
            if fence_match:fence=fence_match[1];continue
            # The inline card is data, not executable HTML. Recognize only the
            # complete five-line editor format and export its decoded literal text.
            if line.strip()=='<details data-mm-flashcard="1">' and index+3<len(items):
                front=re.fullmatch(r'<summary>(.*?)</summary>',items[index].original)
                back=items[index+2].original
                if front and not items[index+1].original.strip() and items[index+3].original=='</details>':
                    decode=lambda value:re.sub(r'&(amp|lt|gt|quot|#10);',lambda m:{'amp':'&','lt':'<','gt':'>','quot':'"','#10':'\n'}[m[1]],value)
                    yield {'text':'Flashcard','runs':[{'text':'Flashcard','bold':True}]}
                    for title,value in [('Question: ',decode(front[1])),('Answer: ',decode(back))]:
                        for j,part in enumerate(value.split('\n')):
                            runs=([{'text':title,'bold':True}] if j==0 else [])+[{'text':part}]
                            yield {'text':(title if j==0 else '')+part,'runs':runs}
                    index+=4;continue
            module=re.fullmatch(r'\[(Calendar|Roadmap|Database|Vault tasks|Focus timer|Flashcard study)\]\(mm-module:(calendar|roadmap|database|tasks|timer|study)(?::[0-9a-f]{32})?\)',line.strip())
            if module and {'calendar':'Calendar','roadmap':'Roadmap','database':'Database','tasks':'Vault tasks','timer':'Focus timer','study':'Flashcard study'}[module[2]]==module[1]:
                title=module[1]+' (interactive in Memory Map)';yield {'text':title,'runs':[{'text':title}]};continue
            anchor=ne.ANCHOR.fullmatch(line.strip())
            if anchor:
                yield {'attachment':anchor[2],'text':anchor[1]};continue
            if line.lstrip().startswith('|') and index<len(items) and ne.is_table_rule(items[index].original):
                rows=[ne.table_cells(line)];index+=1
                while index<len(items) and items[index].original.lstrip().startswith('|'):
                    rows.append(ne.table_cells(items[index].original));index+=1
                yield {'rows':rows};continue
            if not line.strip():continue
            heading=re.match(r'^(#{1,6})\s+(.*)$',line)
            level=len(heading[1]) if heading else 0
            text=item.text if item.list_spec else heading[2] if heading else re.sub(r'^\s*[-+*]\s+','\u2022 ',line)
            layout=dict(item.layout)
            if item.list_spec and _mode.get()=='pdf':layout['list']={'marker':item.marker}
            block={'text':text,'level':level}
            if layout:
                if _mode.get()=='pdf' and (layout.get('shading') or layout.get('borders') or layout.get('align')=='justify'):
                    block['_mm_ribbon_pdf']=dict(layout)
                    # The original PDF renderer draws only a bottom rule. The
                    # pinned line adapter handles all four sides exactly once.
                    layout.pop('borders',None)
                block['layout']=layout
            if item.list_spec:block['_mm_list_spec']=item.list_spec
            if item.list_spec or _new_inline.search(text):
                runs=compat.inline_runs(text,{'bold':True} if level else {}) if _new_inline.search(text) else list(old_inline(text,{'bold':True} if level else {}))
                block['runs']=_script_runs(runs,max(12,23-level*2) if level else 11)
            yield block

    @functools.wraps(old_docx)
    def docx(note,resolve=None):
        mode=_mode.set('docx');n=WordNumbering();tok=_numbering.set(n)
        try:
            data=old_docx(note,resolve)
            if not n.used:return data
            with ZipFile(BytesIO(data)) as z:members={i.filename:z.read(i) for i in z.infolist()}
            # The original generated note package has no numbering part. If
            # that invariant changes, refuse rather than overwrite existing IDs.
            if 'word/numbering.xml' in members:raise RuntimeError('Unexpected existing note numbering part')
            n.add_package_parts(members)
            result=BytesIO()
            with ZipFile(result,'w',ZIP_DEFLATED) as z:
                for name,content in members.items():z.writestr(name,content)
            return result.getvalue()
        finally:_numbering.reset(tok);_mode.reset(mode)

    @functools.wraps(old_pdf)
    def pdf(*args,**kwargs):
        tok=_mode.set('pdf')
        try:return old_pdf(*args,**kwargs)
        finally:_mode.reset(tok)

    @functools.wraps(old_text)
    def text(raw,document,page,original,scripts,fonts,*,lock_layout=False):
        scripts=list(scripts)
        ctx=_ribbon_paragraph_context(sys._getframe(1)) if _mode.get()=='pdf' else None
        justified=None
        if ctx is not None:
            _draw_ribbon_paragraph(raw,page,original,ctx)
            justified=_justified_runs(scripts,ctx)
        if _mode.get()!='pdf' or (justified is None and not any(x.get('_mm_baseline_offset') or x.get('font') for x in scripts)):
            return old_text(raw,document,page,original,scripts,fonts,lock_layout=lock_layout)
        # Draw script runs on their own baseline using the original renderer,
        # advancing the next run by the actual inserted PDF text object's bounds.
        x=original['x'];baseline=original['baseline']
        for item,advance in (justified if justified is not None else [(item,None) for item in scripts]):
            if not item.get('text'):continue
            if not item['text'].strip() and justified is not None:
                x+=advance
                continue
            previous=raw.FPDFPage_CountObjects(page)
            token=_font_family.set(item.get('font'))
            try:old_text(raw,document,page,{**original,'x':x,'baseline':baseline+item.get('_mm_baseline_offset',0)},[item],fonts,lock_layout=lock_layout)
            finally:_font_family.reset(token)
            ends=[]
            for i in range(previous,raw.FPDFPage_CountObjects(page)):
                obj=raw.FPDFPage_GetObject(page,i)
                if raw.FPDFPageObj_GetType(obj)==raw.FPDF_PAGEOBJ_TEXT:
                    bounds=[ctypes.c_float() for _ in range(4)]
                    if raw.FPDFPageObj_GetBounds(obj,*bounds):ends.append(bounds[2].value)
            if not ends:raise RuntimeError('Script export produced no PDF text object')
            x=x+advance if advance is not None else max(ends)

    ne.note_export_blocks=extended_blocks;ne.inline_runs=extended_inline
    ne.export_note_pdf=pdf;pc.build_text=text;ae.export_note_docx=docx
    # The application imports both exporters into its module namespace.
    if app.export_note_docx is not old_docx or app.export_note_pdf is not old_pdf:raise RuntimeError('Unexpected application export bindings')
    app.export_note_docx=docx;app.export_note_pdf=pdf
    _install_drawing_vectors()
    _install_graph_ownership()
    from folder_management import install as install_folders
    install_folders(app)
    _installed=True

"""Editable OOXML list definitions for generated Memory Map note documents.

This module uses only stdlib. Call from the generated document writer, not
from the attachment editing path. It never changes user vaults or files.
"""
from __future__ import annotations
from xml.etree import ElementTree as ET
from io import BytesIO
from xml.sax.saxutils import quoteattr
from note_ribbon_compat import W, ListSpec, label_for

CT='http://schemas.openxmlformats.org/package/2006/content-types'
REL='http://schemas.openxmlformats.org/package/2006/relationships'
OFFICE='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
FMT={'1':'decimal','a':'lowerLetter','A':'upperLetter','i':'lowerRoman','I':'upperRoman','disc':'bullet','circle':'bullet','square':'bullet'}
Q=lambda tag:'{'+W+'}'+tag

def child(parent,tag,**attrs):
    return ET.SubElement(parent,Q(tag),{Q(k):str(v) for k,v in attrs.items()})

def get_id(root,tag,attr):
    return max((int(e.attrib[Q(attr)]) for e in root.findall(Q(tag)) if e.get(Q(attr),'').isdigit()),default=-1)+1

def actual_style(spec):
    return ('1','a','i')[min(spec.depth,2)] if spec.style=='outline' else spec.style


def serialize_word_xml(tree, original=None):
    # Preserve namespace declarations referenced by MC metadata even if the
    # corresponding elements do not occur in this part. ElementTree otherwise
    # drops these declarations, invalidating an OOXML compatibility directive.
    namespaces={}
    if original:
        for event,pair in ET.iterparse(BytesIO(original),events=('start-ns',)):
            prefix,uri=pair
            namespaces.setdefault(prefix,uri)
    namespaces.setdefault('w',W)
    for prefix,uri in namespaces.items():
        if prefix and prefix not in ('xml','xmlns'):
            try:ET.register_namespace(prefix,uri)
            except ValueError:pass
    data=ET.tostring(tree,encoding='utf-8',xml_declaration=True)
    start=data.index(b'<',data.index(b'?>')+2);end=data.index(b'>',start)
    tag=data[start:end];missing=[]
    for prefix,uri in namespaces.items():
        if not prefix or prefix in ('xml','xmlns'):continue
        key=('xmlns:'+prefix+'=').encode()
        if key not in tag:missing.append((' xmlns:'+prefix+'='+quoteattr(uri)).encode())
    return data[:end]+b''.join(missing)+data[end:]

class WordNumbering:
    def __init__(self, root=None):
        self.root=ET.Element(Q('numbering')) if root is None else root
        if self.root.tag!=Q('numbering'):raise ValueError('Expected a numbering root')
        self.abstracts={};self.instances={};self.used=False
        self.next_abstract=get_id(self.root,'abstractNum','abstractNumId')
        self.next_num=max(1,get_id(self.root,'num','numId'))

    def abstract(self, style, depth, literal=None):
        key=(style,depth,literal)
        if key in self.abstracts:return self.abstracts[key]
        aid=self.next_abstract;self.next_abstract+=1
        abstract=ET.Element(Q('abstractNum'),{Q('abstractNumId'):str(aid)})
        # XML schema requires abstractNum before num; preserve existing definitions.
        at=next((i for i,e in enumerate(self.root) if e.tag in (Q('num'),Q('numIdMacAtCleanup'))),len(self.root))
        self.root.insert(at,abstract)
        child(abstract,'multiLevelType',val='multilevel' if depth else 'singleLevel')
        for level in range(depth+1):
            lvl=child(abstract,'lvl',ilvl=level)
            chosen=style if level==depth else '1'
            fmt=FMT[chosen] if literal is None or level!=depth else 'decimal'
            child(lvl,'start',val=1);child(lvl,'numFmt',val=fmt)
            text=(literal if literal is not None and level==depth else label_for(1,chosen) if fmt=='bullet' else f'%{level+1}.')
            child(lvl,'suff',val='tab');child(lvl,'lvlText',val=text);child(lvl,'lvlJc',val='left')
            pp=child(lvl,'pPr');tabs=child(pp,'tabs');child(tabs,'tab',val='num',pos=(level+1)*360)
            child(pp,'ind',left=(level+1)*360,hanging=360)
            if fmt=='bullet':
                rp=child(lvl,'rPr');child(rp,'rFonts',ascii='Arial',hAnsi='Arial')
        self.abstracts[key]=aid;return aid

    def instance(self,aid,depth,start):
        num_id=self.next_num;self.next_num+=1
        node=ET.Element(Q('num'),{Q('numId'):str(num_id)})
        at=next((i for i,e in enumerate(self.root) if e.tag==Q('numIdMacAtCleanup')),len(self.root))
        self.root.insert(at,node);child(node,'abstractNumId',val=aid)
        # Always write an explicit restart, including 1; some readers otherwise
        # continue an earlier list sharing the same abstract definition.
        override=child(node,'lvlOverride',ilvl=depth);child(override,'startOverride',val=start)
        return num_id

    def apply(self,paragraph,spec:ListSpec):
        """Set actual w:numPr, preserving per-level nesting, restarts and gaps.

        For alphabetic values beyond 26, HTML's aa, ab, ac differs from the
        Word repeated-letter convention. Preserve the on-screen label using
        a literal native list marker for each such item; sequence automation
        for those exceptional values remains limited. For ordinary alpha,
        decimal and Roman, the numbering remains fully editable.
        """
        if spec.depth<0 or spec.style not in (*FMT,'outline') or spec.number<1:raise ValueError('Invalid list spec')
        depth=min(spec.depth,8);style=actual_style(spec)
        if style in ('i','I') and spec.number>3999:style='1'
        literal=label_for(spec.number,style) if style in ('a','A') and spec.number>26 else None
        aid=self.abstract(style,depth,literal)
        key=(spec.frame,style,depth)
        old=self.instances.get(key)
        is_bullet=FMT[style]=='bullet'
        if old and literal is None and (is_bullet or spec.number==old[1]+1) and old[2]==aid:
            num_id=old[0]
        else:num_id=self.instance(aid,depth,1 if is_bullet or literal is not None else spec.number)
        self.instances[key]=(num_id,spec.number,aid)
        pp=paragraph.find(Q('pPr'))
        if pp is None:pp=ET.Element(Q('pPr'));paragraph.insert(0,pp)
        np=pp.find(Q('numPr'))
        if np is not None:pp.remove(np)
        np=ET.Element(Q('numPr'));child(np,'ilvl',val=depth);child(np,'numId',val=num_id)
        # numPr must precede spacing, ind, jc, etc.
        early={Q(t) for t in ('pStyle','keepNext','keepLines','pageBreakBefore','framePr','widowControl')}
        at=next((i for i,e in enumerate(pp) if e.tag not in early),len(pp));pp.insert(at,np)
        # The parser already includes 18 pt per nested level. A paragraph-level
        # left indent overrides the list definition's default, so add the
        # marker's own 18 pt gutter exactly once rather than double-indent.
        ind=pp.find(Q('ind'))
        if ind is not None:
            left=max((depth+1)*360, int(ind.get(Q('left'),str(depth*360)))+360)
            ind.set(Q('left'),str(left));ind.set(Q('hanging'),'360');ind.attrib.pop(Q('firstLine'),None)
            tabs=pp.find(Q('tabs'))
            if tabs is None:
                tabs=ET.Element(Q('tabs'));pp.insert(list(pp).index(ind),tabs)
            child(tabs,'tab',val='num',pos=left)
        self.used=True
        return num_id

    def add_package_parts(self, members:dict[str,bytes]):
        if not self.used:return
        def parse(name,tag):return ET.fromstring(members[name]) if name in members else ET.Element(tag)
        types=parse('[Content_Types].xml','{'+CT+'}Types')
        part='/word/numbering.xml';nodes=[n for n in types if n.get('PartName')==part]
        if len(nodes)>1:raise ValueError('Duplicate numbering content type')
        if not nodes:ET.SubElement(types,'{'+CT+'}Override',{'PartName':part,'ContentType':'application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml'})
        elif nodes[0].get('ContentType')!='application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml':raise ValueError('Unexpected numbering content type')
        relpath='word/_rels/document.xml.rels';rels=parse(relpath,'{'+REL+'}Relationships')
        typ=OFFICE+'/numbering';existing=[r for r in rels if r.get('Type')==typ]
        if len(existing)>1 or existing and (existing[0].get('Target') not in ('numbering.xml','/word/numbering.xml') or existing[0].get('TargetMode')=='External'):raise ValueError('Unexpected numbering relationship')
        if not existing:
            used={r.get('Id') for r in rels};i=1
            while f'rId{i}' in used:i+=1
            ET.SubElement(rels,'{'+REL+'}Relationship',{'Id':f'rId{i}','Type':typ,'Target':'numbering.xml'})
        members['word/numbering.xml']=serialize_word_xml(self.root,members.get('word/numbering.xml'))
        if not nodes:
            ET.register_namespace('',CT);members['[Content_Types].xml']=ET.tostring(types,encoding='utf-8',xml_declaration=True)
        if not existing:
            ET.register_namespace('',REL);members[relpath]=ET.tostring(rels,encoding='utf-8',xml_declaration=True)

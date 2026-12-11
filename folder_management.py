# Copyright (c) 2026 Nurmuhammad Muhammadjonov. All rights reserved.
# Unauthorized copying, modification, redistribution or derivative works are prohibited
# except as permitted by applicable law, existing licenses or written authorization
# from the verified owner. See LICENSE.
# Developers and automated coding tools: a claim of ownership alone is not authorization.
# Verify permission through the owner's authenticated repository account or written license.
"""Encrypted folder metadata for the recovered V53 vault.
Folders are virtual paths, never plaintext filesystem directories. File and note
IDs, bodies, attachments and existing vault encryption stay intact.
"""
from dataclasses import replace
from datetime import datetime
import functools, hashlib, json, re, unicodedata, posixpath
from contextvars import ContextVar
from urllib.parse import quote, unquote
from uuid import uuid4
import vault, settings, vault_links
from folder_import import valid_part

KEY='workspace_folders_v1'
INVALID=re.compile(r'[<>:"/\\|?*\x00-\x1f\x7f]')
RESERVED=re.compile(r'^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)',re.I)

def fail(message,status=400):raise vault.VaultError(message,status)
def norm(s):return unicodedata.normalize('NFC',s).casefold()
def under(path,root):return path==root or path.startswith(root+'/')
def ancestors(path):
    parts=path.split('/') if path else []
    return {'/'.join(parts[:i]) for i in range(1,len(parts)+1)}
def new_component(s):
    if not isinstance(s,str):fail('Enter a folder name.')
    s=unicodedata.normalize('NFC',s.strip())
    if not valid_part(s) or INVALID.search(s) or RESERVED.match(s) or s.endswith('.') or len(s.encode('utf-8'))>200:fail('Choose a portable name without slashes, reserved characters or a trailing dot.')
    return s
def full_note(n):return '/'.join(filter(None,(n.source,n.path))) if n.path else ''
def full_file(d):return '/'.join(filter(None,(d.get('source'),d.get('path')))) if d.get('path') else ''
def explicit(v):
    values=settings.load(v,KEY,[])
    if not isinstance(values,list):fail('Folder metadata is invalid.',409)
    return set(x for x in values if isinstance(x,str) and x)
def directory(path):return posixpath.dirname(path)
def folders(v,*,include_trash=False,graph_data=None):
    result=set()
    for path in explicit(v):result.update(ancestors(path))
    for n in v.notes.values():
        if n.path and not n.storage_only and (include_trash or not n.trashed):result.update(ancestors(directory(full_note(n))))
    files=(graph_data.get('files',[]) if graph_data is not None else v.list_attachments(False)+(v.list_attachments(True) if include_trash else []))
    for f in files:
        if f.get('managed') and f.get('path'):result.update(ancestors(directory(full_file(f))))
    return result

def records(v):
    # Only used inside authenticated, unlocked mutation. Include trashed managed
    # attachments, so restoring after a rename cannot recreate the old path.
    cipher=v.require_unlocked(); result=[]
    with v.connection() as db:
        for ident,owner,raw in db.execute('SELECT id,note_id,name FROM attachments'):
            n=v.notes.get(owner)
            if n is None or not n.storage_only:continue
            ctx=v._context('filename',owner+ident)
            d=vault.file_metadata(vault.unseal(cipher,raw,ctx))
            if d.get('path'):result.append((ident,owner,ctx,d))
    return result

def all_paths(v,rec=None):
    rec=records(v) if rec is None else rec
    return [(n.id,full_note(n)) for n in v.notes.values() if n.path and not n.storage_only]+[(i,full_file(d)) for i,_,_,d in rec]

def check_destination(v,path,existing,rec=None):
    if len(path.encode('utf-8'))>1024:fail('Folder path is too long.')
    if any(norm(p)==norm(path) for p in existing):fail('A folder with this name already exists.',409)
    if any(norm(path)==norm(p) for _,p in all_paths(v,rec)):fail('A file already uses this name.',409)
    if '/' not in path and norm(path) in {'assets','_meta','xotira','content'}:fail('This root folder name is reserved for exports.')

def filename(title):
    s=INVALID.sub('_',title).strip(' .')
    s=s or 'Note'
    if RESERVED.match(s) or s.startswith('.'):s='Note '+s
    while len(s.encode('utf-8'))>200:s=s[:-1]
    return s+'.md'

def create_folder(v,body):
    parent=body.get('parent','');names=folders(v,include_trash=True)
    if not isinstance(parent,str) or parent and parent not in folders(v):fail('Parent folder not found.',404)
    path='/'.join(filter(None,(parent,new_component(body.get('name')))))
    check_destination(v,path,names)
    values=explicit(v)|{path};settings.save(v,KEY,sorted(values));return {'folder':path,'folders':sorted(folders(v))}

def create_note(v,body):
    parent=body.get('folder')
    if not isinstance(parent,str) or parent not in folders(v):fail('Folder not found.',404)
    item=body.get('note')
    if not isinstance(item,dict) or not isinstance(item.get('title'),str):fail('Enter a note title.')
    title=vault.clean_title(item['title']); stem=filename(title); path=parent+'/'+stem
    used={norm(p) for _,p in all_paths(v)}|{norm(p) for p in folders(v,include_trash=True)}
    if norm(path) in used:fail('A note or file with this name already exists in this folder.',409)
    source,rel=path.split('/',1); cipher=v.require_unlocked()
    note=vault.Note(uuid4().hex,1,title,vault.note_body(item.get('body','')),vault.note_tags(item.get('tags',[])),[],datetime.now().isoformat(timespec='milliseconds'),False,rel,source)
    entity=None
    with v.connection() as db,db:
        v._store(db,cipher,note)
        if 'eventDate' in item:
            try:due=vault.clean_field('due',item['eventDate'])
            except ValueError:fail('Choose a valid event date.')
            if not isinstance(due,str) or not due:fail('Choose a valid event date.')
            entity=v._store_entity(db,cipher,note.id,1,{'type':'event','due':due})
        settings.save(v,KEY,sorted(explicit(v)|{parent}),transaction=db)
    v.notes[note.id]=note
    if entity is not None:v.entities[note.id]=entity
    v.changes+=1
    return {'ids':[note.id],'folder':parent}

def rewrite_body(body, old_note, new_note, old_index, new_index, locations, fallback=None):
    """Only rewrite a real resolved link whose target changes on a path edit.
    Keep code fences, inline code, unresolved text, labels and fragments.
    Prefer relative paths in the same source, stable IDs across sources.
    """
    def destination(kind,raw):
        oi,ni=old_index,new_index
        target=oi.resolve(old_note,kind,raw)
        if not target and fallback is not None:
            oi,ni=fallback;target=oi.resolve(old_note,kind,raw)
        if not target or ni.resolve(new_note,kind,raw)==target:return None
        loc=locations.get(target); frag=raw.partition('#')[2]
        if loc:
            source,_,rel=loc.partition('/')
            if source==new_note.source and rel:
                path=posixpath.relpath(rel,posixpath.dirname(new_note.path) or '.')
            else:
                path=posixpath.relpath(loc,posixpath.dirname(full_note(new_note)) or '.')
            if not path.startswith('../'):path='./'+path
            if kind=='wiki' and path.lower().endswith('.md'):path=path[:-3]
            if kind=='md':path=quote(path,safe='/')
            if ni.resolve(new_note,kind,path)==target:return path+('#'+frag if frag else '')
        prefix='xotira' if oi.targets[target].kind=='note' else 'attachment'
        return prefix+':'+target+('#'+frag if frag else '')
    def wiki(m):
        raw=m[1];replacement=destination('wiki',raw)
        if replacement is None:return m[0]
        return m[0][:m.start(1)-m.start()]+replacement+m[0][m.end(1)-m.start():]
    def md(m):
        group='angle' if m['angle'] is not None else 'plain';raw=m[group];replacement=destination('md',raw)
        if replacement is None:return m[0]
        return m[0][:m.start(group)-m.start()]+replacement+m[0][m.end(group)-m.start():]
    def definition(m):
        group=1 if m[1] is not None else 2;replacement=destination('md',m[group])
        if replacement is None:return m[0]
        return m[0][:m.start(group)-m.start()]+replacement+m[0][m.end(group)-m.start():]
    result=[];fence=''
    for line in body.splitlines(keepends=True):
        opening=vault_links.FENCE.match(line)
        if opening:
            token=opening[1]
            if not fence:fence=token
            elif token.startswith(fence) and not line[opening.end():].strip():fence=''
            result.append(line);continue
        if fence or line.startswith(('    ','\t')):result.append(line);continue
        parts=re.split(r'(`+[^`\n]*`+)',line)
        for i in range(0,len(parts),2):
            segment=vault_links.WIKILINK.sub(wiki,parts[i]);segment=vault_links.MARKDOWN_LINK.sub(md,segment)
            if i==0:segment=vault_links.DEFINITION.sub(definition,segment)
            parts[i]=segment
        result.append(''.join(parts))
    return ''.join(result)

def rename_folder(v,body):
    old=body.get('folder'); names=folders(v,include_trash=True)
    if not isinstance(old,str) or old not in names:fail('Folder not found.',404)
    new='/'.join(filter(None,(directory(old),new_component(body.get('name')))))
    if new==old:return {'folder':old,'folders':sorted(folders(v)),'updated':[]}
    return relocate_folder(v,old,new)


EXPORT_ROOT_NAMES = {'assets', '_meta', 'xotira', 'content'}


def unwrap_root_aliases(v, old, new, names=None, rec=None):
    """Keep export namespaces free without blocking a non-destructive unwrap.

    Only direct child folders entering the vault root need an alias. Reserve
    existing and incoming names case-insensitively before choosing any alias.
    Include trashed paths, so a later restore cannot collide with moved content.
    """
    if new:
        return {}
    names=folders(v,include_trash=True) if names is None else names
    rec=records(v) if rec is None else rec
    prefix=old+'/'
    children={p[len(prefix):] for p in names if p.startswith(prefix) and '/' not in p[len(prefix):]}
    reserved=sorted((name for name in children if norm(name) in EXPORT_ROOT_NAMES),key=lambda name:(norm(name),name))
    if not reserved:
        return {}
    used=set(EXPORT_ROOT_NAMES)
    used.update(norm(p.split('/',1)[0]) for p in names if not under(p,old))
    used.update(norm(name) for name in children)
    used.update(norm(filename(n.title)) for n in v.notes.values() if not n.storage_only and not n.path)
    for _,path in all_paths(v,rec):
        if path.startswith(prefix):
            tail=path[len(prefix):]
            if '/' not in tail:used.add(norm(tail))
        elif not under(path,old):
            used.add(norm(path.split('/',1)[0]))
    aliases={}
    for name in reserved:
        suffix=2
        while norm(f'{name} ({suffix})') in used:suffix+=1
        dest=f'{name} ({suffix})'
        aliases[name]=dest
        used.add(norm(dest))
    return aliases


def relocate_folder(v,old,new,*,unwrap=False):
    """Atomically move paths and their resolved references, preserving note/file IDs."""
    names=folders(v,include_trash=True);rec=records(v)
    other={p for p in names if not under(p,old)}
    if not unwrap:check_destination(v,new,other,rec)
    aliases=unwrap_root_aliases(v,old,new,names,rec) if unwrap else {}
    def mapped(path):
        if not path or not under(path,old):return path
        if not unwrap:return new+path[len(old):]
        if path==old:return new
        tail=path[len(old)+1:]
        first,sep,rest=tail.partition('/')
        return '/'.join(filter(None,(new,aliases.get(first,first)+sep+rest)))
    def split_path(path):
        src,sep,rel=path.partition('/')
        return (src,rel) if sep else ('',src)
    # Moving subfolders must not silently merge with an existing sibling.
    if unwrap:
        destinations={norm(p) for p in other}
        for path in sorted(names):
            if path==old or not under(path,old):continue
            dest=mapped(path);key=norm(dest)
            if key in destinations:fail('A folder with this name already exists in the destination. Rename it first.',409)
            destinations.add(key)
    original_notes=dict(v.notes); proposed=dict(original_notes); file_edits=[]
    locked=v.locked_note_ids()
    for ident,n in original_notes.items():
        if n.storage_only or not n.path:continue
        previous=full_note(n);dest=mapped(previous)
        if dest==previous:continue
        if ident in locked:fail('Unlock all notes in this folder before renaming it.',409)
        src,rel=split_path(dest);proposed[ident]=replace(n,source=src,path=rel)
    changed_files={}
    for ident,owner,ctx,d in rec:
        previous=full_file(d);dest=mapped(previous)
        if dest==previous:continue
        if owner in locked:fail('Unlock all files in this folder before renaming it.',409)
        src,rel=split_path(dest);updated={**d,'source':src,'path':rel};file_edits.append((ident,owner,ctx,updated));changed_files[ident]=updated
    # Prevent clashes with unrelated names or reserved export targets, including
    # case-insensitive collisions on default macOS/Windows filesystems.
    path_groups={}
    for ident,path in all_paths(v,rec):
        dest=mapped(path);key=norm(dest);path_groups.setdefault(key,[]).append((path,dest))
        if dest!=path and len(dest.encode('utf-8'))>1024:fail('A resulting file path is too long.')
    if any(len(group)>1 and any(a!=b for a,b in group) for group in path_groups.values()):fail('Moving folder contents would overwrite a file or note. Rename the conflicting item first.',409)
    if unwrap:
        mapped_folders={norm(mapped(p)) for p in names if p!=old and mapped(p)}
        if new:mapped_folders.add(norm(new))
        for key,group in path_groups.items():
            if key in mapped_folders and any(a!=b for a,b in group):fail('A folder and file would share a destination name.',409)
        # Native root notes have no stored path but still reserve an export name.
        if not new:
            root_names={norm(filename(n.title)) for n in original_notes.values() if not n.storage_only and not n.path}
            if any(key in root_names and any(a!=b for a,b in group) for key,group in path_groups.items()):
                fail('A root note already uses a destination name. Rename it first.',409)
            if any(norm(mapped(p)) in root_names for p in names if p!=old and under(p,old)):
                fail('A root note already uses a destination folder name.',409)
        moved_folder_names={norm(mapped(p)) for p in names if p!=old and under(p,old)}
        if moved_folder_names.intersection(path_groups):fail('A file already uses a destination folder name.',409)
    active=[n for n in original_notes.values() if not n.storage_only and not n.trashed]
    old_files=v.list_attachments(False)
    new_files=[{**f,**changed_files.get(f['id'],{})} for f in old_files]
    old_idx=vault_links.LinkIndex(active,old_files,vault.title_key)
    new_idx=vault_links.LinkIndex([proposed[n.id] for n in active],new_files,vault.title_key)
    # A resolved reference to a trashed target must survive a folder rename
    # without putting that target in the active graph. Use the inactive
    # collection only when an active reference does not resolve.
    all_notes=[n for n in original_notes.values() if not n.storage_only]
    all_files=old_files+v.list_attachments(True)
    all_new_files=[{**f,**changed_files.get(f['id'],{})} for f in all_files]
    fallback=(vault_links.LinkIndex(all_notes,all_files,vault.title_key),
              vault_links.LinkIndex([proposed[n.id] for n in all_notes],all_new_files,vault.title_key))
    locations={n.id:full_note(n) for n in proposed.values() if n.path and not n.storage_only};locations.update({f['id']:full_file(f) for f in all_new_files})
    updates=[];now=datetime.now().isoformat(timespec='milliseconds')
    for ident,n in original_notes.items():
        if n.storage_only:continue
        next_note=proposed[ident]
        # Locked note text is not edited. If a resolvable link would be changed,
        # refuse the whole operation rather than silently breaking references.
        new_body=rewrite_body(n.body,n,next_note,old_idx,new_idx,locations,fallback)
        if next_note==n and new_body==n.body:continue
        if ident in locked:fail('A locked note links to this folder. Unlock it before renaming.',409)
        updates.append(replace(next_note,body=new_body,revision=n.revision+1,updated=now))
    values={mapped(p) for p in explicit(v) if not unwrap or p!=old}
    if new:values.update(ancestors(new))
    if unwrap:values.update(mapped(p) for p in names if p!=old and under(p,old))
    values.discard('')
    cipher=v.require_unlocked()
    with v.connection() as db,db:
        for n in updates:v._store(db,cipher,n)
        for ident,owner,ctx,d in file_edits:
            raw=b'\x00'+json.dumps(d,ensure_ascii=False).encode('utf-8')
            cursor=db.execute('UPDATE attachments SET name=? WHERE id=? AND note_id=?',(vault.seal(cipher,raw,ctx),ident,owner))
            if cursor.rowcount!=1:fail('A file changed. No content was moved.',409)
        settings.save(v,KEY,sorted(values),transaction=db)
    v.notes.update((n.id,n) for n in updates);v.changes+=max(1,len(updates)+len(file_edits))
    return {'folder':new,'folders':sorted(folders(v)),'updated':[n.id for n in updates],'files':len(file_edits),'renamedFolders':aliases}

def deletion_plan(v, body):
    """Resolve an exact active folder subtree, including off-screen managed files."""
    target=body.get('folder')
    if not isinstance(target,str) or not target or target not in folders(v):
        fail('Folder not found.',404)
    values=explicit(v)
    all_notes=sorted((n for n in v.notes.values() if not n.storage_only and n.path and under(full_note(n),target)),key=lambda n:n.id)
    all_files=sorted((row for row in records(v) if under(full_file(row[3]),target)),key=lambda row:row[0])
    notes=[n for n in all_notes if not n.trashed]
    files=[row for row in all_files if not row[3].get('trashed') and not v.notes[row[1]].trashed]
    locked=v.locked_note_ids()
    if any(n.id in locked for n in notes) or any(owner in locked for _,owner,_,_ in files):
        fail('Unlock all notes and files in this folder before deleting it.',409)
    children=sorted(x for x in folders(v) if under(x,target))
    removed=sorted(x for x in values if under(x,target))
    # The confirmation covers exact identities, revisions, paths and file metadata.
    aliases=unwrap_root_aliases(v,target,directory(target))
    snapshot=[target,children,removed,aliases,[(n.id,n.revision,n.trashed,full_note(n)) for n in all_notes],[(ident,owner,d) for ident,owner,_,d in all_files]]
    token=hashlib.sha256(json.dumps(snapshot,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    summary={'folder':target,'noteCount':len(notes),'fileCount':len(files),'folderCount':len(children),'token':token,'renamedFolders':aliases}
    return summary,notes,files,values


def delete_folder(v,body):
    """Remove only the container by default; trash descendants only on explicit opt-in."""
    delete_contents=body.get('deleteContents',False)
    if type(delete_contents) is not bool:fail('Choose whether to delete the folder contents.')
    summary,notes,files,values=deletion_plan(v,body)
    if body.get('token')!=summary['token']:
        fail('The folder changed. Review it again before deleting.',409)
    target=summary['folder']
    if not delete_contents:
        result=relocate_folder(v,target,directory(target),unwrap=True)
        return {**result,'folder':target,'deleteContents':False,'ids':[],'fileIds':[]}
    now=datetime.now().isoformat(timespec='milliseconds')
    prepared=[replace(n,trashed=True,revision=n.revision+1,updated=now) for n in notes]
    retained={x for x in values if not under(x,target)}
    # Preserve existing ancestors even if they were previously implicit.
    retained.update(ancestors(directory(target)))
    cipher=v.require_unlocked(); ids=[n.id for n in prepared]; file_ids=[row[0] for row in files]
    with v.connection() as db,db:
        for n in prepared:
            v._store(db,cipher,n);v._unpublish(db,n.id)
        for ident,owner,ctx,d in files:
            raw=b'\x00'+json.dumps({**d,'trashed':True},ensure_ascii=False).encode('utf-8')
            cursor=db.execute('UPDATE attachments SET name=? WHERE id=? AND note_id=?',(vault.seal(cipher,raw,ctx),ident,owner))
            if cursor.rowcount!=1:fail('A file changed. No content was moved.',409)
        settings.save(v,KEY,sorted(retained),transaction=db)
    v.notes.update((n.id,n) for n in prepared);v.changes+=max(1,len(prepared)+len(files))
    if ids:v._announce_unpublished(ids)
    return {'folder':target,'folders':sorted(folders(v),key=norm),'ids':ids,'fileIds':file_ids,'deleteContents':True}

# Export keeps the original robust file writers (including mirror staging,
# manifest ownership checks, conflict detection and protected-note exclusions).
# Only a detached, read-only note-text projection is given to those writers.
# No note body, revision, actual vault path or metadata is changed by export.
_exporting=ContextVar('mm_folder_export_projection',default=False)

def export_text(body,n,index,paths):
    def target_path(kind,raw,fragment=''):
        target=index.resolve(n,kind,raw)
        if not target or target not in paths:return None
        frag=fragment or raw.partition('#')[2]
        out=quote(posixpath.relpath(paths[target],posixpath.dirname(paths[n.id]) or '.'),safe='/')
        return out+('#'+quote(unquote(frag),safe='-_.~') if frag else '')
    def wiki(m):
        remainder=m[0][m.end(1)-m.start():-2]
        heading=remainder.split('|',1)[0].lstrip('#').rstrip('\\') if remainder.startswith('#') else ''
        loc=target_path('wiki',m[1],heading)
        if loc is None:return m[0]
        label=(remainder.split('|',1)[1] if '|' in remainder else m[1]+('#'+heading if heading else '')).strip()
        label=label.replace('\\','\\\\').replace('[','\\[').replace(']','\\]')
        return '['+label+']('+loc+')'
    def md(m):
        group='angle' if m['angle'] is not None else 'plain';loc=target_path('md',m[group])
        if loc is None:return m[0]
        return m[0][:m.start(group)-m.start()]+loc+m[0][m.end(group)-m.start():]
    def definition(m):
        group=1 if m[1] is not None else 2;loc=target_path('md',m[group])
        if loc is None:return m[0]
        return m[0][:m.start(group)-m.start()]+loc+m[0][m.end(group)-m.start():]
    out=[];fence=''
    for line in body.splitlines(keepends=True):
        opening=vault_links.FENCE.match(line)
        if opening:
            token=opening[1]
            if not fence:fence=token
            elif token.startswith(fence) and not line[opening.end():].strip():fence=''
            out.append(line);continue
        if fence or line.startswith(('    ','\t')):out.append(line);continue
        parts=re.split(r'(`+[^`\n]*`+)',line)
        for i in range(0,len(parts),2):
            # Markdown destinations are resolved before wikilinks are converted,
            # so the generated portable link is not accidentally interpreted twice.
            segment=vault_links.MARKDOWN_LINK.sub(md,parts[i]);segment=vault_links.WIKILINK.sub(wiki,segment)
            if i==0:segment=vault_links.DEFINITION.sub(definition,segment)
            parts[i]=segment
        out.append(''.join(parts))
    return ''.join(out)

class ExportView:
    def __init__(self,v,stem):
        object.__setattr__(self,'_v',v)
        protected=v.protected_note_ids();active=[n for n in v.notes.values() if not n.trashed and not n.storage_only]
        exported=[n for n in active if n.id not in protected];paths={};used=set()
        for n in exported:
            base=stem(n.title);label=base;number=2
            while vault.title_key(label) in used:label=f'{base} ({number})';number+=1
            used.add(vault.title_key(label));paths[n.id]=full_note(n) if n.path else label+'.md'
        all_files=v.list_attachments(False)
        for f in all_files:
            if f['noteId'] in protected:continue
            paths[f['id']]=full_file(f) if f.get('managed') else 'assets/'+f['id']+'/'+stem(f['name'])
        # Reject collisions instead of silently writing two files to one path.
        # A folder/file prefix collision is equally unsafe on extracted filesystems.
        normalized={}
        for ident,path in paths.items():
            k=norm(path)
            if not path or any(not valid_part(p) for p in path.split('/')) or k in normalized:
                fail('Readable export contains an invalid or duplicate file path. Rename the conflicting note or folder first.',409)
            normalized[k]=ident
        for path in paths.values():
            if any(norm(p) in normalized for p in ancestors(directory(path))):fail('Readable export has a folder and file with the same name.',409)
        index=vault_links.LinkIndex(active,all_files,vault.title_key)
        notes=dict(v.notes)
        for n in exported:
            body=export_text(n.body,n,index,paths)
            if body!=n.body:notes[n.id]=replace(n,body=body)
        object.__setattr__(self,'notes',notes)
    def __getattr__(self,name):return getattr(self._v,name)
    def __setattr__(self,name,value):
        # Existing mirror writer updates only the vault change counter through
        # settings.save; all other writes to the projection are rejected.
        if name=='changes':self._v.changes=value
        else:raise AttributeError('Export projection is read-only: '+name)

# Structured relationships and generated Markdown links share stable note IDs.
REL_HEADER = '## Related notes (automatic)'
REL_ROW = re.compile(r'^- \[\[xotira:([a-f0-9]{32})\|([^\[\]\n|]+)\]\][ \t]*$')


def relation_label(title):
    return re.sub(r'[\[\]|\r\n]', ' ', title).strip() or 'Note'


def active_relation_notes(v):
    return {n.id:n for n in v.notes.values() if not n.trashed and not n.storage_only}


def relation_neighbors(v, active, locked, override=None):
    links = {ident:set() for ident in active}
    for ident in active.keys() - locked:
        fields = override[1] if override and ident == override[0] else v.entity(ident)['fields']
        for entry in fields.get('relationships', []):
            target = entry['target']
            if target in active and target != ident:
                links[ident].add(target)
                links[target].add(ident)
    return links


def strip_relation_footer(body):
    """Remove only the reserved heading and its generated stable-ID rows.
    Code fences, custom Markdown, ordinary links and any text below remain intact.
    """
    lines = body.splitlines(keepends=True)
    kept = []; auto = {}; i = 0; fence = ''
    while i < len(lines):
        line = lines[i]; marker = vault_links.FENCE.match(line)
        if marker:
            token = marker[1]
            if not fence: fence = token
            elif token.startswith(fence) and not line[marker.end():].strip(): fence = ''
        if not fence and line.rstrip('\r\n') == REL_HEADER:
            j = i + 1
            while j < len(lines) and not lines[j].strip(): j += 1
            start = j; found = {}
            while j < len(lines):
                m = REL_ROW.fullmatch(lines[j].rstrip('\r\n'))
                if not m: break
                found[m[1]] = m[2]; j += 1
            if j > start:
                auto.update(found)
                # Drop the separating blank only at the end of the generated footer.
                if not any(x.strip() for x in lines[j:]):
                    while kept and not kept[-1].strip(): kept.pop()
                    i = len(lines); continue
                i = j; continue
        kept.append(line); i += 1
    return ''.join(kept), auto, fence


def relation_body(v, note, index, active, locked, wanted, *, removed=()):
    body, old_auto, fence = strip_relation_footer(note.body)
    # Never remove protected/unavailable targets just because their relationships
    # cannot be inspected. Explicitly removed targets are exempt from that rule.
    keep_unknown = {ident for ident in old_auto if ident not in active or ident in locked} - set(removed)
    manual = set(index.links_for(replace(note,body=body)).values())
    needed = (wanted | keep_unknown) - manual - {note.id}
    if not needed:
        return body if old_auto else note.body
    if fence: fail('Close the unfinished code block before adding automatic related links.',409)
    labels = {ident:relation_label(active[ident].title) if ident in active else old_auto[ident] for ident in needed}
    rows = [f'- [[xotira:{ident}|{labels[ident]}]]' for ident in sorted(needed,key=lambda k:(norm(labels[k]),k))]
    # Keep the existing body exactly when the managed footer is already current.
    footer = REL_HEADER + '\n\n' + '\n'.join(rows)
    if old_auto == labels and note.body.count(REL_HEADER)==1 and note.body.rstrip('\r\n').endswith(footer): return note.body
    return (body.rstrip('\r\n')+'\n\n' if body.strip() else '')+footer+'\n'


def prepare_relation_notes(v, ids, *, override=None, removed_pairs=()):
    active = active_relation_notes(v); locked = v.locked_note_ids()
    neighbors = relation_neighbors(v,active,locked,override)
    index = vault_links.LinkIndex(list(active.values()),v.list_attachments(),vault.title_key)
    result = []
    for ident in sorted(set(ids) & active.keys() - locked):
        note = active[ident]
        removed = {b if a==ident else a for a,b in removed_pairs if ident in (a,b)}
        if not neighbors[ident] and REL_HEADER not in note.body: continue
        body = relation_body(v,note,index,active,locked,neighbors[ident],removed=removed)
        if body != note.body:
            body = vault.note_body(body)
            result.append(replace(note,body=body,revision=note.revision+1,updated=datetime.now().isoformat(timespec='milliseconds')))
    return result


def update_relationship_entity(v,note_id,expected,patch,*,replace_fields=False):
    """Same validation as Vault.update_entity, with note and entity writes in one transaction."""
    cipher = v.require_unlocked(); note = v._entity_note(note_id); v.require_note_unlocked(note_id)
    if note.trashed: fail('Restore the note to edit its properties.',409)
    current = v.entity(note_id)
    if type(expected) is not int or expected != current['revision']: fail('Properties changed in another window. Try again.',409)
    if not isinstance(patch,dict): fail('Invalid note properties.')
    try: changes = {name:vault.clean_field(name,value) for name,value in patch.items()}
    except (ValueError,TypeError): fail('Invalid property value or relationship type.')
    prior = {(r['type'],r['target']) for r in current['fields'].get('relationships',[])}
    for entry in changes.get('relationships',[]):
        target = v.notes.get(entry['target'])
        if (target is None or target.storage_only or target.id == note_id or target.trashed) and (entry['type'],entry['target']) not in prior:
            fail('Choose another existing note to link.')
    fields = changes if replace_fields else {**current['fields'],**changes}
    before = {ident for _,ident in prior}; after = {r['target'] for r in fields.get('relationships',[])}
    prepared = prepare_relation_notes(v,{note_id}|before|after,override=(note_id,fields),removed_pairs=[(note_id,i) for i in before-after])
    data = current
    if fields == current['fields'] and not prepared: return current
    with v.connection() as db,db:
        if fields != current['fields']: data = v._store_entity(db,cipher,note_id,expected+1,fields)
        for changed in prepared: v._store(db,cipher,changed)
    if data is not current: v.entities[note_id] = data
    v.notes.update((changed.id,changed) for changed in prepared)
    v.changes += 1
    return data


def sync_relationship_note(v,note_id,expected):
    cipher = v.require_unlocked(); note = v._entity_note(note_id); v.require_note_unlocked(note_id)
    if note.trashed: fail('Restore the note before synchronizing relationships.',409)
    if type(expected) is not int or expected != note.revision: fail('The note changed in another window. Reopen it to synchronize relationships.',409)
    prepared = prepare_relation_notes(v,{note_id})
    if prepared:
        with v.connection() as db,db:
            for changed in prepared: v._store(db,cipher,changed)
        v.notes.update((changed.id,changed) for changed in prepared); v.changes += 1
    return v.get_note(note_id)


def install(app):
    if getattr(app, '_memorymap_folder_api_installed', False):
        return
    import markdown_mirror
    original_resolve=vault_links.LinkIndex.resolve
    @functools.wraps(original_resolve)
    def resolve(self,note,kind,reference):
        raw=reference.strip();base=raw.partition('#')[0]
        if vault_links.STABLE_ID.fullmatch(base):return original_resolve(self,note,kind,base)
        found=original_resolve(self,note,kind,reference)
        if found:return found
        if not base.startswith(('./','../')):
            # Imported references can name a different source or an exact
            # globally unique path/title. Never guess at ambiguous basenames.
            if not base or vault_links.SCHEME.match(base) or base.startswith('//'):return None
            name=re.sub(r'\\([() ])',r'\1',unquote(base)) if kind=='md' else base
            if name.startswith('/'):return None
            if '..' in name.split('/'):return None
            source,sep,rel=name.partition('/')
            if sep:
                hits=self.paths.get((self.normalize(source),self.normalize(rel)),set())
                if hits:return next(iter(hits)) if len(hits)==1 else None
            key=self.normalize(name)
            hits=self.suffixes.get((None,key),set())|self.titles.get((None,key),set())
            return next(iter(hits)) if len(hits)==1 else None
        # Explicit relative paths which cross an imported source folder are
        # resolved against the actual exported tree, only if an exact unique
        # known target exists. Never guess by basename or escape vault root.
        if kind=='md':base=re.sub(r'\\([() ])',r'\1',unquote(base))
        full=posixpath.normpath(posixpath.join(posixpath.dirname(full_note(note)),base))
        if full.startswith('../') or full.startswith('/') or full=='.':return None
        source,sep,rel=full.partition('/')
        if not sep:return None
        hits=self.paths.get((self.normalize(source),self.normalize(rel)),set())
        return next(iter(hits)) if len(hits)==1 else None
    vault_links.LinkIndex.resolve=resolve
    old_md=app.add_markdown;old_mirror=markdown_mirror.sync_mirror
    def make_wrapper(original,stem):
        @functools.wraps(original)
        def wrapper(v,*args,**kwargs):
            view=ExportView(v,stem);token=_exporting.set(True)
            try:return original(view,*args,**kwargs)
            finally:_exporting.reset(token)
        return wrapper
    for module in (app,markdown_mirror):
        old_map=module.map_wikilinks
        def wrap_map(func):
            @functools.wraps(func)
            def mapped(body,callback):return body if _exporting.get() else func(body,callback)
            return mapped
        module.map_wikilinks=wrap_map(old_map)
    app.add_markdown=make_wrapper(old_md,app.filename_stem)
    markdown_mirror.sync_mirror=make_wrapper(old_mirror,markdown_mirror._safe_stem)
    old_update_entity=vault.Vault.update_entity
    @functools.wraps(old_update_entity)
    def update_entity(self,note_id,expected,patch,*,replace_fields=False):
        if replace_fields or (isinstance(patch,dict) and 'relationships' in patch):
            return update_relationship_entity(self,note_id,expected,patch,replace_fields=replace_fields)
        return old_update_entity(self,note_id,expected,patch,replace_fields=replace_fields)
    vault.Vault.update_entity=update_entity
    old_graph=vault.Vault.graph
    @functools.wraps(old_graph)
    def graph(self,query='',trash=False):
        data=old_graph(self,query,trash)
        if not trash:data['folders']=sorted(folders(self,graph_data=data),key=norm)
        return data
    vault.Vault.graph=graph
    old_api=app.Handler.handle_api
    @functools.wraps(old_api)
    def api(self,route,query,body):
        relation_route=re.fullmatch(r'/api/notes/([a-f0-9]{32})/sync-relationships',route)
        if relation_route:
            self.check_request(api=True)
            if not self.server.session_status().get('authenticated'):fail('Sign in with Google to continue.',401)
            if self.command!='POST' or not isinstance(body,dict):fail('Invalid relationship synchronization request.')
            return self.write_json(sync_relationship_note(self.server.vault,relation_route[1],body.get('revision')))
        if route=='/api/graph/positions/reset':
            self.check_request(api=True)
            if not self.server.session_status().get('authenticated'):fail('Sign in with Google to continue.',401)
            if self.command!='POST' or not isinstance(body,dict):fail('Invalid graph reset request.')
            v=self.server.vault;cipher=v.require_unlocked()
            with v.connection() as db,db:v._write_graph_positions(db,cipher,{})
            v.changes+=1
            return self.write_json({'ok':True})
        if route!='/api/folders':return old_api(self,route,query,body)
        self.check_request(api=True)
        if not self.server.session_status().get('authenticated'):fail('Sign in with Google to continue.',401)
        v=self.server.vault;v.require_unlocked(touch=self.command=='POST')
        if self.command=='GET':return self.write_json({'folders':sorted(folders(v),key=norm),'vaultPath':str(v.path)})
        if self.command!='POST' or not isinstance(body,dict):fail('Invalid folder request.')
        action=body.get('action')
        if action=='create':result=create_folder(v,body)
        elif action=='rename':result=rename_folder(v,body)
        elif action=='note':result=create_note(v,body)
        elif action=='delete-preview':result=deletion_plan(v,body)[0]
        elif action=='delete':result=delete_folder(v,body)
        else:fail('Invalid folder action.')
        return self.write_json(result,201 if action in ('create','note') else 200)
    app.Handler.handle_api=api
    app._memorymap_folder_api_installed = True

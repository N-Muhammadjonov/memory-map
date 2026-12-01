import test from 'node:test';
import assert from 'node:assert/strict';
import {NOTE_TEMPLATES} from '../web/templates.js';
import {droppedFolders, folderPacket} from '../web/folder.js';

test('V51 adds twenty distinct, usable templates without losing old templates', () => {
  assert.equal(NOTE_TEMPLATES.length, 28);
  assert.equal(new Set(NOTE_TEMPLATES.map(t => t.id)).size, 28);
  assert.equal(new Set(NOTE_TEMPLATES.map(t => t.name)).size, 28);
  for (const t of NOTE_TEMPLATES) {
    assert.ok(t.title().length > 3 && t.body().length > 20 && t.tags.length);
  }
});

test('nested dropped folders read every batch and preserve relative paths', async () => {
  const file = (name, content) => ({name, isFile:true, file:resolve => resolve(new File([content], name))});
  const dir = (name, batches) => ({name, isDirectory:true, createReader() {
    let cursor = 0; return {readEntries:resolve => resolve(batches[cursor++] || [])};
  }});
  const root = dir('Notes', [[file('first.md','A')], [dir('Nested', [[file('second.md','B')]]), file('.hidden','ignore')]]);
  const [files] = await droppedFolders([root]);
  assert.deepEqual(files.map(f => f.webkitRelativePath), ['Notes/first.md', 'Notes/Nested/second.md']);
  const packet = folderPacket(files);
  assert.equal(packet.source, 'Notes'); assert.equal(packet.count, 2);
  const bytes = await packet.body.arrayBuffer();
  const length = new DataView(bytes).getUint32(0);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(bytes.slice(4, 4 + length))).files, [['first.md',1], ['Nested/second.md',1]]);
  assert.equal(new TextDecoder().decode(bytes.slice(4 + length)), 'AB');
});

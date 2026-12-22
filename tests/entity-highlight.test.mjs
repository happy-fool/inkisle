// 在项目根目录运行 node --test tests/entity-highlight.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Schema } from '@tiptap/pm/model';
import { EditorState } from '@tiptap/pm/state';
import { createServer } from 'vite';

test('编辑、分段、合段和切换伏笔后，增量标注与全量标注一致', async (t) => {
  const vite = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { EntityAutoHighlight, entityAutoHighlightKey: key } =
    await vite.ssrLoadModule('/src/features/editor/extensions/EntityAutoHighlight.ts');
  const schema = new Schema({
    nodes: { doc: { content: 'paragraph+' }, paragraph: { content: 'text*' }, text: {} },
    marks: { foreshadow: {} },
  });
  const entities = [
    { id: '1', kind: 'character', name: '沈渡', aliases: ['阿渡'] },
    { id: '2', kind: 'location', name: '苍白高塔', aliases: ['高塔'] },
  ];
  const plugins = EntityAutoHighlight.config.addProseMirrorPlugins.call({
    options: { getEntities: () => entities, isEnabled: () => true },
  });
  const paragraph = () => schema.node('paragraph', null, [schema.text('沈渡在苍白高塔')]);
  const doc = schema.node('doc', null, [paragraph(), paragraph(), paragraph()]);
  let state = EditorState.create({ doc, plugins });
  const ranges = (s) => key.getState(s).find().map((d) => [d.from, d.to]);
  assert.deepEqual(ranges(state).slice(0, 2), [[1, 3], [4, 8]]);
  function edit(tr) {
    state = state.apply(tr);
    const full = state.apply(state.tr.setMeta(key, true));
    assert.deepEqual(ranges(state), ranges(full), state.doc.toString());
  }

  const middle = doc.firstChild.nodeSize + 1;
  edit(state.tr.insertText('阿', middle, middle + 1));
  edit(state.tr.addMark(middle, middle + 2, schema.mark('foreshadow')));
  assert.equal(ranges(state).length, 5);
  edit(state.tr.removeMark(middle, middle + 2, schema.marks.foreshadow));
  edit(state.tr.split(middle + 5));
  edit(state.tr.join(middle + 6));
  edit(state.tr.delete(middle + 3, middle + 5));
  edit(state.tr.insertText('苍白', middle + 3));
  edit(state.tr.delete(0, doc.firstChild.nodeSize));
  assert.equal(ranges(state).length, 4);
});

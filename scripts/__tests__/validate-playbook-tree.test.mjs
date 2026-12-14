import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {afterEach, beforeEach, describe, it} from 'node:test';

import {collectPlaybookTreeErrors} from '../validate-playbook-tree.mjs';

const repoRoot = path.resolve(import.meta.dirname, '../..');

function writeFile(root, filePath, content) {
  const fullPath = path.join(root, filePath);
  fs.mkdirSync(path.dirname(fullPath), {recursive: true});
  fs.writeFileSync(fullPath, content, 'utf8');
}

describe('playbook tree validation', () => {
  let root;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'playbook-tree-validator-'));
    writeFile(
      root,
      'src/data/humanPlaybook.data.json',
      JSON.stringify([
        {
          id: 'frame',
          title: 'Frame',
          description: 'Frame description',
          docId: 'playbook/frame/frame',
          to: '/docs/playbook/frame',
        },
      ]),
    );
    writeFile(root, 'docs/human/playbook/frame/frame.md', '# Frame\n');
  });

  afterEach(() => {
    fs.rmSync(root, {recursive: true, force: true});
  });

  it('accepts a tree that matches docs on disk', () => {
    assert.deepEqual(collectPlaybookTreeErrors(root), []);
    assert.deepEqual(collectPlaybookTreeErrors(repoRoot), []);
  });

  it('reports missing source files for docIds', () => {
    fs.rmSync(path.join(root, 'docs/human/playbook/frame/frame.md'));
    assert.ok(
      collectPlaybookTreeErrors(root).some((error) =>
        error.includes("Source not found for docId 'playbook/frame/frame'"),
      ),
    );
  });

  it('reports orphan docs not referenced by the tree', () => {
    writeFile(root, 'docs/human/playbook/frame/orphan.md', '# Orphan\n');
    assert.ok(
      collectPlaybookTreeErrors(root).some((error) =>
        error.includes('docs/human/playbook/frame/orphan.md: not referenced'),
      ),
    );
  });

  it('reports missing tree and docs roots', () => {
    fs.rmSync(path.join(root, 'src/data/humanPlaybook.data.json'));
    assert.ok(
      collectPlaybookTreeErrors(root).some((error) =>
        error.includes('human playbook tree is missing'),
      ),
    );

    fs.rmSync(path.join(root, 'docs/human'), {recursive: true});
    writeFile(
      root,
      'src/data/humanPlaybook.data.json',
      JSON.stringify([
        {
          id: 'frame',
          title: 'Frame',
          description: 'Frame description',
          docId: 'playbook/frame/frame',
          to: '/docs/playbook/frame',
        },
      ]),
    );
    assert.ok(
      collectPlaybookTreeErrors(root).some((error) => error.includes('human docs root is missing')),
    );
  });

  it('reports malformed playbook tree JSON without throwing', () => {
    writeFile(root, 'src/data/humanPlaybook.data.json', '{bad');
    const errors = collectPlaybookTreeErrors(root);
    assert.ok(
      errors.some((error) => error.includes('invalid JSON')),
      errors.join('\n'),
    );
  });

  it('reports malformed nodes without throwing', () => {
    const writeTree = (tree) =>
      writeFile(root, 'src/data/humanPlaybook.data.json', JSON.stringify(tree));

    writeTree([null]);
    assert.ok(
      collectPlaybookTreeErrors(root).some((error) =>
        error.includes('playbook tree node must be an object'),
      ),
    );

    writeTree(['not-a-node']);
    assert.ok(
      collectPlaybookTreeErrors(root).some((error) =>
        error.includes('playbook tree node must be an object'),
      ),
    );

    writeTree([['array-node']]);
    assert.ok(
      collectPlaybookTreeErrors(root).some((error) =>
        error.includes('playbook tree node must be an object'),
      ),
    );

    writeTree([{description: 'Missing id', docId: 'playbook/frame/frame'}]);
    assert.ok(
      collectPlaybookTreeErrors(root).some((error) =>
        error.includes('playbook node id must be a string'),
      ),
    );

    writeTree([{id: 'frame', docId: 'playbook/frame/frame'}]);
    assert.ok(
      collectPlaybookTreeErrors(root).some((error) =>
        error.includes('playbook node description must be a string'),
      ),
    );

    writeTree([{id: 'frame', description: 'Desc', docId: 123}]);
    assert.ok(
      collectPlaybookTreeErrors(root).some((error) =>
        error.includes('playbook node docId must be a string'),
      ),
    );

    writeTree([{id: 'frame', description: 'Desc', children: 'x'}]);
    assert.ok(
      collectPlaybookTreeErrors(root).some((error) =>
        error.includes('playbook node children must be an array'),
      ),
    );

    writeTree([
      {
        id: 'frame',
        description: 'Desc',
        children: [{id: 'child', description: 'Child', docId: 42}],
      },
    ]);
    assert.ok(
      collectPlaybookTreeErrors(root).some((error) =>
        error.includes('playbook node docId must be a string'),
      ),
    );
  });

  it('accepts valid nested nodes with a category lacking docId', () => {
    writeFile(
      root,
      'src/data/humanPlaybook.data.json',
      JSON.stringify([
        {
          id: 'root',
          description: 'Root',
          children: [
            {
              id: 'frame',
              description: 'Frame description',
              docId: 'playbook/frame/frame',
            },
          ],
        },
      ]),
    );
    assert.deepEqual(collectPlaybookTreeErrors(root), []);
  });

  it('reports a non-array playbook tree without throwing', () => {
    writeFile(root, 'src/data/humanPlaybook.data.json', '{}');
    const errors = collectPlaybookTreeErrors(root);
    assert.ok(
      errors.some((error) => error.includes('playbook tree must be a JSON array')),
      errors.join('\n'),
    );
  });
});

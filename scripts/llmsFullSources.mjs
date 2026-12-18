import fs from 'node:fs';
import path from 'node:path';

import {parseSourceFrontmatter, resolveHumanSourceFile} from './agentDocsUtils.mjs';
import {
  stripFrontmatterAndMdxForLlms,
  stripYamlFrontmatter,
} from './llmsMdxUtils.mjs';
import {flattenPlaybookNodes} from './playbookTreeUtils.mjs';

/**
 * @param {string} root repository root
 * @returns {[string, string, (text: string) => string][]}
 */
export function buildLlmsFullSources(root) {
  const sources = [
    ['static/AGENTS.md', 'Agent instructions', stripYamlFrontmatter],
    ['static/llms.txt', 'Discovery file', stripYamlFrontmatter],
    ['static/registry.json', 'Machine-readable registry', stripYamlFrontmatter],
    ['static/schemas/product.schema.json', 'Product schema', stripYamlFrontmatter],
    ['docs/templates/index.md', 'Templates overview', stripFrontmatterAndMdxForLlms],
    ['docs/agents/index.md', 'Agents hub', stripFrontmatterAndMdxForLlms],
    ['docs/archetypes/index.md', 'Archetypes overview', stripFrontmatterAndMdxForLlms],
    ['docs/contribute/how-to-contribute.md', 'Contribution workflow', stripFrontmatterAndMdxForLlms],
    ['docs/showcase/microproducts.md', 'Showcase summaries', stripFrontmatterAndMdxForLlms],
    ['docs/standards/folder-contract.md', 'Standard folder contract', stripFrontmatterAndMdxForLlms],
    ['docs/standards/maturity-model.md', 'Maturity model', stripFrontmatterAndMdxForLlms],
    ['docs/standards/what-counts-as-good.md', 'What counts as a good microproduct', stripFrontmatterAndMdxForLlms],
  ];

  const humanPlaybookTree = JSON.parse(
    fs.readFileSync(path.join(root, 'src', 'data', 'humanPlaybook.data.json'), 'utf8'),
  );
  const humanDocsRoot = path.join(root, 'docs', 'human');

  for (const node of flattenPlaybookNodes(humanPlaybookTree).filter((entry) => entry.docId)) {
    const sourcePath = resolveHumanSourceFile(humanDocsRoot, node.docId);
    const relativePath = path.relative(root, sourcePath).split(path.sep).join('/');
    const transform = stripFrontmatterAndMdxForLlms;
    const {title} = parseSourceFrontmatter(fs.readFileSync(sourcePath, 'utf8'));
    const label = typeof title === 'string' && title.trim() ? title : node.title ?? node.id;
    sources.push([relativePath, label, transform]);
  }

  const archetypeDir = path.join(root, 'docs', 'archetypes');
  const archetypeFiles = fs
    .readdirSync(archetypeDir)
    .filter(
      (name) => /\.(md|mdx)$/.test(name) && name !== 'index.md' && name !== 'index.mdx',
    )
    .sort((a, b) => a.localeCompare(b, 'en'));

  for (const file of archetypeFiles) {
    const id = path.basename(file, path.extname(file));
    const rel = path.join('docs', 'archetypes', file);
    sources.push([rel, `Archetype: ${id}`, stripFrontmatterAndMdxForLlms]);
  }

  sources.sort(([a], [b]) => a.localeCompare(b, 'en'));
  return sources.filter(([rel]) => {
    const metadata = parseSourceFrontmatter(fs.readFileSync(path.join(root, rel), 'utf8'));
    return metadata.draft !== true && metadata.unlisted !== true;
  });
}

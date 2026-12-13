import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, test } from 'node:test';
import {
  checkDesignContract,
  listDesignFiles,
  publicAssetPath,
  publicDirFor,
  sha256,
  updateDesignManifest,
} from '../check-design-contract.mjs';

const repo = fileURLToPath(new URL('../..', import.meta.url));
const checkerSource = resolve(repo, 'scripts/check-design-contract.mjs');
// The expected version and checksums come from this repository's own manifest, not from constants here.
const manifest = JSON.parse(readFileSync(resolve(repo, 'src/design/contract.json'), 'utf8'));
const hostStyles = JSON.parse(readFileSync(resolve(repo, 'design.config.json'), 'utf8')).hostStyles;

const temporary = [];
afterEach(() => {
  for (const root of temporary.splice(0)) rmSync(root, { recursive: true, force: true });
});

const read = (root, file) => readFileSync(join(root, file), 'utf8');
const write = (root, file, text) => writeFileSync(join(root, file), text);

/**
 * A temporary copy of this repository's design files: src/design, static/foundation,
 * design.config.json, the Docusaurus config (so assets resolve to static/), and the host
 * stylesheets. The root is a realpath so the CLI entry check matches import.meta.url.
 */
function fixture({ checker = false } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'design-contract-')));
  temporary.push(root);
  cpSync(resolve(repo, 'src/design'), join(root, 'src/design'), { recursive: true });
  cpSync(resolve(repo, 'static/foundation'), join(root, 'static/foundation'), { recursive: true });
  cpSync(resolve(repo, 'design.config.json'), join(root, 'design.config.json'));
  cpSync(resolve(repo, 'docusaurus.config.ts'), join(root, 'docusaurus.config.ts'));
  for (const file of hostStyles) {
    mkdirSync(join(root, file, '..'), { recursive: true });
    cpSync(resolve(repo, file), join(root, file));
  }
  if (checker) {
    mkdirSync(join(root, 'scripts'), { recursive: true });
    cpSync(checkerSource, join(root, 'scripts/check-design-contract.mjs'));
    cpSync(resolve(repo, 'scripts/check-brand.mjs'), join(root, 'scripts/check-brand.mjs'));
  }
  return root;
}

function setConfig(root, config) {
  write(root, 'design.config.json', JSON.stringify(config));
}

function runChecker(root, args = []) {
  return spawnSync(process.execPath, [join(root, 'scripts/check-design-contract.mjs'), ...args], {
    cwd: root,
    encoding: 'utf8',
  });
}

describe('checkDesignContract', () => {
  test('a clean copy verifies and returns the manifest version', () => {
    assert.equal(checkDesignContract(fixture()), manifest.version);
  });

  test('detects a tampered design file', () => {
    const root = fixture();
    write(root, 'src/design/tokens.css', 'changed');
    assert.throws(() => checkDesignContract(root), /tokens\.css: design contract drift/);
  });

  test('detects a tampered asset copy in the Docusaurus static directory', () => {
    const root = fixture();
    write(root, 'static/foundation/social/x.svg', '<svg></svg>');
    assert.throws(
      () => checkDesignContract(root),
      /static\/foundation\/social\/x\.svg: differs from src\/design\/assets\/social\/x\.svg/,
    );
  });

  test('detects an extra design file', () => {
    const root = fixture();
    write(root, 'src/design/extra.ts', 'export {};');
    assert.throws(() => checkDesignContract(root), /src\/design: files differ from the canonical file list/);
  });

  test('detects a missing design file', () => {
    const root = fixture();
    rmSync(join(root, 'src/design/tokens.css'));
    assert.throws(() => checkDesignContract(root), /src\/design: files differ from the canonical file list/);
  });

  test('detects contract.json checksums that differ from the canonical values', () => {
    const root = fixture();
    const path = 'src/design/contract.json';
    const edited = JSON.parse(read(root, path));
    edited.sha256['tokens.css'] = '0'.repeat(64);
    write(root, path, JSON.stringify(edited));
    assert.throws(() => checkDesignContract(root), /checksums differ from the embedded canonical checksums/);
  });

  test('detects a contract.json version that differs from the canonical version', () => {
    const root = fixture();
    const path = 'src/design/contract.json';
    const edited = JSON.parse(read(root, path));
    edited.version = `${manifest.version}-edited`;
    write(root, path, JSON.stringify(edited));
    assert.throws(() => checkDesignContract(root), /version differs from the embedded canonical version/);
  });

  test('detects a host stylesheet that does not import chrome.css', () => {
    const root = fixture();
    const file = join(root, hostStyles[0]);
    const kept = readFileSync(file, 'utf8').split('\n').filter(line => !line.includes('/chrome.css'));
    writeFileSync(file, kept.join('\n'));
    assert.throws(() => checkDesignContract(root), /must import chrome\.css/);
  });

  test('detects a host stylesheet that does not import tokens.css', () => {
    const root = fixture();
    const file = join(root, hostStyles[0]);
    const kept = readFileSync(file, 'utf8').split('\n').filter(line => !line.includes('/tokens.css'));
    writeFileSync(file, kept.join('\n'));
    assert.throws(() => checkDesignContract(root), /must import tokens\.css/);
  });

  test('detects chrome.css imported before tokens.css', () => {
    const root = fixture();
    const file = join(root, hostStyles[0]);
    const lines = readFileSync(file, 'utf8').split('\n');
    const tokens = lines.findIndex(line => line.includes('/tokens.css'));
    const chrome = lines.findIndex(line => line.includes('/chrome.css'));
    [lines[tokens], lines[chrome]] = [lines[chrome], lines[tokens]];
    writeFileSync(file, lines.join('\n'));
    assert.throws(() => checkDesignContract(root), /tokens\.css must be imported before chrome\.css/);
  });

  test('ignores imports inside comments and strings in a host stylesheet', () => {
    const root = fixture();
    const file = join(root, hostStyles[0]);
    const comment = "/* @import '../design/chrome.css'; */\n";
    const rule = ".decoy::after { content: \"@import '../design/chrome.css'\"; }\n";
    writeFileSync(file, comment + readFileSync(file, 'utf8') + rule);
    assert.equal(checkDesignContract(root), manifest.version);
  });

  test('rejects design imports that follow a style rule, which browsers ignore', () => {
    const root = fixture();
    const file = join(root, hostStyles[0]);
    writeFileSync(file, '.early { color: inherit; }\n' + readFileSync(file, 'utf8'));
    assert.throws(() => checkDesignContract(root), /must import tokens\.css/);
  });

  test('rejects JavaScript import syntax inside a CSS host stylesheet', () => {
    const root = fixture();
    write(root, hostStyles[0], "import '../design/tokens.css';\nimport '../design/chrome.css';\n");
    assert.throws(() => checkDesignContract(root), /must import tokens\.css/);
  });

  test('accepts design imports written as a bundler alias', () => {
    const root = fixture();
    const file = join(root, hostStyles[0]);
    const source = readFileSync(file, 'utf8').replace(/(['"])[^'"]*\/design\/(tokens|chrome)\.css\1/g, "'@/design/$2.css'");
    writeFileSync(file, source);
    assert.equal(checkDesignContract(root), manifest.version);
  });

  test('rejects a relative import of another design folder', () => {
    const root = fixture();
    const file = join(root, hostStyles[0]);
    const source = readFileSync(file, 'utf8').replace(/(['"])([^'"]*)\/design\/tokens\.css\1/, "'$2/legacy/design/tokens.css'");
    writeFileSync(file, source);
    assert.throws(() => checkDesignContract(root), /must import tokens\.css/);
  });

  test('rejects a hostStyles entry that is not a CSS file', () => {
    const root = fixture();
    write(root, 'src/theme-entry.ts', "import '../design/tokens.css';\nimport '../design/chrome.css';\n");
    const config = JSON.parse(readFileSync(join(root, 'design.config.json'), 'utf8'));
    setConfig(root, { ...config, hostStyles: ['src/theme-entry.ts'] });
    assert.throws(() => checkDesignContract(root), /hostStyles must list CSS files/);
  });

  test('ignores dotfiles such as .DS_Store under src/design', () => {
    const root = fixture();
    write(root, 'src/design/.DS_Store', 'finder metadata');
    assert.equal(checkDesignContract(root), manifest.version);
  });
});

describe('checkDesignContract with --peers', () => {
  test('peers with identical design copies, assets and checker verify', () => {
    const root = fixture({ checker: true });
    const peer = fixture({ checker: true });
    assert.equal(checkDesignContract(root, [peer]), manifest.version);
  });

  test('detects a peer whose manifest version differs', () => {
    const root = fixture({ checker: true });
    const peer = fixture({ checker: true });
    const edited = JSON.parse(read(peer, 'src/design/contract.json'));
    edited.version = `${manifest.version}-edited`;
    write(peer, 'src/design/contract.json', JSON.stringify(edited));
    assert.throws(() => checkDesignContract(root, [peer]), /design versions differ/);
  });

  test('detects a peer design file whose bytes differ', () => {
    const root = fixture({ checker: true });
    const peer = fixture({ checker: true });
    write(peer, 'src/design/tokens.css', 'changed');
    assert.throws(() => checkDesignContract(root, [peer]), /design copies differ/);
  });

  test('detects a peer asset copy that differs', () => {
    const root = fixture({ checker: true });
    const peer = fixture({ checker: true });
    write(peer, 'static/foundation/social/x.svg', '<svg></svg>');
    assert.throws(() => checkDesignContract(root, [peer]), /asset copies differ/);
  });

  test('detects a peer checker that differs', () => {
    const root = fixture({ checker: true });
    const peer = fixture({ checker: true });
    write(peer, 'scripts/check-design-contract.mjs', `${read(peer, 'scripts/check-design-contract.mjs')}\n// edited\n`);
    assert.throws(() => checkDesignContract(root, [peer]), /checker differs/);
  });
});

describe('updateDesignManifest', () => {
  test('refuses to run when design.config.json is not canonical', () => {
    const root = fixture({ checker: true });
    const manifestBefore = read(root, 'src/design/contract.json');
    const checkerBefore = read(root, 'scripts/check-design-contract.mjs');
    assert.throws(() => updateDesignManifest(root), /--update refuses to run outside the canonical repository/);
    assert.equal(read(root, 'src/design/contract.json'), manifestBefore);
    assert.equal(read(root, 'scripts/check-design-contract.mjs'), checkerBefore);
  });

  test('rewrites contract.json and the embedded checker block when canonical is true', () => {
    const root = fixture({ checker: true });
    setConfig(root, { canonical: true, hostStyles });
    write(root, 'src/design/tokens.css', 'changed');
    assert.equal(updateDesignManifest(root), manifest.version);
    const checksum = sha256(Buffer.from('changed'));
    assert.equal(JSON.parse(read(root, 'src/design/contract.json')).sha256['tokens.css'], checksum);
    assert.ok(read(root, 'scripts/check-design-contract.mjs').includes(`"tokens.css": "${checksum}"`));
  });

  test('fails when the checker has no canonical block', () => {
    const root = fixture({ checker: true });
    setConfig(root, { canonical: true, hostStyles });
    write(root, 'scripts/check-design-contract.mjs', 'export {};\n');
    assert.throws(() => updateDesignManifest(root), /canonical block not found/);
  });
});

describe('retired assets and references', () => {
  test('detects a host file that names a retired asset', () => {
    const root = fixture();
    write(root, 'static/notes.txt', 'logo: /foundation/symbol.svg\n');
    assert.throws(() => checkDesignContract(root), /retired contract asset referenced[\s\S]*static\/notes\.txt:1:/);
  });

  test('detects a retired asset still shipped under the Docusaurus static directory', () => {
    const root = fixture();
    write(root, 'static/foundation/wordmark.webp', 'old');
    assert.throws(() => checkDesignContract(root), /wordmark\.webp: retired contract asset; delete it/);
  });

  test('ignores binary files, dotfiles, node_modules, test directories and test files', () => {
    const root = fixture();
    mkdirSync(join(root, 'static/node_modules'), { recursive: true });
    mkdirSync(join(root, 'static/__tests__'), { recursive: true });
    write(root, 'static/.hidden.txt', 'foundation/symbol.svg');
    write(root, 'static/node_modules/pkg.txt', 'foundation/symbol.svg');
    write(root, 'static/__tests__/case.txt', 'foundation/symbol.svg');
    write(root, 'static/case.test.ts', 'foundation/symbol.svg');
    writeFileSync(join(root, 'static/image.bin'), Buffer.from([0, ...Buffer.from('foundation/symbol.svg')]));
    assert.equal(checkDesignContract(root), manifest.version);
  });

  test('detects a retired asset reference in a root config file', () => {
    const root = fixture();
    write(root, 'vercel.json', '{"icon": "/foundation/wordmark.webp"}');
    assert.throws(() => checkDesignContract(root), /retired contract asset referenced[\s\S]*vercel\.json:1:/);
  });

  test('detects an asset in an owned folder that the manifest does not list', () => {
    const root = fixture();
    write(root, 'static/foundation/logos/.DS_Store', 'finder metadata');
    write(root, 'static/foundation/logos/extra.png', 'x');
    assert.throws(() => checkDesignContract(root), /logos\/extra\.png: not listed in the contract manifest/);
  });
});

describe('design file helpers', () => {
  test('listDesignFiles lists every design file except the manifest', () => {
    assert.deepEqual(listDesignFiles(resolve(repo, 'src/design')), Object.keys(manifest.sha256).sort());
  });

  test('publicDirFor picks static/ for Docusaurus repositories and public/ otherwise', () => {
    const docusaurus = fixture();
    const mjs = fixture();
    write(mjs, 'docusaurus.config.mjs', 'export default {};');
    const plain = realpathSync(mkdtempSync(join(tmpdir(), 'design-contract-')));
    temporary.push(plain);

    assert.equal(publicDirFor(docusaurus), 'static');
    assert.equal(publicDirFor(mjs), 'static');
    assert.equal(publicDirFor(plain), 'public');
    assert.equal(publicAssetPath(docusaurus, 'assets/social/x.svg'), join(docusaurus, 'static/foundation/social/x.svg'));
    assert.equal(publicAssetPath(plain, 'assets/social/x.svg'), join(plain, 'public/foundation/social/x.svg'));
  });
});

describe('CLI', () => {
  test('exits 0 and prints the version when the copy verifies', () => {
    const result = runChecker(fixture({ checker: true }));
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stdout.includes(`Design contract ${manifest.version}: verified`));
  });

  test('exits 1 and prints the drift message for a tampered file', () => {
    const root = fixture({ checker: true });
    write(root, 'src/design/tokens.css', 'changed');
    const result = runChecker(root);
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes('tokens.css: design contract drift'));
  });

  test('--peers exits 0 for a matching peer and 1 for a changed peer', () => {
    const root = fixture({ checker: true });
    const peer = fixture({ checker: true });
    assert.equal(runChecker(root, ['--peers', peer]).status, 0);
    write(peer, 'src/design/tokens.css', 'changed');
    const result = runChecker(root, ['--peers', peer]);
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes('design copies differ'));
  });

  test('--update exits 1 and leaves contract.json unchanged when canonical is false', () => {
    const root = fixture({ checker: true });
    const before = read(root, 'src/design/contract.json');
    const result = runChecker(root, ['--update']);
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes('--update refuses to run outside the canonical repository'));
    assert.equal(read(root, 'src/design/contract.json'), before);
  });
});

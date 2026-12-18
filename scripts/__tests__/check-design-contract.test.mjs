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
    write(root, 'static/foundation/symbol.svg', '<svg></svg>');
    assert.throws(
      () => checkDesignContract(root),
      /static\/foundation\/symbol\.svg: differs from src\/design\/assets\/symbol\.svg/,
    );
  });

  test('detects an extra design file', () => {
    const root = fixture();
    write(root, 'src/design/extra.ts', 'export {};');
    assert.throws(() => checkDesignContract(root), /src\/design: files differ from the canonical file list/);
  });

  test('detects nested contract.json files', () => {
    const root = fixture();
    write(root, 'src/design/assets/contract.json', '{}');
    assert.ok(listDesignFiles(join(root, 'src/design')).includes('assets/contract.json'));
    assert.throws(() => checkDesignContract(root), /src\/design: files differ from the canonical file list/);
  });

  test('rejects same-basename decoy imports that do not resolve into src/design', () => {
    const root = fixture();
    write(root, 'src/css/tokens.css', '.decoy {}');
    write(root, 'src/css/chrome.css', '.decoy {}');
    write(root, hostStyles[0], "@import '../';\n@import './tokens.css';\n@import './chrome.css';\n");
    assert.throws(() => checkDesignContract(root), /must import tokens\.css/);
  });

  test('accepts alias-form imports of the design stylesheets', () => {
    const root = fixture();
    write(root, hostStyles[0], "@import '@site/src/design/tokens.css';\n@import '@site/src/design/chrome.css';\n");
    assert.equal(checkDesignContract(root), manifest.version);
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
    const decoy = "/* @import '../design/chrome.css'; */\n.decoy::after { content: \"@import '../design/chrome.css'\"; }\n";
    writeFileSync(file, decoy + readFileSync(file, 'utf8'));
    assert.equal(checkDesignContract(root), manifest.version);
  });

  test('accepts JavaScript imports of the design stylesheets', () => {
    const root = fixture();
    write(root, hostStyles[0], "import '../design/tokens.css';\nimport '../design/chrome.css';\n");
    assert.equal(checkDesignContract(root), manifest.version);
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
    write(peer, 'static/foundation/symbol.svg', '<svg></svg>');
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
    write(root, 'src/design/tokens.css', 'changed');
    const manifestBefore = read(root, 'src/design/contract.json');
    write(root, 'scripts/check-design-contract.mjs', 'export {};\n');
    assert.throws(() => updateDesignManifest(root), /canonical block not found/);
    assert.equal(read(root, 'src/design/contract.json'), manifestBefore);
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
    for (const extension of ['mts', 'cts']) {
      const typed = fixture();
      rmSync(join(typed, 'docusaurus.config.ts'));
      write(typed, `docusaurus.config.${extension}`, 'export default {};');
      assert.equal(publicDirFor(typed), 'static');
    }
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

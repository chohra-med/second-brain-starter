import assert from 'node:assert/strict';
import { execFile as execFileCallback } from 'node:child_process';
import { lstat, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { planConnect } from '../lib/connect.mjs';
import { applyInstall, planInstall } from '../lib/installer.mjs';
import { sourceRoot } from './helpers/consumer-cli.mjs';

const execFile = promisify(execFileCallback);
const read = (relative) => readFile(path.join(sourceRoot, relative), 'utf8');

// ---------------------------------------------------------------------------
// (i) every command a document names exists in the CLI. The allowed set is read from the argument module, which
// the bin imports, and each one must also appear in the printed help.
// ---------------------------------------------------------------------------

const COMMAND_PATTERN = /\bsecond-brain(?:\.mjs)?\s+([a-z][a-z-]*)/g;
const COMMAND_DOCUMENTS = ['README.md', 'ONBOARDING.md', 'UPGRADING.md', 'docs/install-and-recovery.md', 'docs/verify-update-rollback.md', 'docs/connect-a-repository.md', 'docs/first-loop-and-projects.md', 'docs/free-and-builder-ai-os.md'];

function exposedCommands(argumentsSource) {
  const declared = argumentsSource.match(/COMMANDS = new Set\(\[([^\]]*)\]\)/);
  assert.ok(declared, 'the argument module declares its commands in one Set literal');
  return declared[1].split(',').map((item) => item.trim().replace(/['"]/g, '')).filter(Boolean);
}

function namedCommands(text) {
  return [...text.matchAll(COMMAND_PATTERN)].map((match) => match[1]);
}

// The check itself, as a function, so the positive control runs the real check on a planted document.
function commandProblems(document, text, exposed) {
  return namedCommands(text).filter((command) => !exposed.has(command)).map((command) => `${document} names a command the CLI does not expose: ${command}`);
}

// Flags the documents name must exist in the argument module. --force is named on purpose, to say it does not exist in V1.
// --version is Node's own flag (`node --version`, UPGRADING's Node check), not this CLI's.
const DELIBERATELY_ABSENT_FLAGS = ['--force', '--version'];
const FLAG_PATTERN = /(?<![\w-])--[a-z][a-z-]*/g;

function flagProblems(document, text, flags) {
  return [...new Set(text.match(FLAG_PATTERN) ?? [])].filter((flag) => !flags.has(flag) && !DELIBERATELY_ABSENT_FLAGS.includes(flag)).map((flag) => `${document} names a flag the CLI does not accept: ${flag}`);
}

test('every command and flag named in README, ONBOARDING, UPGRADING and docs/ exists in the CLI', async () => {
  const exposed = new Set(exposedCommands(await read('lib/cli-arguments.mjs')));
  const flags = new Set([...(await read('lib/cli-arguments.mjs')).matchAll(/'(--[a-z-]+)'/g)].map((match) => match[1]));
  const printed = await execFile(process.execPath, [path.join(sourceRoot, 'bin', 'second-brain.mjs'), '--help'], { cwd: sourceRoot, windowsHide: true });
  for (const command of exposed) {
    assert.match(printed.stdout, new RegExp(`second-brain ${command} `), `the help prints the ${command} usage`);
  }
  let named = 0;
  const problems = [];
  for (const document of COMMAND_DOCUMENTS) {
    const text = await read(document);
    named += namedCommands(text).length;
    problems.push(...commandProblems(document, text, exposed), ...flagProblems(document, text, flags));
  }
  assert.ok(named >= 10, `the scan found the command mentions (${named}), so the check is not a no-op`);
  assert.deepEqual(problems, []);
});

test('the command and flag checks fire on a planted document (positive control)', () => {
  const exposed = new Set(exposedCommands('export const COMMANDS = new Set([\'init\', \'connect\']);'));
  const flags = new Set(['--target', '--apply']);
  const planted = 'Run `node ./bin/second-brain.mjs frobnicate --target /absolute/path --bogus-flag x`.';
  assert.deepEqual(commandProblems('PLANTED.md', planted, exposed), ['PLANTED.md names a command the CLI does not expose: frobnicate']);
  assert.deepEqual(flagProblems('PLANTED.md', planted, flags), ['PLANTED.md names a flag the CLI does not accept: --bogus-flag']);
  assert.deepEqual(flagProblems('PLANTED.md', 'See --force.', flags), [], 'a deliberately absent flag is not reported');
});

// T07-6: every line prefix verify can print is in the README table. The prefixes are read from the code.
function verifyPrefixes(binSource, installerSource) {
  const verifyBody = installerSource.slice(installerSource.indexOf('export async function verifyInstall'));
  const fromEntries = [...verifyBody.slice(0, verifyBody.indexOf('\n}\n')).matchAll(/status = '([A-Z_]+)'/g)].map((match) => match[1]);
  const fromIssues = [...verifyBody.slice(0, verifyBody.indexOf('\n}\n')).matchAll(/code: '([A-Z_]+)'/g)].map((match) => match[1]);
  const fromCli = [...binSource.matchAll(/output\.write\(`([A-Z]+)\\t/g)].map((match) => match[1]);
  return new Set([...fromEntries, ...fromIssues, ...fromCli, 'Connections', 'Verification']);
}

function tablePrefixes(readme) {
  return new Set([...readme.matchAll(/^\| `([^`]+)` \|/gm)].map((match) => match[1].replace(/ .*$/, '').replace(/:$/, '')));
}

test('every line prefix verify can print has a row in the README verify table (T07-6)', async () => {
  const prefixes = verifyPrefixes(await read('bin/second-brain.mjs'), await read('lib/installer.mjs'));
  // The verify table moved from README.md to docs/verify-update-rollback.md (S-D commit 2); the assertion is unchanged.
  const documented = tablePrefixes(await read('docs/verify-update-rollback.md'));
  const missing = [...prefixes].filter((prefix) => !documented.has(prefix));
  assert.ok(prefixes.size >= 10, `the scan found the prefixes (${prefixes.size}), so the check is not a no-op`);
  assert.deepEqual(missing, [], 'verify prints a prefix the README table does not name');
});

test('the verify prefix check fires when verify gains a prefix the table lacks (positive control)', () => {
  const planted = verifyPrefixes('output.write(`NEWPREFIX\\t${x}`);', '');
  assert.ok(planted.has('NEWPREFIX'));
  assert.ok(!tablePrefixes('| `VERIFIED` | ok |').has('NEWPREFIX'));
});

// ---------------------------------------------------------------------------
// (ii) the version is the same in every carrier.
// ---------------------------------------------------------------------------

function versionCarriers({ version, packageVersion, templateVersion, helpFirstLine, readme, changelog, upgrading }) {
  const bare = version.slice(1);
  const problems = [];
  if (!/^v\d+\.\d+\.\d+$/.test(version)) problems.push(`VERSION is not vX.Y.Z: ${version}`);
  if (packageVersion !== bare) problems.push(`package.json says ${packageVersion}`);
  if (templateVersion !== bare) problems.push(`template-manifest.json says ${templateVersion}`);
  if (helpFirstLine !== `Second Brain Starter ${bare}`) problems.push(`the CLI help says ${helpFirstLine}`);
  if (!readme.includes(`identifies these source bytes as \`${version}\``)) problems.push('README.md does not name the same version');
  const changelogHeading = changelog.match(/^## (v\d+\.\d+\.\d+)\b/m)?.[1];
  if (changelogHeading !== version) problems.push(`the first CHANGELOG heading is ${changelogHeading}`);
  const upgradingHeading = upgrading.match(/^## Upgrading to (v\d+\.\d+\.\d+)$/m)?.[1];
  if (upgradingHeading !== version) problems.push(`the first UPGRADING section is ${upgradingHeading}`);
  return problems;
}

test('the version is the same in every carrier: VERSION, package.json, the manifest, the CLI help, README, CHANGELOG and UPGRADING', async () => {
  const printed = await execFile(process.execPath, [path.join(sourceRoot, 'bin', 'second-brain.mjs'), '--help'], { cwd: sourceRoot, windowsHide: true });
  const problems = versionCarriers({
    version: (await read('VERSION')).trim(),
    packageVersion: JSON.parse(await read('package.json')).version,
    templateVersion: JSON.parse(await read('template-manifest.json')).metadata.templateVersion,
    helpFirstLine: printed.stdout.split(/\r?\n/)[0],
    readme: await read('README.md'),
    changelog: await read('CHANGELOG.md'),
    upgrading: await read('UPGRADING.md'),
  });
  assert.deepEqual(problems, []);
});

test('the version check fires when one carrier disagrees (positive control)', async () => {
  const base = {
    version: 'v1.4.0',
    packageVersion: '1.4.0',
    templateVersion: '1.4.0',
    helpFirstLine: 'Second Brain Starter 1.4.0',
    readme: 'identifies these source bytes as `v1.4.0`',
    changelog: '## v1.4.0 (2026-10-13)\n',
    upgrading: '## Upgrading to v1.4.0\n',
  };
  assert.deepEqual(versionCarriers(base), []);
  assert.notDeepEqual(versionCarriers({ ...base, packageVersion: '1.3.0' }), []);
  assert.notDeepEqual(versionCarriers({ ...base, templateVersion: '1.3.0' }), []);
  assert.notDeepEqual(versionCarriers({ ...base, helpFirstLine: 'Second Brain Starter 1.3.0' }), []);
  assert.notDeepEqual(versionCarriers({ ...base, changelog: '## Unreleased\n' }), []);
  assert.notDeepEqual(versionCarriers({ ...base, upgrading: '## Upgrading to v1.3.0\n' }), []);
});

// ---------------------------------------------------------------------------
// (iii) every relative link in the changed documents resolves to a file, and every in-page anchor resolves to a heading.
// ---------------------------------------------------------------------------

const LINKED_DOCUMENTS = ['README.md', 'ONBOARDING.md', 'PRIVACY.md', 'CONTRIBUTING.md', 'UPGRADING.md', 'CHANGELOG.md', 'ATTRIBUTION.md', 'AGENTS.md', 'docs/install-and-recovery.md', 'docs/verify-update-rollback.md', 'docs/connect-a-repository.md', 'docs/first-loop-and-projects.md', 'docs/free-and-builder-ai-os.md', 'docs/contribute.md', 'docs/review-a-pr.md'];

// GitHub's heading slug: lower case, punctuation removed, spaces become hyphens.
function slug(heading) {
  return heading.trim().toLowerCase().replace(/[^\p{L}\p{N}\- _]/gu, '').replace(/ /g, '-');
}

function headingSlugs(text) {
  return new Set([...text.matchAll(/^#{1,6}\s+(.+?)\s*$/gm)].map((match) => slug(match[1])));
}

function linksIn(text) {
  return [...text.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)].map((match) => match[1]).filter((target) => !/^[a-z][a-z0-9+.-]*:/i.test(target));
}

async function brokenLinks(document, text) {
  const broken = [];
  const folder = path.dirname(path.join(sourceRoot, document));
  for (const target of linksIn(text)) {
    const [file, anchor] = target.split('#');
    const resolved = file ? path.resolve(folder, decodeURI(file)) : path.join(sourceRoot, document);
    const stat = await lstat(resolved).catch(() => null);
    if (!stat) {
      broken.push(`${document} -> ${target}: no such file`);
      continue;
    }
    if (anchor !== undefined && anchor !== '' && resolved.endsWith('.md')) {
      const slugs = headingSlugs(await readFile(resolved, 'utf8'));
      if (!slugs.has(anchor)) broken.push(`${document} -> ${target}: no heading with that anchor`);
    }
  }
  return broken;
}

test('every relative link and in-page anchor in the changed documents resolves', async () => {
  const broken = [];
  let checked = 0;
  for (const document of LINKED_DOCUMENTS) {
    const text = await read(document);
    checked += linksIn(text).length;
    broken.push(...(await brokenLinks(document, text)));
  }
  assert.ok(checked > 40, `the scan found the links (${checked}), so the check is not a no-op`);
  assert.deepEqual(broken, []);
});

test('the link check fires on a planted missing file and a planted missing anchor (positive control)', async () => {
  const text = '[gone](NO-SUCH-FILE.md) and [nowhere](README.md#no-such-heading)';
  const broken = await brokenLinks('README.md', text);
  assert.equal(broken.length, 2, broken.join('\n'));
});

// ---------------------------------------------------------------------------
// (iv) PRIVACY.md states the amended connection-record fact and no longer states the false one.
// ---------------------------------------------------------------------------

const PRIVACY_AMENDED = [
  'Connection records, connect receipts and connect pending records also hold the absolute path of the workspace and of each repository you explicitly connected with `connect`',
  'The remote is the `origin` URL with credentials, query and fragment removed',
  'the rule-file names found',
  'It never lists or reads the contents of a sibling or parent folder, or of another repository',
  'reads the `origin` URL from it',
  'It never prints or stores those bytes',
];
const PRIVACY_FALSE = 'should not contain home paths';

function privacyProblems(text) {
  const problems = PRIVACY_AMENDED.filter((sentence) => !text.includes(sentence)).map((sentence) => `missing: ${sentence}`);
  if (text.includes(PRIVACY_FALSE)) problems.push(`still states: ${PRIVACY_FALSE}`);
  return problems;
}

test('PRIVACY.md contains the amended connection-record and repository-read statements and no longer the false home-path statement', async () => {
  assert.deepEqual(privacyProblems(await read('PRIVACY.md')), []);
});

test('the PRIVACY check fires when the amendment is removed or the false statement comes back (positive control)', async () => {
  const amended = await read('PRIVACY.md');
  assert.ok(privacyProblems(amended.replace(PRIVACY_AMENDED[0], 'omitted')).length > 0);
  assert.ok(privacyProblems(`${amended}\nRecords ${PRIVACY_FALSE}.\n`).length > 0);
});

// PRIVACY.md says which shipped scripts can reach an outside address. The list is read from the files, so a new script
// that does is not left out and the sentence cannot go back to naming one script only.
const NETWORK_CODE = /urlopen\(|[^a-zA-Z.]fetch\(|astral\.sh|\bcurl\b|yt-dlp|yt_dlp|ls-remote|https?\.request/;
async function networkScripts(root) {
  const { readdir } = await import('node:fs/promises');
  const found = [];
  for (const entry of await readdir(root, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile() || !/\.(?:py|mjs|cjs|js|sh)$/.test(entry.name)) continue;
    const file = path.join(entry.parentPath, entry.name);
    if (NETWORK_CODE.test(await readFile(file, 'utf8'))) found.push(entry.name);
  }
  return found.sort();
}

test('PRIVACY.md names every shipped script that can reach an outside address, and no longer says skill-sync is the only one', async () => {
  const privacy = await read('PRIVACY.md');
  const scripts = await networkScripts(path.join(sourceRoot, 'template'));
  assert.ok(scripts.includes('sync.mjs') && scripts.includes('gemini.py'), `the walker finds the known scripts: ${scripts.join(', ')}`);
  const sentence = privacy.split('\n').find((line) => line.includes('can reach an outside address')) ?? '';
  assert.notEqual(sentence, '', 'PRIVACY.md has the outside-address sentence');
  assert.doesNotMatch(sentence, /The one shipped script/);
  const unnamed = [...new Set(scripts)].filter((name) => !sentence.includes(name === 'sync.mjs' ? 'skill-sync' : `\`${name}\``));
  assert.deepEqual(unnamed, [], 'every script that reaches an address is named in that sentence');
});

// T07-8 and N1: the remote rules, through the real loader. Git writes a URL with '#' in quotes, which the loader does not
// read, so it is `unknown`. A hand-written unquoted URL is parsed, and credentials and query are stripped.
test('the remote rules hold through the real loader: a git-written URL with a fragment is unknown, an unquoted one is stripped, a non-regular .git/config is refused (N1, T07-8)', async (t) => {
  const { mkdtemp, mkdir, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { execFileSync } = await import('node:child_process');
  const { readRemote } = await import('../lib/connect.mjs');
  const root = await mkdtemp(path.join(tmpdir(), 'sb-remote-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const repo = path.join(root, 'git-written');
  await mkdir(repo);
  execFileSync('git', ['init', '-q', repo]);
  execFileSync('git', ['-C', repo, 'remote', 'add', 'origin', 'https://u:p@example.com/acme/app.git#frag']);
  assert.match(await readFile(path.join(repo, '.git', 'config'), 'utf8'), /url = "https:\/\/u:p@example\.com\/acme\/app\.git#frag"/, 'git quotes the URL');
  assert.equal(await readRemote({ repoReal: repo }), 'unknown');
  const hand = path.join(root, 'hand-written');
  await mkdir(path.join(hand, '.git'), { recursive: true });
  await writeFile(path.join(hand, '.git', 'config'), '[remote "origin"]\n\turl = https://u:p@example.com/acme/app.git?x=1#frag\n');
  assert.equal(await readRemote({ repoReal: hand }), 'https://example.com/acme/app.git');
  const dir = path.join(root, 'dir-config');
  await mkdir(path.join(dir, '.git', 'config'), { recursive: true });
  await assert.rejects(readRemote({ repoReal: dir }), (error) => error.code === 'NON_REGULAR_FILE');
});

test('N1 planted input: the false fragment sentence is gone from PRIVACY.md, and the check fires when it is planted (positive control)', async () => {
  const OLD = 'A remote with a fragment is one case: git quotes that URL in `.git/config`, so it is recorded as `unknown`.';
  const falseSentenceIn = (text) => text.includes(OLD);
  const current = await read('PRIVACY.md');
  assert.equal(falseSentenceIn(current), false, 'the sentence is not in the file');
  // The control plants the old sentence into the current text. It needs no git history, so a shallow CI checkout runs it too.
  assert.equal(falseSentenceIn(`${current}\n${OLD}\n`), true, 'positive control: the check fires on the planted sentence');
});

// The starter's product code (lib and bin) starts no process and opens no network connection. Documents rely on this:
// "the vendored shell scripts are never executed" and "sends nothing anywhere". The scan reads every shipped source file.
const PROCESS_OR_NETWORK = /(?:from|import\(|require\()\s*['"](?:node:)?(child_process|net|http|https|dgram|tls|dns)['"]|\bfetch\(|\bexecFile\b|\bspawn\(|\bexec\(/;

async function sourceFiles(directory) {
  const { readdir } = await import('node:fs/promises');
  const found = [];
  for (const entry of await readdir(path.join(sourceRoot, directory), { withFileTypes: true })) {
    if (entry.isFile() && /\.mjs$/.test(entry.name)) found.push(path.join(directory, entry.name));
  }
  return found;
}

test('no code in lib or bin starts a process or opens a network connection (the vendored scripts are never executed)', async () => {
  const offenders = [];
  let scanned = 0;
  for (const file of [...(await sourceFiles('lib')), ...(await sourceFiles('bin'))]) {
    scanned += 1;
    const text = await read(file);
    if (PROCESS_OR_NETWORK.test(text)) offenders.push(file);
  }
  assert.ok(scanned >= 4, `the scan read the shipped source files (${scanned}), so the check is not a no-op`);
  assert.deepEqual(offenders, []);
});

test('the process and network scan fires on a planted import (positive control)', () => {
  assert.ok(PROCESS_OR_NETWORK.test("import { spawn } from 'node:child_process';"));
  assert.ok(PROCESS_OR_NETWORK.test("import http from 'node:http';"));
  assert.ok(PROCESS_OR_NETWORK.test('await fetch(url);'));
  assert.equal(PROCESS_OR_NETWORK.test("import { readFile } from 'node:fs/promises';"), false);
});

// ---------------------------------------------------------------------------
// (v) README "Start" step 1 names cloning first, and the Releases ZIP is not presented before it.
// ---------------------------------------------------------------------------

function startRouteProblems(readme) {
  const start = readme.indexOf('## Start\n');
  if (start === -1) return ['README.md has no "Start" section'];
  const step = readme.slice(start).match(/^1\. .*$/m)?.[0] ?? '';
  const cloneAt = step.search(/\bclone\b/i);
  const zipAt = step.search(/\bZIP\b/);
  const problems = [];
  if (cloneAt === -1) problems.push('step 1 does not name cloning');
  if (zipAt !== -1 && (cloneAt === -1 || zipAt < cloneAt)) problems.push('step 1 presents the Releases ZIP before cloning');
  return problems;
}

test('README "Start" step 1 names cloning first and does not present the Releases ZIP as the first route', async () => {
  assert.deepEqual(startRouteProblems(await read('README.md')), []);
});

test('the start-route check fires on the 250cfe5 wording, which offers the ZIP first (positive control)', async () => {
  const OLD_STEP = '1. Get a source copy: download and extract a ZIP from [Releases](https://github.com/chohra-med/second-brain-starter/releases), or clone the [repository](https://github.com/chohra-med/second-brain-starter).';
  const current = await read('README.md');
  assert.deepEqual(startRouteProblems(current), [], 'the branch wording passes');
  const planted = current.replace(/^1\. Get a source copy:.*$/m, OLD_STEP);
  assert.notEqual(planted, current, 'the planted step replaced the branch step');
  assert.deepEqual(startRouteProblems(planted), ['step 1 presents the Releases ZIP before cloning']);
});

// ---------------------------------------------------------------------------
// (vi) PRIVACY.md and SECURITY.md name `node --test` as the way to run the package scan, and each scan test title they
// quote is a real title in test/vendor.test.mjs (matched with its closing quote, so a truncated title does not pass).
// ---------------------------------------------------------------------------

const SCAN_DOCUMENTS = ['PRIVACY.md', 'SECURITY.md'];
const SCAN_TITLE = /`(the real source root[^`]*)`/g;
const SCAN_COMMAND = /`node --test`[^.]*scan|scan[^.]*`node --test`/;

function scanDocumentProblems(document, text, vendorTest) {
  const problems = [];
  if (!SCAN_COMMAND.test(text)) problems.push(`${document} does not name node --test as the way to run the scan`);
  for (const [, title] of text.matchAll(SCAN_TITLE)) {
    if (!vendorTest.includes(`test('${title}'`)) problems.push(`${document} quotes a test title that test/vendor.test.mjs does not carry: ${title}`);
  }
  return problems;
}

test('PRIVACY.md and SECURITY.md name node --test for the package scan, and the quoted scan test title exists verbatim in test/vendor.test.mjs', async () => {
  const vendorTest = await read('test/vendor.test.mjs');
  const quoted = [];
  const problems = [];
  for (const document of SCAN_DOCUMENTS) {
    const text = await read(document);
    quoted.push(...[...text.matchAll(SCAN_TITLE)].map((match) => match[1]));
    problems.push(...scanDocumentProblems(document, text, vendorTest));
  }
  assert.ok(quoted.length >= 1, `a scan test title is quoted (${quoted.length}), so the check is not a no-op`);
  assert.deepEqual(problems, []);
});

test('the scan-document check fires on a truncated quoted title and on a missing node --test sentence (positive control)', async () => {
  const vendorTest = await read('test/vendor.test.mjs');
  const full = 'the real source root, vendored bytes included, passes the package scanner against FILE-ALLOWLIST.txt';
  const truncated = 'the real source root, vendored bytes included, passes the package scanner';
  assert.deepEqual(scanDocumentProblems('PLANTED.md', `Run \`node --test\` to scan, then \`${full}\`.`, vendorTest), []);
  assert.equal(scanDocumentProblems('PLANTED.md', `Run \`node --test\` to scan, then \`${truncated}\`.`, vendorTest).length, 1);
  assert.equal(scanDocumentProblems('PLANTED.md', 'Run the scan some other way.', vendorTest).length, 1);
});

// ---------------------------------------------------------------------------
// (v) PRIVACY.md's harness counts are the counts the connect planner produces for a fresh repository.
// ---------------------------------------------------------------------------

const PRIVACY_HARNESS_COUNT = /up to (\d+) harness files and (\d+) folders/;

// The repository writes the planner's CREATE entries and CREATE folders. The workspace writes are not counted.
async function freshRepositoryCreates(t) {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'sb-privacy-counts-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const manifestBytes = await readFile(path.join(sourceRoot, 'template-manifest.json'));
  const manifest = JSON.parse(manifestBytes.toString('utf8'));
  const hub = path.join(root, 'hub');
  const repo = path.join(root, 'fresh-repo');
  await mkdir(hub);
  await mkdir(path.join(repo, '.git'), { recursive: true });
  await writeFile(path.join(repo, '.git', 'config'), '[core]\n\trepositoryformatversion = 0\n');
  const installPlan = await planInstall({ manifest, manifestBytes, sourceRoot, targetPath: hub });
  await applyInstall({ manifest, manifestBytes, sourceRoot, targetPath: hub, approvedDigest: installPlan.digest });
  const plan = await planConnect({ manifest, manifestBytes, sourceRoot, targetPath: hub, repoPath: repo, name: 'fresh-repo' });
  const files = plan.entries.filter((entry) => entry.root === 'repo' && entry.kind === 'file' && entry.status === 'CREATE');
  const folders = plan.directories.filter((item) => item.root === 'repo' && item.status === 'CREATE');
  return { files: files.map((entry) => entry.destination), folders: folders.map((item) => item.destination) };
}

function harnessCountProblems(text, creates) {
  const match = text.match(PRIVACY_HARNESS_COUNT);
  if (!match) return ['PRIVACY.md has no "up to N harness files and M folders" sentence'];
  const problems = [];
  if (Number(match[1]) !== creates.files.length) problems.push(`PRIVACY.md says ${match[1]} harness files; the planner creates ${creates.files.length}`);
  if (Number(match[2]) !== creates.folders.length) problems.push(`PRIVACY.md says ${match[2]} folders; the planner creates ${creates.folders.length}`);
  return problems;
}

test('PRIVACY.md states the harness file and folder counts the connect planner creates in a fresh repository', async (t) => {
  const creates = await freshRepositoryCreates(t);
  assert.ok(creates.files.length > 0 && creates.folders.length > 0, 'the planner found a set to count');
  assert.deepEqual(harnessCountProblems(await read('PRIVACY.md'), creates), []);
});

test('the harness count check fires on a planted wrong number and passes on the planner numbers (positive control)', async (t) => {
  const creates = await freshRepositoryCreates(t);
  const wrongFiles = `up to ${creates.files.length - 1} harness files and ${creates.folders.length} folders`;
  const wrongFolders = `up to ${creates.files.length} harness files and ${creates.folders.length + 1} folders`;
  assert.ok(harnessCountProblems(wrongFiles, creates).length > 0);
  assert.ok(harnessCountProblems(wrongFolders, creates).length > 0);
  assert.deepEqual(harnessCountProblems(`up to ${creates.files.length} harness files and ${creates.folders.length} folders`, creates), []);
});

test('a fresh install has a first-run path to Brand.md: First use offers the template and Home names the file', async () => {
  const firstUse = await readFile(path.join(sourceRoot, 'template/03-Resources/Procedures/first-use.md'), 'utf8');
  const step = firstUse.match(/^## 2b\. Brand file[^\n]*\n([\s\S]*?)^## 3\./m)?.[1] ?? '';
  for (const required of ['`00-Meta/Brand.md`', '`writing-check` skill folder', 'exact plan', 'approval']) {
    assert.ok(step.includes(required), `first-use.md step 2b is missing: ${required}`);
  }
  const home = await readFile(path.join(sourceRoot, 'template/Home.md'), 'utf8');
  assert.match(home, /^- Your brand: `00-Meta\/Brand\.md`/m, 'Home.md does not name the brand file');
  await readFile(path.join(sourceRoot, 'template/shared-skills/writing-check/assets/Brand.md'), 'utf8');
});

test('the Codex bullet says the starter skills pass the default listing budget and what to do, and names the command-family route', async () => {
  const docs = await read('docs/other-agent-tools.md');
  const codex = docs.match(/^- \*\*Codex\.\*\*[\s\S]*?(?=^- \*\*|^## )/m)?.[0] ?? '';
  for (const required of ['8,000', 'already go past', 'raise the budget right after install', 'P9 REVIEW']) {
    assert.ok(codex.includes(required), `the Codex bullet is missing: ${required}`);
  }
  for (const required of ['saves an approval as the exact command', 'one small script', 'lists its allowed subcommands', 'keep a `not_match` line', 'never change anything outside the machine', 'matches every command that starts with the listed words', 'whose listed subcommands only read', '--print-user-config codex']) {
    assert.ok(codex.includes(required), `the Codex bullet is missing the command-family route: ${required}`);
  }
});

test('the skill-sync text says where the drift item appears and what it skips', async () => {
  const text = await read('template/shared-skills/skill-sync/SKILL.md');
  for (const required of ['adapter-description-drift', 'appears under Need your review', 'in quotes or over several lines is not compared']) {
    assert.ok(text.includes(required), `the skill-sync text is missing: ${required}`);
  }
});

test('the working agreement template offers the named-go and bug-layer examples', async () => {
  const text = await read('template/00-Meta/Working-Agreement.md');
  for (const required of ['changes only when I name the change', 'label each observation as screen, client state or server', 'Never ask me to turn on a browser or extension security setting']) {
    assert.ok(text.includes(required), `the working agreement template is missing: ${required}`);
  }
});

#!/usr/bin/env node
/**
 * Repository Privacy & Security Gate
 * Scans working tree files and reachable git history metadata for secrets,
 * private email addresses, and local developer paths.
 *
 * Usage:
 *   node scripts/privacy-check.mjs
 *   node scripts/privacy-check.mjs --self-test
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const IGNORED_DIRS = new Set(['.git', 'node_modules', '.vercel']);
const ALLOWED_EMAIL_SUFFIXES = ['@users.noreply.github.com', '@example.com', '@example.org'];

const RULES = [
  {
    id: 'local-path',
    pattern: /(?:\/Users\/[A-Za-z0-9._-]+|\/home\/[A-Za-z0-9._-]+|[A-Za-z]:\\Users\\[A-Za-z0-9._-]+)/g,
    message: 'Local account path detected',
  },
  {
    id: 'secret-token',
    pattern: /\b(?:ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[0-9A-Za-z_-]{30,}|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b/g,
    message: 'Potential secret token detected',
  },
  {
    id: 'private-key',
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g,
    message: 'Private key material detected',
  },
  {
    id: 'private-email',
    pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
    message: 'Non-approved email address detected',
    filter: (match) => {
      const lower = match.toLowerCase();
      return !ALLOWED_EMAIL_SUFFIXES.some((suffix) => lower.endsWith(suffix));
    },
  },
];

export function scanText(content, sourceLabel) {
  const findings = [];
  for (const rule of RULES) {
    rule.pattern.lastIndex = 0;
    let m;
    while ((m = rule.pattern.exec(content)) !== null) {
      const value = m[0];
      if (rule.filter && !rule.filter(value)) continue;
      findings.push({
        source: sourceLabel,
        rule: rule.id,
        message: rule.message,
      });
    }
  }
  return findings;
}

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function scanWorkingTree() {
  const findings = [];
  const files = walkFiles(ROOT);
  for (const file of files) {
    const rel = path.relative(ROOT, file);
    const stat = fs.statSync(file);
    if (stat.size > 2 * 1024 * 1024) {
      findings.push({ source: rel, rule: 'large-file', message: 'File exceeds 2 MB limit' });
      continue;
    }
    const buf = fs.readFileSync(file);
    if (buf.includes(0)) continue; // skip binary files cleanly
    const text = buf.toString('utf8');
    findings.push(...scanText(text, rel));
  }
  return { fileCount: files.length, findings };
}

function scanGitHistory() {
  if (!fs.existsSync(path.join(ROOT, '.git'))) {
    return { checked: false, commitCount: 0, findings: [] };
  }

  let logOut = '';
  try {
    logOut = execFileSync(
      'git',
      ['log', '--all', '--format=%ae%n%ce%n%s%n%b'],
      { cwd: ROOT, encoding: 'utf8' }
    );
  } catch {
    return { checked: false, commitCount: 0, findings: [] };
  }

  let commitCount = 0;
  try {
    const cnt = execFileSync('git', ['rev-list', '--all', '--count'], { cwd: ROOT, encoding: 'utf8' });
    commitCount = Number(cnt.trim()) || 0;
  } catch {
    commitCount = 0;
  }

  let tagOut = '';
  let tagCount = 0;
  try {
    tagOut = execFileSync(
      'git',
      ['for-each-ref', 'refs/tags', '--format=%(taggeremail)%0a%(subject)%0a%(body)'],
      { cwd: ROOT, encoding: 'utf8' }
    );
    const tagList = execFileSync('git', ['tag', '-l'], { cwd: ROOT, encoding: 'utf8' }).trim();
    tagCount = tagList ? tagList.split('\n').length : 0;
  } catch {
    tagOut = '';
    tagCount = 0;
  }

  const findings = [
    ...scanText(logOut, 'git-history-metadata'),
    ...scanText(tagOut, 'git-tag-metadata'),
  ];
  return { checked: true, commitCount, tagCount, findings };
}

function runSelfTest() {
  const fakePath = ['/', 'Users', '/', 'canaryuser', '/project'].join('');
  const fakeEmail = ['canary', '@', 'gmail', '.com'].join('');
  const fakeToken = ['ghp', '_', 'A'.repeat(28)].join('');
  const safeEmail = ['12345+canary', '@users.noreply.github.com'].join('');

  const r1 = scanText(fakePath, 'canary-path');
  const r2 = scanText(fakeEmail, 'canary-email');
  const r3 = scanText(fakeToken, 'canary-token');
  const r4 = scanText(safeEmail, 'canary-safe');

  if (r1.length === 0 || r2.length === 0 || r3.length === 0 || r4.length !== 0) {
    console.error('PRIVACY SELF-TEST FAILED');
    process.exit(1);
  }
  console.log('PRIVACY SELF-TEST PASS (3/3 canaries caught, 0 false positives)');
}

if (process.argv.includes('--self-test')) {
  runSelfTest();
  process.exit(0);
}

const tree = scanWorkingTree();
const git = scanGitHistory();
const totalFindings = [...tree.findings, ...git.findings];

console.log(`Scanned files: ${tree.fileCount}`);
console.log(
  `Git history checked: ${git.checked ? `yes (${git.commitCount} commits, ${git.tagCount} tags)` : 'not initialized'}`
);
console.log(`Total findings: ${totalFindings.length}`);

if (totalFindings.length > 0) {
  for (const f of totalFindings) {
    console.error(`[FAIL] ${f.rule} in ${f.source}: ${f.message}`);
  }
  process.exit(1);
}

console.log('PRIVACY CHECK PASS');

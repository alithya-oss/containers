#!/usr/bin/env node
// =============================================================================
// check-renovate-coverage.js
// -----------------------------------------------------------------------------
// Guards the regex custom managers in renovate.json against silent misses.
//
// Every `# renovate: datasource=... depName=...` comment in an image Dockerfile
// is a promise that the ARG on the next line gets update PRs. A comment the
// custom managers do not match keeps that promise only on paper: Renovate skips
// it without a warning, and the pin rots. That is how `GLAB_VERSION`,
// `KIROCREW_BASE_TAG`, `DEBIAN_TAG` and the five pip `*_SPEC` args sat
// unmanaged.
//
// This script re-reads the managers out of renovate.json (no second copy of the
// patterns to keep in step), applies them to every images/*/Dockerfile, and
// fails when an annotated ARG is matched by no manager, when a match captures
// no datasource / depName / currentValue, or when a `key=value` written in the
// comment is dropped by the pattern — which is what happens to a field written
// in an order the pattern does not expect.
//
// Usage:
//   node scripts/ci/check-renovate-coverage.js
// =============================================================================
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const IMAGES_DIR = 'images';
const CONFIG_FILE = 'renovate.json';

// An annotated pin: a `# renovate:` comment immediately followed by an ARG.
const ANNOTATION =
  /^[ \t]*#[ \t]*renovate:([^\n]*)\n[ \t]*ARG[ \t]+([A-Za-z0-9_]+)=/gm;

function readManagers() {
  const config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  const managers = (config.customManagers || []).filter(
    (manager) => manager.customType === 'regex',
  );
  if (managers.length === 0) {
    throw new Error(`${CONFIG_FILE} declares no regex customManagers`);
  }
  return managers.map((manager) => ({
    description: manager.description || '(no description)',
    patterns: (manager.matchStrings || []).map(
      (matchString) => new RegExp(matchString, 'g'),
    ),
  }));
}

function listDockerfiles() {
  return fs
    .readdirSync(IMAGES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(IMAGES_DIR, entry.name, 'Dockerfile'))
    .filter((file) => fs.existsSync(file))
    .sort();
}

// Which ARG names a manager matches in this file, and what it captured.
function matchedArgs(patterns, text) {
  const found = new Map();
  for (const pattern of patterns) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(text)) !== null) {
      const name = /ARG[ \t]+([A-Za-z0-9_]+)=/.exec(match[0]);
      if (name) {
        found.set(name[1], match.groups || {});
      }
      // A zero-length match would loop forever.
      if (match.index === pattern.lastIndex) {
        pattern.lastIndex += 1;
      }
    }
  }
  return found;
}

const managers = readManagers();
const problems = [];
let annotatedTotal = 0;

for (const file of listDockerfiles()) {
  const text = fs.readFileSync(file, 'utf8');

  const annotated = [];
  ANNOTATION.lastIndex = 0;
  let match;
  while ((match = ANNOTATION.exec(text)) !== null) {
    // `datasource=docker depName=debian versioning=loose` -> a field map.
    const fields = {};
    for (const pair of match[1].trim().split(/\s+/)) {
      const index = pair.indexOf('=');
      if (index > 0) {
        fields[pair.slice(0, index)] = pair.slice(index + 1);
      }
    }
    annotated.push({ name: match[2], fields });
    ANNOTATION.lastIndex = match.index + match[0].length;
  }
  annotatedTotal += annotated.length;

  const captures = new Map();
  for (const manager of managers) {
    for (const [name, groups] of matchedArgs(manager.patterns, text)) {
      captures.set(name, groups);
    }
  }

  for (const { name, fields } of annotated) {
    const groups = captures.get(name);
    if (!groups) {
      problems.push(
        `${file}: ARG ${name} carries a \`# renovate:\` comment but no custom manager matches it`,
      );
      continue;
    }
    for (const field of ['datasource', 'depName', 'currentValue']) {
      if (!groups[field]) {
        problems.push(
          `${file}: ARG ${name} matched a custom manager but captured no ${field}`,
        );
      }
    }
    // A field the comment states must survive extraction. The pip-spec manager
    // rewrites currentValue on purpose, so only the comment's own fields are
    // compared.
    for (const [field, value] of Object.entries(fields)) {
      if (groups[field] !== value) {
        problems.push(
          `${file}: ARG ${name} declares ${field}=${value} but the manager captured ` +
            `${groups[field] === undefined ? 'nothing' : groups[field]} — check the field order in the pattern`,
        );
      }
    }
  }

  console.log(`${file}: ${annotated.length} annotated ARG(s)`);
}

if (problems.length > 0) {
  console.error('\nRenovate manager coverage problems:');
  for (const problem of problems) {
    console.error(`  - ${problem}`);
  }
  console.error(
    '\nFix renovate.json (or the annotation) so every annotated ARG is managed.',
  );
  process.exit(1);
}

console.log(
  `\nAll ${annotatedTotal} annotated ARG(s) are covered by ${managers.length} regex custom manager(s).`,
);

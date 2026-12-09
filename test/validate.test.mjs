import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { validate } from '../scripts/validate.mjs';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

function fixture(files) {
  const dir = mkdtempSync(join(tmpdir(), 'blooio-'));
  for (const [path, content] of Object.entries(files)) {
    const full = join(dir, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return dir;
}

function check(files) {
  const dir = fixture(files);
  try {
    return validate(dir).errors;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const GOOD_RULE = `---
description: Blooio conventions
alwaysApply: false
---

# Blooio
Use E.164.
`;

const GOOD_SKILL = `---
name: blooio-build
description: Build on Blooio. Use when writing send code.
---

# Build
Do the thing.
`;

test('this repository validates', () => {
  const errors = validate(repoRoot).errors;
  assert.deepEqual(errors, [], errors.join('\n'));
});

test('a well-formed plugin passes', () => {
  const errors = check({
    'rules/blooio.mdc': GOOD_RULE,
    'skills/blooio-build/SKILL.md': GOOD_SKILL,
    '.cursor-plugin/plugin.json': JSON.stringify({
      name: 'blooio',
      author: { name: 'Blooio', email: 'help@blooio.com' },
    }),
  });
  assert.deepEqual(errors, []);
});

test('rejects a .md rule file', () => {
  const errors = check({ 'rules/blooio.md': GOOD_RULE });
  assert.ok(
    errors.some((e) => e.includes('.mdc')),
    errors.join('\n'),
  );
});

test('rejects a rule with no frontmatter', () => {
  const errors = check({ 'rules/blooio.mdc': '# Blooio\nno frontmatter\n' });
  assert.ok(
    errors.some((e) => e.includes('frontmatter')),
    errors.join('\n'),
  );
});

test('rejects an unknown rule frontmatter field', () => {
  const errors = check({
    'rules/blooio.mdc': GOOD_RULE.replace('alwaysApply: false', 'alwaysApply: false\npriority: 3'),
  });
  assert.ok(
    errors.some((e) => e.includes('priority')),
    errors.join('\n'),
  );
});

test('rejects a skill whose name does not match its folder', () => {
  const errors = check({
    'skills/blooio-build/SKILL.md': GOOD_SKILL.replace('name: blooio-build', 'name: other'),
  });
  assert.ok(
    errors.some((e) => e.includes('folder name')),
    errors.join('\n'),
  );
});

test('rejects a skill description that never says when to use it', () => {
  const errors = check({
    'skills/blooio-build/SKILL.md': GOOD_SKILL.replace(
      'Build on Blooio. Use when writing send code.',
      'Build on Blooio.',
    ),
  });
  assert.ok(
    errors.some((e) => e.includes('Use when')),
    errors.join('\n'),
  );
});

test('rejects manifests that disagree on the plugin name', () => {
  const errors = check({
    'plugin.json': JSON.stringify({
      $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
      name: 'blooio',
    }),
    '.cursor-plugin/plugin.json': JSON.stringify({ name: 'other' }),
  });
  assert.ok(
    errors.some((e) => e.includes('disagree')),
    errors.join('\n'),
  );
});

test('rejects an MCP url that is not the hosted v4 server', () => {
  const errors = check({
    'mcp.json': JSON.stringify({
      mcpServers: { blooio: { type: 'streamable-http', url: 'https://example.com/mcp' } },
    }),
  });
  assert.ok(
    errors.some((e) => e.includes('https://mcp.blooio.com/v4')),
    errors.join('\n'),
  );
});

test('rejects an MCP header, which would be a place to hide a key', () => {
  const errors = check({
    'mcp.json': JSON.stringify({
      mcpServers: {
        blooio: {
          type: 'streamable-http',
          url: 'https://mcp.blooio.com/v4',
          headers: { Authorization: 'Bearer ${API_TOKEN}' },
        },
      },
    }),
  });
  assert.ok(
    errors.some((e) => e.includes('headers') || e.includes('API_TOKEN')),
    errors.join('\n'),
  );
});

test('rejects a Codex manifest that drifted from mcp.json', () => {
  const errors = check({
    'mcp.json': JSON.stringify({
      mcpServers: { blooio: { type: 'streamable-http', url: 'https://mcp.blooio.com/v4' } },
    }),
    '.codex-plugin/plugin.json': JSON.stringify({
      name: 'blooio',
      mcpServers: {
        blooio: { type: 'streamable-http', url: 'https://mcp.blooio.com/v3' },
      },
      interface: {
        displayName: 'Blooio',
        shortDescription: 'Messaging',
        longDescription: 'Messaging on Blooio',
        developerName: 'Blooio',
        category: 'APIs',
        capabilities: ['Read'],
        defaultPrompt: ['Send a message'],
      },
    }),
  });
  assert.ok(
    errors.some((e) => e.includes('drifted')),
    errors.join('\n'),
  );
});

test('rejects unknown fields in root Agent Plugins plugin.json', () => {
  const errors = check({
    'plugin.json': JSON.stringify({
      $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
      name: 'blooio',
      logo: 'assets/logo.svg',
    }),
  });
  assert.ok(
    errors.some((e) => e.includes('unknown field "logo"')),
    errors.join('\n'),
  );
});

test('requires $schema in mcp.json when root plugin.json is present', () => {
  const errors = check({
    'plugin.json': JSON.stringify({
      $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
      name: 'blooio',
    }),
    'mcp.json': JSON.stringify({
      mcpServers: { blooio: { type: 'streamable-http', url: 'https://mcp.blooio.com/v4' } },
    }),
  });
  assert.ok(
    errors.some((e) => e.includes('mcp.schema.json')),
    errors.join('\n'),
  );
});

test('rejects a command with missing frontmatter or mismatched name', () => {
  const errors = check({
    'commands/blooio-audit.md': '---\nname: other\ndescription: Audit\n---\nBody\n',
  });
  assert.ok(
    errors.some((e) => e.includes('must match filename')),
    errors.join('\n'),
  );
});

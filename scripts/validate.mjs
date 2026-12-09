import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const MAX_RULE_LINES = 500;
const RULE_FRONTMATTER_FIELDS = ['description', 'globs', 'alwaysApply'];
const AGENT_PLUGIN_FIELDS = new Set([
  '$schema',
  'name',
  'version',
  'description',
  'author',
  'homepage',
  'repository',
  'license',
  'keywords',
  'extensions',
]);
const HOSTS = ['.cursor-plugin', '.claude-plugin', '.codex-plugin'];
const MCP_URL = 'https://mcp.blooio.com/v4';
const AGENT_PLUGIN_SCHEMA = 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json';
const AGENT_MCP_SCHEMA = 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json';

const DENYLIST = [
  [/blooio-api-key\.txt/i, 'never write an API key to a plaintext file'],
  [/>\s*~\/Downloads/i, 'never redirect secrets into ~/Downloads'],
  [/\b(?:prod|staging|dev|internal)\.[a-z0-9-]+\.blooio\.com/i, 'non-public internal endpoint'],
];

function frontmatter(text) {
  if (!text.startsWith('---\n')) return null;
  const end = text.indexOf('\n---', 3);
  if (end === -1) return null;
  const out = {};
  for (const line of text.slice(4, end).split('\n')) {
    const i = line.indexOf(':');
    if (i === -1) continue;
    out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

function checkRules(root, errors, contentFiles) {
  for (const file of walk(join(root, 'rules'))) {
    const ext = extname(file);
    if (ext === '.md' || ext === '.markdown') {
      errors.push(
        `${file}: rules must use the .mdc extension — Cursor ignores .md files in rules/`,
      );
      continue;
    }
    if (ext !== '.mdc') continue;
    const text = readFileSync(file, 'utf8');
    contentFiles.push([file, text]);
    const fm = frontmatter(text);
    if (!fm) {
      errors.push(`${file}: missing frontmatter — a rule without frontmatter is ignored`);
      continue;
    }
    if (!fm.description) errors.push(`${file}: frontmatter needs a description`);
    for (const key of Object.keys(fm)) {
      if (!RULE_FRONTMATTER_FIELDS.includes(key)) {
        errors.push(
          `${file}: unknown frontmatter field "${key}" — only ${RULE_FRONTMATTER_FIELDS.join(', ')} are valid`,
        );
      }
    }
    const lines = text.split('\n').length;
    if (lines > MAX_RULE_LINES) {
      errors.push(
        `${file}: ${lines} lines exceeds the ${MAX_RULE_LINES}-line guidance — move detail into a skill`,
      );
    }
  }
}

function checkSkills(root, errors, contentFiles) {
  const skillsDir = join(root, 'skills');
  if (!existsSync(skillsDir)) return;
  for (const name of readdirSync(skillsDir)) {
    if (!statSync(join(skillsDir, name)).isDirectory()) continue;
    const skillFile = join(skillsDir, name, 'SKILL.md');
    if (!existsSync(skillFile)) {
      errors.push(`skills/${name}: missing SKILL.md`);
      continue;
    }
    const text = readFileSync(skillFile, 'utf8');
    contentFiles.push([skillFile, text]);
    const fm = frontmatter(text);
    if (!fm) {
      errors.push(`${skillFile}: missing frontmatter`);
      continue;
    }
    if (!fm.description) errors.push(`${skillFile}: frontmatter needs a description`);
    if (fm.name !== name) {
      errors.push(
        `${skillFile}: frontmatter name "${fm.name}" must match its folder name "${name}"`,
      );
    }
    if (!/Use when/i.test(fm.description ?? '')) {
      errors.push(`${skillFile}: description must say when to use the skill ("Use when …")`);
    }
  }
}

function checkCommands(root, errors, contentFiles) {
  for (const file of walk(join(root, 'commands'))) {
    const ext = extname(file);
    if (!['.md', '.mdc', '.markdown', '.txt'].includes(ext)) continue;
    const text = readFileSync(file, 'utf8');
    contentFiles.push([file, text]);
    const fm = frontmatter(text);
    if (!fm) {
      errors.push(`${file}: missing frontmatter`);
      continue;
    }
    const stem = basename(file, ext);
    if (!fm.name) errors.push(`${file}: frontmatter needs a name`);
    else if (fm.name !== stem) {
      errors.push(`${file}: frontmatter name "${fm.name}" must match filename "${stem}"`);
    }
    if (!fm.description) errors.push(`${file}: frontmatter needs a description`);
  }
}

function readJson(file, errors) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    errors.push(`${file}: invalid JSON — ${e.message}`);
    return null;
  }
}

function checkAuthor(file, manifest, errors) {
  if (!manifest.author) return;
  for (const key of Object.keys(manifest.author)) {
    if (!['name', 'email'].includes(key)) {
      errors.push(
        `${file}: author.${key} is not in the plugin schema — author allows only name and email`,
      );
    }
  }
}

function checkName(file, name, errors) {
  if (!name) {
    errors.push(`${file}: manifest needs a name`);
    return;
  }
  if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(name)) {
    errors.push(
      `${file}: name "${name}" must be lowercase kebab-case starting and ending alphanumeric`,
    );
  }
}

function checkManifests(root, errors) {
  const manifests = {};
  const rootFile = join(root, 'plugin.json');
  if (existsSync(rootFile)) {
    const manifest = readJson(rootFile, errors);
    if (manifest) {
      manifests.root = manifest;
      checkName(rootFile, manifest.name, errors);
      checkAuthor(rootFile, manifest, errors);
      if (manifest.$schema !== AGENT_PLUGIN_SCHEMA) {
        errors.push(`${rootFile}: $schema must be ${AGENT_PLUGIN_SCHEMA}`);
      }
      for (const key of Object.keys(manifest)) {
        if (!AGENT_PLUGIN_FIELDS.has(key)) {
          errors.push(
            `${rootFile}: unknown field "${key}" — Agent Plugins 1.0.0 schema sets additionalProperties: false`,
          );
        }
      }
    }
  }

  for (const host of HOSTS) {
    const file = join(root, host, 'plugin.json');
    if (!existsSync(file)) continue;
    const manifest = readJson(file, errors);
    if (!manifest) continue;
    manifests[host] = manifest;
    checkName(file, manifest.name, errors);
    checkAuthor(file, manifest, errors);
    if (manifest.logo && !String(manifest.logo).startsWith('http')) {
      if (String(manifest.logo).includes('..') || String(manifest.logo).startsWith('/')) {
        errors.push(`${file}: logo "${manifest.logo}" must be a relative path inside the plugin`);
      } else if (!existsSync(join(root, manifest.logo))) {
        errors.push(`${file}: logo "${manifest.logo}" does not exist`);
      }
    }
  }

  const names = Object.entries(manifests).map(([host, m]) => [host, m.name]);
  const distinct = new Set(names.map(([, name]) => name).filter(Boolean));
  if (distinct.size > 1) {
    errors.push(
      `manifests disagree on plugin name: ${names.map(([h, n]) => `${h}=${n}`).join(', ')}`,
    );
  }

  const claude = manifests['.claude-plugin'];
  if (claude && !claude.mcpServers) {
    errors.push(
      '.claude-plugin/plugin.json: needs "mcpServers" — Claude Code reads a manifest path or a root .mcp.json, and never the dot-less mcp.json that Cursor requires',
    );
  }

  const marketplaceFile = join(root, '.claude-plugin', 'marketplace.json');
  if (existsSync(marketplaceFile)) {
    const marketplace = readJson(marketplaceFile, errors);
    if (marketplace) {
      checkName(marketplaceFile, marketplace.name, errors);
      if (!Array.isArray(marketplace.plugins) || marketplace.plugins.length === 0) {
        errors.push(`${marketplaceFile}: needs a non-empty plugins array`);
      } else {
        for (const entry of marketplace.plugins) {
          checkName(marketplaceFile, entry.name, errors);
          if (distinct.size === 1 && !distinct.has(entry.name)) {
            errors.push(
              `${marketplaceFile}: plugin entry "${entry.name}" disagrees with manifest name "${[...distinct][0]}"`,
            );
          }
        }
      }
    }
  }

  const codex = manifests['.codex-plugin'];
  if (codex) {
    if (codex.displayName) {
      errors.push(
        '.codex-plugin/plugin.json: "displayName" is rejected by Codex — it belongs under "interface"',
      );
    }
    const iface = codex.interface;
    if (!iface || typeof iface !== 'object') {
      errors.push(
        '.codex-plugin/plugin.json: needs an "interface" object — Codex validation fails without it',
      );
    } else {
      for (const field of [
        'displayName',
        'shortDescription',
        'longDescription',
        'developerName',
        'category',
      ]) {
        if (!iface[field]) {
          errors.push(`.codex-plugin/plugin.json: interface.${field} is required and non-empty`);
        }
      }
      if (
        !Array.isArray(iface.capabilities) ||
        iface.capabilities.some((c) => typeof c !== 'string')
      ) {
        errors.push(
          '.codex-plugin/plugin.json: interface.capabilities must be an array of strings',
        );
      }
      const prompts = iface.defaultPrompt ?? iface.default_prompt;
      if (!Array.isArray(prompts) || prompts.length === 0) {
        errors.push('.codex-plugin/plugin.json: interface.defaultPrompt is required');
      } else if (
        prompts.length > 3 ||
        prompts.some((p) => typeof p !== 'string' || p.length > 128)
      ) {
        errors.push(
          '.codex-plugin/plugin.json: interface.defaultPrompt allows at most 3 entries of <=128 chars',
        );
      }
    }
  }

  return manifests;
}

function serverIdentity(server) {
  if (!server || typeof server !== 'object') return null;
  if (server.url) return JSON.stringify([server.type ?? null, server.url]);
  return JSON.stringify([server.command, server.args ?? []]);
}

function checkMcpPinAgreement(errors, manifests, shared) {
  const inline = manifests['.codex-plugin']?.mcpServers;
  if (!inline || typeof inline !== 'object') return;
  for (const [name, server] of Object.entries(shared ?? {})) {
    const codexServer = inline[name];
    if (!codexServer) {
      errors.push(
        `.codex-plugin/plugin.json: mcpServers is missing "${name}", which mcp.json defines`,
      );
      continue;
    }
    const a = serverIdentity(server);
    const b = serverIdentity(codexServer);
    if (a !== b) {
      errors.push(
        `.codex-plugin/plugin.json: server "${name}" has drifted from mcp.json — ${b} vs ${a}`,
      );
    }
  }
}

function checkMcp(root, errors, manifests) {
  const file = join(root, 'mcp.json');
  if (!existsSync(file)) return null;
  const config = readJson(file, errors);
  if (!config) return null;
  if (manifests.root && config.$schema !== AGENT_MCP_SCHEMA) {
    errors.push(`${file}: $schema must be ${AGENT_MCP_SCHEMA}`);
  }
  const servers = config.mcpServers;
  if (!servers || typeof servers !== 'object') {
    errors.push(`${file}: needs an mcpServers object`);
    return null;
  }
  const declared = new Set(
    Object.keys(manifests['.cursor-plugin']?.variables?.properties ?? {}).concat(
      Object.keys(manifests.root?.variables?.properties ?? {}),
    ),
  );
  for (const [name, server] of Object.entries(servers)) {
    const raw = JSON.stringify(server);
    for (const match of raw.matchAll(/\$\{([^}]+)\}/g)) {
      if (!declared.has(match[1])) {
        errors.push(
          `${file}: server "${name}" uses \${${match[1]}} but no such plugin variable is declared in the manifest`,
        );
      }
    }
    if (server.url && server.url !== MCP_URL) {
      errors.push(`${file}: server "${name}" url must be ${MCP_URL}`);
    }
    if (server.headers) {
      errors.push(
        `${file}: server "${name}" must not set headers — the hosted server signs users in with OAuth`,
      );
    }
  }
  checkMcpPinAgreement(errors, manifests, servers);
  return config;
}

export function validate(root) {
  const errors = [];
  const contentFiles = [];

  checkRules(root, errors, contentFiles);
  checkSkills(root, errors, contentFiles);
  checkCommands(root, errors, contentFiles);
  const manifests = checkManifests(root, errors);
  checkMcp(root, errors, manifests);

  const readme = join(root, 'README.md');
  if (existsSync(readme)) contentFiles.push([readme, readFileSync(readme, 'utf8')]);

  for (const [file, text] of contentFiles) {
    for (const [pattern, why] of DENYLIST) {
      const hit = pattern.exec(text);
      if (hit) errors.push(`${file}: "${hit[0]}" — ${why}`);
    }
  }

  return { errors };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { errors } = validate(process.cwd());
  if (errors.length) {
    console.error(`${errors.length} problem(s):`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log('Plugin content OK');
}

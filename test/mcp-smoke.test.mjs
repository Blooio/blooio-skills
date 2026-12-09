import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const MCP_URL = 'https://mcp.blooio.com/v4';

test('mcp.json points at the hosted Blooio server', () => {
  const config = JSON.parse(readFileSync(new URL('../mcp.json', import.meta.url), 'utf8'));
  assert.equal(config.mcpServers.blooio.url, MCP_URL);
  assert.equal(config.mcpServers.blooio.type, 'streamable-http');
});

test('the hosted manifest lists the v4 send tool', async () => {
  const res = await fetch(`${MCP_URL}/manifest`);
  assert.equal(res.status, 200);
  const manifest = await res.json();
  assert.equal(manifest.base_path, '/v4');
  const names = new Set(manifest.tools.map((tool) => tool.name));
  for (const name of [
    'me',
    'send_message',
    'create_webhook',
    'get_channel_health',
    'contact_capabilities',
    'list_events',
  ]) {
    assert.ok(names.has(name), `manifest is missing ${name}`);
  }
  assert.ok(names.size >= 100, `expected the full v4 catalog, got ${names.size} tools`);
});

test('an unauthenticated MCP call is rejected with a sign-in error', async () => {
  const res = await fetch(MCP_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
  });
  assert.equal(res.status, 401);
  const body = await res.json();
  assert.equal(body.error, 'invalid_token');
});

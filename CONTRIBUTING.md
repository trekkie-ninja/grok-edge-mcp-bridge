# Contributing

Thanks for helping improve `grok-edge-mcp-bridge`.

## Development setup

```bash
corepack enable
yarn install
yarn build
yarn test
```

Use Node.js 20 or newer and Yarn 4 via Corepack. The repo pins Yarn 4.19.0. The workspace has three packages:

- `packages/shared` — protocol types, guardrails, config paths, Tailscale detection
- `packages/bridge` — localhost WebSocket hub, Streamable HTTP MCP server, installer, native messaging host, CLI
- `packages/extension` — Edge MV3 extension

## Pull requests

1. Create a branch from `main`.
2. Keep changes focused and typed (`strict` TypeScript).
3. Add or update tests for security-sensitive behavior: token checks, tab isolation, and guardrails.
4. Run `yarn npm audit --all --recursive --severity high`, `yarn lint`, `yarn typecheck`, `yarn build`, and `yarn test`.
5. Describe the user-visible effect and any security implications.

## Design constraints

- No cloud relay, telemetry, or unexpected outbound network calls.
- Extension traffic stays on localhost.
- Unattached tabs must remain invisible to MCP clients.
- Guardrails must fail closed.

## Code of conduct

Be respectful and precise. Security reports belong in the process described in [SECURITY.md](SECURITY.md).

# ADR-0001: Modular monolith with a separate worker process

- **Status:** Accepted (2026-12-05)
- **Date:** 2026-12-05

## Context
The engine needs ten capabilities (registry, runtime, orchestrator, queue, tools, governance, n8n, audit and others) and eight specialist agents. There is one maintainer, one tenant during validation, and an existing Express/TypeScript API on Render.

## Decision
Build the engine as modules under `apps/api/src/engine/`, compiled into the existing API package. Ship two entrypoints from the same build:
- `server.ts` (HTTP API, existing)
- `worker.ts` (claims and executes agent tasks)

Agents are rows in `agent_definitions`, executed by one generic runtime. They are not separate services.

## Consequences
- One deployment pipeline, one type system and shared tenant-scoped data access.
- The worker scales independently of the API on Render.
- Module boundaries are enforced by folder structure and lint import rules rather than the network. If a module later needs its own deployment, its interface already exists.

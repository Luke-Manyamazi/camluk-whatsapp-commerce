# ADR-0003: Policy-gated tools and hash-bound approvals

- **Status:** Accepted (2026-12-05)
- **Date:** 2026-12-05

## Context
Agents read untrusted web content and can be manipulated by it. The product requires controlled autonomy: internal research and drafting can run automatically, while external communication and sensitive actions need explicit approval.

## Decision
- Every side effect is a registered tool with a risk class. The runtime exposes only the tools granted to the agent.
- Every tool call passes through one policy function that returns `allow`, `require_approval` or `deny`. Prompts are never relied on for safety.
- Approvals store a SHA-256 hash of the canonical payload. The executor recomputes the hash of the exact content it is about to send and refuses on mismatch.

## Consequences
- An injected instruction cannot cause an external action without a matching human approval.
- Approved content cannot be changed silently. A new draft needs a new approval.
- A little friction for operators: editing an approved pitch means approving it again.

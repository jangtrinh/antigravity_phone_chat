---
description: Feature Development Workflow for Antigravity Phone Connect — 4-phase pipeline
---

# Feature Development Workflow

4-phase pipeline for developing new features. Each phase produces a specific artifact and requires approval before advancing.

**Pipeline:** `Brainstorm → Plan → Document → Dev`

**Entry at any phase:** If earlier artifacts already exist, start at the next phase.

---

## Phase 1: BRAINSTORM → `brainstorm.md`

> **Trigger:** "brainstorm [feature]", "ideate", "explore", "shape"
> **Output:** Feature brainstorm document
> **Gate:** User approves brainstorm before advancing to Phase 2.

### Load Context First
// turbo
```bash
brv query "{feature} architecture"
```
- Read `CODE_DOCUMENTATION.md` for architecture understanding
- Read `DESIGN_PHILOSOPHY.md` for design decisions

### Actions
1. **Problem Statement:** What problem is this solving? Why should users be excited?
2. **User Stories:** *"As a [mobile user / developer], I want to [Action], so that [Benefit]."*
3. **MoSCoW Prioritization:** Must (P0) / Should (P1) / Could (P2) / Won't (backlog).
4. **Appetite & No-Gos:** Time budget + rabbit holes we will NOT build.
5. **Technical Feasibility:** Can this be done via CDP? Does it need new API endpoints? Frontend-only or full-stack?

### Anti-Patterns
- ❌ Don't jump to solutions — define the problem first
- ❌ Don't skip No-Gos — scope creep kills projects
- ❌ Don't brainstorm in a vacuum — query ByteRover for existing patterns

---

## Phase 2: PLAN → `usecases.md`

> **Trigger:** "plan [feature]", "use cases", "define requirements"
> **Prerequisite:** Brainstorm document must exist. If not, run Phase 1 first.
> **Output:** Use cases document
> **Gate:** User approves use cases before advancing to Phase 3.

### Load Context
// turbo
```bash
brv query "{feature} CDP server.js"
```

### Actions
1. **Use Cases:** Define each UC with ID, title, actor, precondition, happy path, and edge cases.
2. **Acceptance Criteria (Gherkin):** For each Must UC: *Given [Context] → When [Action] → Then [Outcome].*
3. **Edge Cases & Error States:** CDP disconnects, network drops, concurrent sessions, permission denied.
4. **Technical Mapping:** Map each UC to affected files:
   - `server.js` — which CDP functions need changes?
   - `public/js/app.js` — which client handlers need changes?
   - `public/index.html` / `public/css/style.css` — any UI changes?

### Anti-Patterns
- ❌ Don't plan only the happy path — CDP errors ARE the product quality
- ❌ Don't forget mobile viewport — test on small screens

---

## Phase 3: DOCUMENT → `blueprint.md`

> **Trigger:** "document [feature]", "spec [feature]", "blueprint", "tech spec"
> **Prerequisite:** Use cases document must exist.
> **Output:** Technical blueprint
> **Gate:** User approves blueprint before advancing to Phase 4.

### Load Context
- Read `CODE_DOCUMENTATION.md` → API endpoints & core modules table
- Use `view_file_outline` on `server.js` to understand current function layout

### Actions
1. **API Design:** New endpoints (method, path, request/response format).
2. **CDP Integration:** What CDP methods/events are needed? JavaScript to inject?
3. **File Changes:** `[NEW]` and `[MOD]` files with descriptions.
4. **Data Flow:** How data moves from CDP → server → WebSocket → phone.
5. **Security Considerations:** Auth implications, input sanitization, XSS prevention.

### Anti-Patterns
- ❌ Don't write vague specs — specify exact CDP methods, selectors, event names
- ❌ Don't forget to update `CODE_DOCUMENTATION.md` with new endpoints

---

## Phase 4: DEV → Source Code

> **Trigger:** "build [feature]", "implement", "develop", "code"
> **Prerequisite:** Blueprint must exist.
> **Output:** Working source code, verified.

### Execute
1. **Atomic Tasks:** Break into clear items in `task.md`.
2. **Code strictly** per the approved blueprint.
3. **Follow `dev-rules.md`** — clean code, error handling, conventional commits.

### Verify
4. **Smoke test:** Start server, hit key endpoints.
5. **CDP test:** Verify new functionality works with an active Antigravity session.
6. **Mobile test:** Check on phone browser (or browser dev tools mobile emulator).

### Confidence Protocol

| Score | Action |
|-------|--------|
| ≥ 70% | Proceed autonomously |
| 40-69% | Notify human with binary choice. Timeout 5 min → proceed |
| < 40% | Stop and wait for human input |

### Post-Dev
7. **Update docs** if API or architecture changed.
8. **Run pre-commit protocol** from `AGENTS.md`.

---

## Quick Reference

| Phase | Trigger Words | Output | Gate |
|-------|--------------|--------|------|
| **1. Brainstorm** | brainstorm, ideate, shape, explore | brainstorm.md | User approval |
| **2. Plan** | plan, use cases, requirements | usecases.md | User approval |
| **3. Document** | spec, blueprint, document | blueprint.md | User approval |
| **4. Dev** | build, implement, develop, code | Source code | Smoke test + Pre-commit |

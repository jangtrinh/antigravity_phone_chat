# Antigravity Phone Connect — Agent Rules

**Stack:** Node.js 16+ · Express · WebSocket (ws) · Chrome DevTools Protocol (CDP) · Vanilla HTML/CSS/JS
**Skills:** `.agent/skills/` (7) · **Workflows:** `.agent/skills/workflows/` (3)
**Docs:** `CODE_DOCUMENTATION.md` · `DESIGN_PHILOSOPHY.md` · `SECURITY.md`
**Knowledge:** `.brv/context-tree/`

> All rules, skills, and workflows are local to this repo — fully portable via `git clone`.

---

## 🤖 Workflow & Skill Suggestion System (MANDATORY)

When receiving a user request, **scan the request against the registry below** and suggest relevant workflows/skills before starting work. Format:

> 💡 **Suggested:** `/feature-dev` (Phase 1) + `clean-code` skill for this task. Proceed?

### Workflow Registry (3 workflows in `.agent/skills/workflows/`)

| Trigger Keywords | Command | Purpose |
|---|---|---|
| brainstorm, plan, spec, implement, build | `/feature-dev` | 4-phase dev pipeline (Brainstorm → Plan → Document → Dev) |
| review, quality, audit, code standards | `/dev-rules` | Development standards & pre-commit rules |
| run, start, launch, server, debug | `/run-server` | Server launch & dev environment setup |

### Skill Registry (7 skills in `.agent/skills/`)

| Trigger Keywords | Skill | Purpose |
|---|---|---|
| javascript, async, ES6, Node.js, promises | `javascript-pro` | Modern JS, async patterns, Node.js APIs |
| bug, error, debug, fix, investigate | `debugging` | Systematic 4-phase debugging framework |
| test, browser, screenshot, responsive, automation | `playwright-skill` | Browser automation & UI testing |
| commit, git, save, push | `commit` | Conventional commit format (Sentry style) |
| knowledge, context, query, curate | `byterover` | Knowledge management (brv query/curate) |
| clean code, naming, functions, refactor | `clean-code` | Pragmatic coding standards |
| context window, token usage, bloat | `context-engineering` | Context window optimization |

### Suggestion Rules

> **Research:** 2-3 focused skills = +18.6% success. 4+ = diminishing returns.

**🔴 HARD CAP: MAX 3 skills per task. No exceptions.**

1. **Match task type → load the skill** (see table below)
2. **Skip suggestion** for trivial tasks (quick questions, single-line fixes)
3. **Max 1 workflow** + skills per task

### Skill Bundles (Pick ONE Per Task)

| Task Type | Load These | Notes |
|-----------|-----------|-------|
| **CDP Feature** (snapshot, remote control) | `javascript-pro` + `clean-code` | Focus on `server.js` CDP functions |
| **Frontend Feature** (mobile UI) | `javascript-pro` + `clean-code` | Focus on `public/js/app.js`, `public/css/style.css` |
| **Bug Fix / Debug** | `debugging` + `javascript-pro` | Systematic root cause investigation |
| **Security/Auth** (HTTPS, cookies, ngrok) | `javascript-pro` + `byterover` | Check existing patterns first |
| **Testing** (browser, responsive, UI) | `playwright-skill` | Write tests to `/tmp/`, auto-cleanup |
| **Infrastructure** (launcher scripts, SSL) | `clean-code` | Shell scripts, Node.js tooling |
| **Planning/Specs** | `context-engineering` + `byterover` | Load project knowledge first |

### 🔴 Self-Challenge (MANDATORY — Before Implementing)

Before committing to an approach, state in your plan:
1. **1 risk** — why this approach could fail
2. **1 alternative** — another viable approach considered

If risk > 40%, reconsider.

### Permission Defaults

| Permission | Default | Notes |
|------------|---------|-------|
| Create new file | ✅ If needed for the task | — |
| Delete file | ❌ Ask user first | — |
| Modify `server.js` core functions | ⚠️ Review impact on CDP pipeline | server.js is 2000+ lines |
| Install new dependency | ❌ Ask user first | Keep deps minimal |
| Modify AGENTS.md / skills | ❌ Ask user first | — |
| Modify `.env` structure | ❌ Ask user first | Affects all users |

---

## 🗣️ Communication Protocol (MANDATORY)

1. **Never ask open-ended questions.** Always present binary choices with a recommendation:
   - ❌ *"What should I do about the layout?"*
   - ✅ *"Should I use A (WebSocket) or B (polling)? I recommend A because it's already used in the codebase."*
2. **Batch questions.** If you have 3 independent questions, ask all 3 at once.
3. **Timeout rule:** If confidence is 40-69% and no human response within 5 minutes, proceed with best guess.

---

## 🧠 Context Discipline Protocol (MANDATORY — EVERY CONVERSATION)

### Rule 1: ByteRover Handoff (Start/End Every Conversation)
```
START: brv query "{feature} {topic}" → load existing knowledge
END:   brv curate "{what was done}" -f {changed files} → save for next conversation
```

### Rule 2: Outline-First, Always
- **MUST** run `view_file_outline` before any `view_file` call.
- Read only the specific lines you need, not the whole file.
- Saves 60-70% tokens compared to reading full files.
- **Especially important for `server.js`** — it's 2000+ lines.

### Rule 3: VFS Before Grep
- Use AST-based search (`vfs . -f functionName`) to find definitions.
- Only fall back to `grep` for string literals, config values, or non-code files.

### Rule 4: Lazy Skill Loading
- **NEVER** read all SKILL.md files at conversation start.
- Only read a skill when the current task explicitly requires it.
- If you're fixing a bug, you probably need zero skills — just the code.

### Rule 5: Max 200 Lines Per Read
- Never `view_file` more than 200 lines at a time.
- Use `StartLine`/`EndLine` to target specific ranges.
- For `server.js` (2000+ lines), always use `view_file_outline` first.

### Rule 6: Write to Filesystem, Not Context
- When a command produces >50 lines of output, save to `/tmp/` and reference the path.
- This keeps the conversation lean while the data remains accessible.

### Context Budget Summary

| Action | Token Cost | Alternative | Savings |
|--------|-----------|-------------|---------|
| Read full server.js | ~10,000 tokens | `view_file_outline` + targeted read | **80%** |
| Read all SKILL.md files | ~5,000 tokens | Read only the 1 needed | **75%** |
| Keep test output in context | ~3,000 tokens | Write to `/tmp/`, reference path | **90%** |

---

## ⚠️ Pre-Commit Protocol (MANDATORY — NEVER SKIP)

### Step 1: ByteRover Context Query
```bash
brv query "<what was changed and why>"
```

### Step 2: Smoke Test
```bash
node server.js &
sleep 3
curl -s http://localhost:3000/health | head -5
kill %1
```
Server must start without errors. Health endpoint must respond.

### Step 3: Review Documentation
Check if any documentation needs updating:
- `README.md` for user-facing changes
- `CODE_DOCUMENTATION.md` for architecture/API changes
- `SECURITY.md` for auth/HTTPS changes

### Step 4: Stage & Commit with Proper Format
- **Type:** Use `feat`, `fix`, `ref`, `perf`, `docs`, `test`, `chore`
- **Scope:** Area affected (e.g., `cdp`, `ui`, `auth`, `launcher`, `ssl`)
- **Subject:** Imperative mood, ≤70 chars, capitalized, no period
- **Body:** Explain what and why, not how
- **Footer:** ALWAYS include `Co-Authored-By: Claude <noreply@anthropic.com>`

### Step 5: ByteRover Curate
```bash
brv curate "<what changed and why>" -f <changed files>
git add .brv/
git commit --amend --no-edit
```

### Checklist Summary
| # | Step | Critical? |
|---|------|-----------|
| 1 | brv query | ✅ |
| 2 | Smoke test | ✅ |
| 3 | Review docs | ⚠️ |
| 4 | Commit code | ✅ |
| 5 | brv curate + amend | ✅ |

---

## 🏗️ Project Architecture Reference

```
antigravity_phone_chat/
├── server.js                    # Main server (Express + WS + CDP) — 2000+ lines
├── generate_ssl.js              # SSL cert generator
├── ui_inspector.js              # CDP UI inspection utility
├── launcher.py                  # Unified Python launcher (server + tunnel + QR)
├── public/
│   ├── index.html               # Mobile frontend
│   ├── login.html               # Auth page
│   ├── css/style.css            # Styles
│   └── js/app.js                # Client-side logic (WS, API, UI)
├── certs/                       # SSL certs (gitignored)
├── start_ag_phone_connect.sh    # LAN launcher
├── start_ag_phone_connect_web.sh # Web launcher (ngrok)
├── .env                         # Config (gitignored)
└── .agent/skills/               # Agent configuration (this system)
```

### Key Concepts
- **CDP (Chrome DevTools Protocol):** Bridge to mirror Antigravity's UI to mobile
- **Snapshot polling:** 1s interval, hash-based delta detection
- **Deterministic targeting:** Leaf-node filtering + occurrence index for remote clicks
- **Dual access:** LAN (no auth) + ngrok tunnel (passcode/magic link)

---

## 🧰 AI Context Tooling

### VFS (Virtual Function Signatures)
- **When:** Looking for function definitions in `server.js`, `app.js`
- **Usage:** `~/go/bin/vfs . -f <name>` or via MCP `search(paths: ["."], pattern: "name")`

### Repomix (Codebase Snapshots)
- **When:** Planning, architecture review
- **Usage:**
  - `repomix . --compress -o /tmp/ag-phone.xml` — Full project
  - `repomix public/ --compress -o /tmp/ag-phone-frontend.xml` — Frontend only

### ByteRover (Knowledge Base)
- **When:** Understanding past decisions, checking conventions
- **Usage:**
  - Query: `brv query "<question>"`
  - Curate: `brv curate "<what and why>" -f <file>`

---

*Customized for Antigravity Phone Connect*
*Date: 2026-03-10*

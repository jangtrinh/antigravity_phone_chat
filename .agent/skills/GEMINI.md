# Antigravity Phone Connect — Antigravity Agent Rules

## vfs: Use AST-based search before grep

When looking for function definitions, method signatures, class names, or type
declarations, you MUST use vfs before grep or reading entire files.

### How to call vfs

**MCP (preferred — works in sandboxed editors):**

```
search(paths: ["."], pattern: "functionName")
```

**CLI (fallback — if MCP is not available):**

```bash
vfs . -f functionName
```

### Workflow

1. Call vfs search with the name you're looking for
2. vfs returns file paths and line numbers
3. Read ONLY the specific lines returned — not the whole file

### When to skip vfs and use grep directly

- Searching inside function bodies (string literals, error messages, config keys)
- Searching non-code files (JSON, CSS, .env, markdown)
- You already know the exact file and line number
- vfs returned no results for your query

### Why this matters

vfs parses source via AST and returns only signatures (bodies stripped).
This saves 60-70% tokens compared to grep. Do not skip this step.

**Critical for this project:** `server.js` is 2000+ lines with 30+ functions.
Always use vfs or `view_file_outline` before reading it.

---

## Repomix: Use for big-picture analysis

When you need full codebase context for planning, architecture review, or
project management tasks, use Repomix to generate a compressed snapshot:

```bash
# Full project context
repomix . --compress -o /tmp/ag-phone.xml

# Frontend only (mobile UI)
repomix public/ --compress -o /tmp/ag-phone-frontend.xml

# Server only
repomix --include "server.js,generate_ssl.js,ui_inspector.js" --compress -o /tmp/ag-phone-server.xml
```

---

## ByteRover: Use for project knowledge

Query curated architectural decisions and conventions:

```bash
brv query "how does CDP snapshot capture work?"
brv curate "added new remote control feature X" -f server.js
```

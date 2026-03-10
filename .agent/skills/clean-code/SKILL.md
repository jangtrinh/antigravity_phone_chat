---
name: clean-code
description: "Pragmatic coding standards — concise, direct, no over-engineering, no unnecessary comments. THINK FIRST before editing."
---

# Clean Code Standards

> Be **concise, direct, solution-focused**. The user wants working code, not a programming lesson.

## 🔴 THINK FIRST Before Editing

| Question | Why |
|----------|-----|
| What imports this file? | They might break |
| What does this file import? | Interface changes |
| What tests cover this? | Tests might fail |
| Is this shared? | Multiple places affected |

> Edit the file + all dependent files in the SAME task. Never leave broken imports.

## Anti-Patterns

| ❌ Don't | ✅ Do |
|----------|-------|
| Comment every line | Self-documenting code |
| Helper for one-liner | Inline it |
| utils.js with 1 function | Put code where used |
| Deep nesting | Guard clauses + early returns |
| Magic numbers | Named constants |
| God functions (100+ lines) | Split by responsibility |

## 🔴 Code Reuse Protocol (MANDATORY)

Before creating ANY new function or module:
1. Search existing code: `grep -rn "keyword" server.js public/js/app.js`
2. Use `view_file_outline` on `server.js` to check existing functions
3. If it exists → **reuse it**. If similar exists → **extend it**
4. Only create new if confirmed absent from both checks

## Self-Check Before Completing

- ✅ Did I do exactly what user asked?
- ✅ Did I modify all necessary files?
- ✅ Does the server start without errors?
- ✅ Any edge cases missed?
- ✅ No broken imports?

## Done Condition

Server starts cleanly + all dependent files updated + self-check passed + user's request fulfilled exactly

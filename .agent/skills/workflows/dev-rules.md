# Development Rules

**IMPORTANT:** Analyze the skills catalog and activate the skills that are needed for the task during the process.

## General
- **File Naming**: Use kebab-case for file names with a meaningful name that describes the purpose of the file
- **File Size Management**: Keep individual code files under 200 lines
  - Split large files into smaller, focused components/modules
  - Extract utility functions into separate modules
- Follow the codebase structure documented in `CODE_DOCUMENTATION.md`
- Do not simulate or mock — always implement real code

## Code Quality Guidelines
- No syntax errors — code must be compilable
- Prioritize functionality and readability over strict style enforcement
- Use try-catch error handling and cover security standards

## Pre-commit Rules
- Run linting before commit
- Run tests before push (DO NOT ignore failed tests)
- Keep commits focused on actual code changes
- **DO NOT** commit confidential information (dotenv, API keys, credentials)
- Use conventional commit format

## Code Implementation
- Write clean, readable, maintainable code
- Follow established architectural patterns
- Handle edge cases and error scenarios
- Update existing files directly — do NOT create "enhanced" copies
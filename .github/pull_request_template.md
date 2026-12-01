## Summary

<!-- Describe what changed and why. Reference any related issue or ADR if applicable. -->

## Change Type

- [ ] Bug fix
- [ ] New feature
- [ ] Refactor / code organization
- [ ] Documentation / examples
- [ ] CI / tooling / dependencies

## Verification Checklist

- [ ] Backend tests pass (`cd backend && pytest tests/ -v`)
- [ ] Backend linter & typecheck pass (`ruff check backend/app backend/tests` & `mypy backend/app`)
- [ ] Frontend lint, typecheck, tests & build pass (`cd frontend && npm run lint && npx tsc --noEmit && npm test && npm run build`)
- [ ] Public functions/types added or touched include docstrings / JSDoc comments

## Change Safety & Security Hygiene

- [ ] Updated `CHANGELOG.md` under `[Unreleased]`
- [ ] Updated relevant docs (`docs/architecture/`, `docs/adr/`, or `README.md`) if behavior or contracts changed
- [ ] Noted any breaking changes or migration steps
- [ ] Verified no `.env` secrets, API keys, or `*.db` files are included in the diff

.PHONY: lint typecheck check verify-prereqs

verify-prereqs:
	bash scripts/verify-prereqs.sh

lint:
	npm run lint

typecheck:
	npm run typecheck

check: lint typecheck
	npx wrangler deploy --dry-run

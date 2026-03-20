.PHONY: lint typecheck check

lint:
	npm run lint

typecheck:
	npm run typecheck

check: lint typecheck
	npx wrangler deploy --dry-run

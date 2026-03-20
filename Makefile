.PHONY: lint typecheck check verify-prereqs test-e2e

verify-prereqs:
	bash scripts/verify-prereqs.sh

lint:
	npm run lint

typecheck:
	npm run typecheck

test-e2e:
	npm run test:e2e

check: lint typecheck test-e2e
	npx wrangler deploy --dry-run

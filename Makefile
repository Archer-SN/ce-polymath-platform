.PHONY: validate-curriculum build-portal dev-portal test-prober build-prober validate-terraform check

validate-curriculum:
	node curriculum/scripts/validate.mjs

build-portal: validate-curriculum
	cd portal && npm run build

dev-portal:
	cd portal && npm run dev

test-prober:
	cd services/prober && go test -v -race ./...

build-prober:
	cd services/prober && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o bin/prober ./cmd/prober

validate-terraform:
	@for dir in infra/terraform/cloudstack-runtime infra/terraform/gcp-build-vm infra/terraform/gcp-ephemeral-gke; do \
		echo "==> Checking $$dir"; \
		terraform -chdir=$$dir fmt -check; \
	done

check: validate-curriculum test-prober build-portal validate-terraform
	@echo "All verification checks passed."

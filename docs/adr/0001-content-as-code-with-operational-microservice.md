# Content-as-Code Portal with Lightweight Operational Microservice

Status: accepted

The Curriculum Portal will store all curriculum content (Disciplines, Stages, Modules, Resources, Labs, Capstones, and dependency edges) as version-controlled structured files in Git, compiled into a fast static/pre-rendered site, paired with a single small operational microservice (for live link-health verification, search/telemetry, and Prometheus metrics) rather than a database-backed multi-user web application.

## Considered Options

- **Pure static site only**: Simplest to host, but leaves Kubernetes, Harbor, and Grafana observing almost no meaningful application behavior (only static file hits).
- **Full multi-user web application (auth, accounts, Postgres)**: Enables server-side progress tracking and community edits, but introduces PII, auth security, migrations, and backup/restore overhead that distracts from curriculum rigor and platform engineering depth.
- **Content-as-code portal + lightweight operational microservice (chosen)**: Keeps curriculum authoring Git-native (exercising GitLab MRs and CI/CD on every content update) while giving the Delivery Platform real HTTP latency histograms, background probes, and SLOs to monitor.

## Consequences

- Learner progress tracking (completed Modules/Labs) lives in browser-local storage (with JSON import/export) instead of user accounts.
- Every curriculum addition or edit naturally flows through GitLab CI, Harbor, and GitOps deployment.

# Astro Frontend with Go Operational Microservice

Status: accepted

The Curriculum Portal frontend is built with Astro (static/pre-rendered content collections with KaTeX math support and client-side interactive islands strictly for the prerequisite DAG, filtering, and local progress tracking), paired with a lightweight Go operational microservice packaged as a distroless container for scheduled link-health verification, search/metadata APIs, and Prometheus `/metrics`.

## Considered Options

- **Next.js full-stack**: Strong React ecosystem, but adds unnecessary Node.js runtime memory overhead on the 8 GB CloudStack Runtime Cluster for predominantly static curriculum content.
- **Hugo / Docusaurus**: Fast static generation, but awkward when integrating rich custom interactive DAG visualizations and modern app components.
- **Astro + Go microservice (chosen)**: Delivers minimal runtime footprint, strict schema validation of YAML/Markdown collections at build time, rich interactive DAG islands, and a production-realistic Go service aligned with the cloud-native ecosystem (Kubernetes, Prometheus, Harbor, Terraform).

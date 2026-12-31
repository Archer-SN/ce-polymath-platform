# CE Polymath Platform

A curated, graduate-and-industry-grade curriculum portal for advanced computer engineering students, paired with a self-hosted platform engineering stack that builds, secures, deploys, and observes it.

## Curriculum Domain

**Discipline**:
A top-level field of study in the curriculum across 15 Disciplines: 13 Flagship (Computer Engineering, Distributed Systems & BFT, AI/ML Systems & LLM Inference, Security Research, Infrastructure Internals, Physics, Quantum Computing, Quantitative Trading, Philosophy/Contemplative Traditions & Psychology of Emotions, Polymathic Meta-Learning, Electrical Engineering & Electronics, Semiconductor Engineering & VLSI Silicon, and Mechanical Engineering & Mechatronics) plus 2 Secondary contextual disciplines (Economics and International Relations).
_Avoid_: Subject, category, topic, track

**Stage**:
A progressive mastery tier within a Discipline that groups Modules by prerequisite depth.
_Avoid_: Level, phase, chapter

**Module**:
A focused unit of mastery within a Stage, defined by explicit prerequisites, a strict cap of 2–3 highest-leverage Resources per category, and practical verification.
_Avoid_: Lesson, unit, course

**Resource**:
A verified, primary learning artifact within a Module—such as a university lecture series, tiered textbook, foundational paper, or canonical technical specification.
_Avoid_: Link, material, bookmark

**Lab**:
A hands-on implementation, simulation, or analytical exercise tied to a Module that forces first-principles, under-the-hood understanding rather than surface syntax.
_Avoid_: Tutorial, homework, exercise

**Applied Inquiry Lab**:
A Lab variant for Philosophy, Economics, and International Relations consisting of quantitative dataset analysis notebooks or structured primary-text argument critiques.
_Avoid_: Reading prompt, reflection essay

**Capstone**:
A multi-module, end-to-end portfolio project designed to demonstrate lab- or industry-ready mastery on a resume or graduate school application.
_Avoid_: Final project, demo

**Cross-Domain Bridge**:
An explicit technical or conceptual link showing how a Module in one Discipline underpins or informs another Discipline.
_Avoid_: Connection, overlap

**Career Bridge**:
A structured mapping from technical specialties and prerequisite Modules to concrete target labs, engineering groups, and official entry pathways.
_Avoid_: Job guide, career tips

## Platform Boundaries

**Curriculum Portal**:
The public-facing system through which learners explore Disciplines, prerequisite dependency graphs, Modules, Labs, Capstones, and public platform telemetry.
_Avoid_: Resource list, wiki, blog

**Delivery Platform**:
The self-hosted engineering environment responsible for source control, CI/CD, container security, orchestration, and observability of the Curriculum Portal.
_Avoid_: Server, hosting setup

**Runtime Cluster**:
The lean, persistent single-node Kubernetes cluster on CloudStack that hosts the public Curriculum Portal, operational microservice, and live observability within an 8 GB memory budget.
_Avoid_: Production box, web server

**Build Plane**:
The on-demand, IaC-provisioned GCP environment running GitLab CE, Harbor, and the multi-node Kubernetes lab, spun up for CI/CD, image scanning, and live demos and stopped when idle.
_Avoid_: Dev cluster, cloud sandbox

**Release Mirror**:
The public container-registry and GitOps mirror (GHCR and GitHub) that receives Trivy-scanned, cosign-signed releases from the GCP Build Plane so the CloudStack Runtime Cluster stays resilient when GCP is powered off.
_Avoid_: Backup repo, duplicate registry

**Platform Architecture Guide**:
The public technical guide hosted inside the Curriculum Portal documenting every Delivery Platform tool, its internals, its role in the pipeline, and primary learning resources—serving as the live Capstone of the Infrastructure Internals Discipline.
_Avoid_: DevOps README, tool list

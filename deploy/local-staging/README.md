# Local isolated staging lab

This Compose project is for disposable local integration tests only. It does
not deploy to the VPS, modify production, connect to the production Docker
network, publish PostgreSQL/Redis, or send email to a real provider. MATIAS and
DIAN are not configured. No Redis service is included because the API currently
has no runtime Redis client; the application uses PostgreSQL and its in-process
scheduler.

## Isolation boundaries

- Compose project: `dusema-release-control-staging-v3`.
- Networks and named volumes carry a checkout-owner path label. The guarded
  launcher checks that label and the Compose `working_dir` / `config_files`
  metadata on every project container. A different worktree using the same
  project name, or a legacy resource without the owner label, is rejected
  before any Compose lifecycle operation.
- Networks are project-specific Docker bridge networks marked `internal: true`:
  frontend (`10.253.246.0/24`), database (`10.253.247.0/24`), and mail
  (`10.253.248.0/24`). These v3 CIDRs are distinct from the preserved v1 and v2
  labs and avoid depending on Docker Desktop's exhausted automatic address
  pools.
- PostgreSQL 17.11 has its own named data volume and no host port. Redis is not
  present. The stack never joins `la-oficina-nitida_laoficina`.
- Compose declares Web, API, and Mail Sink bindings to `127.0.0.1`; this is not
  an effective host-access guarantee while those services use only the
  `internal: true` networks. On the verified Docker Desktop 29.9.3 host,
  `HostConfig.PortBindings` retained the declarations but
  `NetworkSettings.Ports` remained empty after the guarded recreation. Windows
  cannot reach these ports; use the internal E2E routes for validation.
- The one-shot bootstrap process starts with the disposable Postgres
  initialization identity, preinstalls migration extensions, creates the
  `saas_audit_log_function_owner` and `saas_fiscal_snapshot_function_owner`
  roles, creates distinct migrator/runtime roles, and grants the migrator
  temporary `SET`-only membership in both function owners.
  The migrator owns the disposable database/schema and runs migrations. A
  separate one-shot step provisions and verifies the synthetic AuditLog key.
  A bootstrap-only step revokes both temporary migrator memberships before the
  PostgreSQL RLS suite; after that suite passes, the finalizer verifies both
  are absent and sets the initialization role to `NOLOGIN`. It
  necessarily remains a PostgreSQL superuser: PostgreSQL does not permit
  changing the SUPERUSER attribute of the cluster's bootstrap superuser. No
  runtime service mounts its credential or connects as that role; the API and
  E2E fixture runner use only `staging_runtime`.
- Migration, runtime, bootstrap, and AuditLog-provisioning inputs are
  materialized into separate named secret volumes from synthetic input files.
  Runtime API and E2E processes read the runtime URL from a file; neither
  receives a plaintext URL environment value. The migration CLI receives its
  URL only in the isolated one-shot migrator child process.
- SMTP terminates at the local Mail Sink. R2 uses local storage. No MATIAS or
  fiscal provider URL/key is configured.
- Per-service CPU/memory limits and bounded JSON log rotation are defined in
  `compose.yaml`.

The Compose file has no fallback project name, resource prefix, or subnet. If
any is missing, Compose must fail before targeting a network or volume. Do not
invoke `docker compose` directly for this lab. Use
`Invoke-LocalStagingCompose.ps1`, which pins the v3 project and three CIDRs,
checks the expanded configuration, confirms Docker Compose ownership labels on
all three internal networks and eight named volumes, and verifies running
service attachments before it allows an operation. It refuses project/file
overrides, partial resource sets, and destructive operations such as `down` or
`rm`. `initialize` is accepted only when no resources with the v3 identity
exist; it never reinitializes or removes an existing data volume.

- The local API uses `NODE_ENV=test` so its documented E2E limits allow the
  suite to create multiple synthetic tenants from one browser/IP. Production
  keeps its lower authentication throttles; `global-rate-limiting.characterization.spec.ts`
  checks those production values. This lab is test infrastructure, not a
  production runtime candidate.

`internal: true` creates networks without a connection to the host network
interfaces and without an external gateway, as described in the [official
Compose networking documentation](https://docs.docker.com/compose/how-tos/networking/#internal-networks).
The current Compose port declarations do not provide usable host endpoints on
the verified Docker Desktop host. A temporary probe on the same internal
network also failed to publish a host endpoint; a separate ephemeral probe on
Docker's default bridge network returned HTTP 200. The latter shows that the
general forwarding path worked for that isolated probe, but does not establish
host ingress to this lab's internal networks. Do not weaken `internal: true`,
attach the lab to another existing network, or restart Docker Desktop to work
around it. If Windows-host access is required, first design and review a
dedicated ingress path that leaves PostgreSQL unreachable from that network.
E2E inside the isolated networks remains available.

The read-only Docker inspection on 2026-12-06 also found that resources sharing
the v3 Compose project label had `working_dir` / `config_files` from two
different worktrees. No volume or container was changed during that inspection.
The owner-label guard now fails closed for that mixed legacy resource set; do
not resume or recreate it until an owner-exclusive staging resource set has
been prepared and reviewed. The database volume remains preserved.

## Windows PowerShell 5.1 lifecycle

Run from the repository root. The initializer creates a new directory under
`%LOCALAPPDATA%` with a restricted ACL and synthetic values. It prints only
the directory path and returns that path to PowerShell:

```powershell
$env:DUSEMA_STAGING_SECRETS_DIR = & .\deploy\local-staging\initialize-local-secrets.ps1
.\deploy\local-staging\Invoke-LocalStagingCompose.ps1 initialize
.\deploy\local-staging\Invoke-LocalStagingCompose.ps1 verify
```

The launcher pins the v3 project identity and all three subnets. For operations
that need Compose configuration, it resolves the existing secret source
directory only from the verified v3 materializer's mount metadata. It checks
the initializer path, exact file names, regular-file status, owner, and ACLs
from metadata; it never reads secret file contents. Initialization requires
the directory returned by the initializer.

The guarded `initialize` operation delegates to the Compose `up` sequence. It
materializes separate secret volumes, starts the disposable database,
provisions roles, applies migrations, seeds the signing key, runs the real
PostgreSQL AuditLog RLS suite, seeds the canonical global legal/accounting
catalogs with the disposable bootstrap identity, then disables bootstrap login
and starts the API and web application. Bootstrap is limited to these one-shot
initialization/test processes; API and Browser E2E use only the runtime role.
Confirm readiness and the runtime role without showing secret values:

```powershell
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:4000/readiness
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:3310/login
.\deploy\local-staging\Invoke-LocalStagingCompose.ps1 verify-runtime-role
```

The web image's public API URL is built as `http://127.0.0.1:4000`, and the
API is published only on that loopback port. The Next.js server uses the
private Compose DNS URL `http://api:4000` for server-side requests.

The runtime-role check asserts the authenticated runtime identity, that the
bootstrap superuser has LOGIN disabled, limited migrator and function-owner
roles with no remaining memberships, absence of role memberships for runtime,
absence of schema/database CREATE, denial of all table operations on
`_prisma_migrations`, and denial of CREATE/ALTER/DROP.

Run the real browser suite from a test container sharing only the API
container's already-isolated namespaces. It reaches the disposable database
through the runtime secret file, the UI by Compose DNS, and the local mail sink.
Build `@saas/types` on the host first; its ignored `dist` directory is mounted
read-only into the Playwright container. The runner starts Playwright with an
explicit environment allowlist. It does not start another API/web server and
does not upload evidence:

```powershell
.\deploy\local-staging\Invoke-LocalStagingCompose.ps1 run-e2e
```

For a focused diagnostic run, the guarded launcher accepts only the two local
specs whose database identity was updated for this disposable staging lab:

```powershell
.\deploy\local-staging\Invoke-LocalStagingCompose.ps1 run-e2e e2e/product-tax-declaration-proposals-smoke.spec.ts
```

The no-argument form above remains the complete suite. The launcher rejects
other arguments and runs either form with the same isolated runner, internal
network, read-only secret mount, and no artifact upload.

The E2E runner image must already exist. If it does not, check available disk
space before building it; do not force a rebuild of the multi-gigabyte browser
image for a routine test run. The E2E runner uses only the internal service
routes; a passing run does not prove that Windows host-published ports are
active or that a browser on the host can reach the UI.

The full suite may take several minutes. To restore a stopped lab, use the
guarded resume operation. It verifies the resource owner and identity, starts
only the four existing runtime containers in dependency order, and does not run
Compose `up`, bootstrap, or migrations:

```powershell
.\deploy\local-staging\Invoke-LocalStagingCompose.ps1 resume
.\deploy\local-staging\Invoke-LocalStagingCompose.ps1 verify
```

`verify` also checks that Docker reports the expected effective loopback port
bindings. On the current host this check fails because `NetworkSettings.Ports`
is empty. The guarded `recreate-published-runtime` attempt below did not
restore host mappings. Do not repeat it until the network topology changes; the
current internal-only design does not support the intended Windows-host path.

When a future reviewed topology supports host access and the complete v3
resource set is verified, the guarded launcher can recreate only the API, web,
and mail-sink containers to reapply their declared loopback ports:

```powershell
.\deploy\local-staging\Invoke-LocalStagingCompose.ps1 recreate-published-runtime
```

This operation accepts no service arguments and runs Compose `up` only for
those three services with `--no-deps --force-recreate --no-build --pull never`.
It does not recreate or restart PostgreSQL, run bootstrap or migrations, touch
any named volume, or restart Docker Desktop. It verifies the PostgreSQL
container ID and data-volume name before and after. All v3 named volumes,
internal networks, ownership labels, mounts, and existing bindings are checked
before Compose runs. After recreation, the launcher waits for the three
services to become healthy and checks effective loopback bindings again. In
the current internal-only topology, it has already returned a warning without
restoring mappings; it stops without restarting Docker or changing network
isolation.

The current v3 API and web images use local validation tags scoped to the source
SHA and the working-tree E2E changes in `compose.runtime-current.yaml`; this
avoids retagging shared images used by older v1/v2 labs and does not claim that
these images are release artifacts. After confirming the source worktree is the
intended validation candidate, build and replace only API and web with:

```powershell
.\deploy\local-staging\Invoke-LocalStagingCompose.ps1 rebuild-current-runtime
```

The operation verifies the existing v3 identities, healthy old API/web image
IDs, PostgreSQL identity, and its data volume. It builds locally without
pulling base images or publishing, then force-recreates only API and web. It
checks both health states and image IDs and confirms PostgreSQL stayed
unchanged. If either service fails its health or identity checks, it restores
the previous API/web images using the base Compose file and verifies the same
PostgreSQL container and volume. The validation image names must be changed
when the source revision or local E2E changes differ.

When the v3 database was last migrated by an older local API image, apply the
current repository migrations only after verifying the current API image and
the existing PostgreSQL container plus volume:

```powershell
.\deploy\local-staging\Invoke-LocalStagingCompose.ps1 migrate-current-schema
```

This uses the SHA-scoped local image as a one-off migrator, runs with
`--no-deps --rm --pull never`, mounts only the existing migrator secret volume,
and never recreates the PostgreSQL or runtime containers. It verifies the
PostgreSQL container ID and persistent volume before and after, then runs the
runtime-role privilege checks. It does not roll back migrations automatically;
on a migration error, inspect the isolated disposable database migration state
before any retry.

If `run-e2e` reports that the existing `web-tls` proxy is mounted from a
worktree path that no longer exists, refresh only that E2E helper from the
current checkout before retrying the suite:

```powershell
.\deploy\local-staging\Invoke-LocalStagingCompose.ps1 refresh-e2e-proxy
.\deploy\local-staging\Invoke-LocalStagingCompose.ps1 run-e2e
```

The refresh requires the exact healthy v3 proxy identity, its local image tag
to match the running image, its single read-only proxy bind mount, and its
exclusive internal frontend network. It force-recreates only `web-tls` with
`--no-deps --no-build --pull never`, verifies the mount now points into this
checkout, and confirms the PostgreSQL container and data volume are unchanged.
The proxy has no host-published port or named volume.

Only after `verify` succeeds, check readiness and the login page from the host:

```powershell
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:4000/readiness
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:3310/login
```

There is intentionally no destruction command in this runbook. Removing the
v3 database, volumes, containers, or local secrets directory requires a
separate review that records exact resource ownership and retention needs. Do
not use global Docker prune commands, attach this project to another network,
or supply production data or credentials. An ARM64 image, remote staging, VPS
capacity, backups, and production rollback are outside this local validation
and require separate evidence/authorization.

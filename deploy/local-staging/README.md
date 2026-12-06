# Local isolated staging lab

This Compose project is for disposable local integration tests only. It does
not deploy to the VPS, modify production, connect to the production Docker
network, publish PostgreSQL/Redis, or send email to a real provider. MATIAS and
DIAN are not configured. No Redis service is included because the API currently
has no runtime Redis client; the application uses PostgreSQL and its in-process
scheduler.

## Isolation boundaries

- Compose project: `dusema-release-control-staging-v3`.
- Networks are project-specific Docker bridge networks marked `internal: true`:
  frontend (`10.253.246.0/24`), database (`10.253.247.0/24`), and mail
  (`10.253.248.0/24`). These v3 CIDRs are distinct from the preserved v1 and v2
  labs and avoid depending on Docker Desktop's exhausted automatic address
  pools.
- PostgreSQL 17.11 has its own named data volume and no host port. Redis is not
  present. The stack never joins `la-oficina-nitida_laoficina`.
- Web, API, and Mail Sink ports are bound only to `127.0.0.1` on the host.
- The one-shot bootstrap process starts with the disposable Postgres
  initialization identity, preinstalls migration extensions, creates the
  `saas_audit_log_function_owner` role, creates distinct migrator/runtime roles,
  and grants the migrator temporary `SET`-only membership in the function owner.
  The migrator owns the disposable database/schema and runs migrations. A
  separate one-shot step provisions and verifies the synthetic AuditLog key.
  A bootstrap-only step revokes the temporary migrator membership before the
  PostgreSQL RLS suite; after that suite passes, the finalizer verifies the
  membership is absent and sets the initialization role to `NOLOGIN`. It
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

`internal: true` prevents default external routing from these Docker networks;
it does not replace host firewall policy or prove properties of a future VPS.
The only host-published ports are the three loopback bindings above.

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
roles, absence of role memberships for runtime, absence of schema/database
CREATE, denial of all table operations on `_prisma_migrations`, and denial of
CREATE/ALTER/DROP.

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
bindings. If `HostConfig.PortBindings` is configured but the effective
`NetworkSettings.Ports` mapping is absent, host readiness/login checks cannot
pass; preserve the internal network boundary and investigate the Docker Engine
or Desktop port-forwarding state instead of attaching the lab to another
network or weakening `internal: true`.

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

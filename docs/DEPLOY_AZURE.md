# Deploying AccessZen to Azure

One Docker container serves both the website and the API, so only the App Service and the database are needed. The Static Web App can stay unused.

```
Azure DevOps repo ──► azure-pipelines.yml ──► test ──► build image ──► ACR ──► App Service (ada-tool-api) ──► Azure SQL (ada-tool-sql)
```

## 1. Resources

| Resource | Tier | Notes |
|---|---|---|
| App Service `ada-tool-api` | Linux **B3** | Publish: **Container**. Turn **Always On** on (needed for scheduled crawls). |
| Azure SQL `ada-tool-sql` | **S0** | Networking: allow Azure services. The app creates its own tables on first start. |
| Container Registry | **Basic** (~$5/mo) | Holds the Docker image. Not in the first request, so ask for it. |

## 2. App Service → Configuration → Application settings

| Setting | Value |
|---|---|
| `WEBSITES_PORT` | `8000` |
| `WEBSITES_CONTAINER_START_TIME_LIMIT` | `600` (the image is large) |
| `APP_BASE_URL` | `https://ada-tool-api.azurewebsites.net` |
| `MSSQL_CONN_STR` | `Driver={ODBC Driver 18 for SQL Server};Server=tcp:<server>.database.windows.net,1433;Database=<db>;Uid=<user>;Pwd=<password>;Encrypt=yes;TrustServerCertificate=no;Connection Timeout=30;` |
| `JWT_SECRET` | 64 random hex chars: `python -c "import secrets; print(secrets.token_hex(32))"`. **Required**: the app won't start without it. |
| `REPO_TOKEN_ENCRYPTION_KEY` | Encrypts saved repo tokens. Keep it the same forever, or saved tokens stop working. |
| `ALLOW_LOCAL_QUEUE_FALLBACK` | `true`. **Required**: there is no Redis, and without this every scan fails. |
| `CRAWL_WORKER_MAX_WORKERS` | `1` (one crawl at a time fits in 7 GB) |
| `GEMINI_API_KEY` | AI Auto Fix |
| `GEMINI_MODEL` / `GEMINI_FALLBACK_MODEL` | `gemini-3.5-flash-lite` |
| `ANTHROPIC_API_KEY` | Optional: AI summaries |
| `SMTP_*` | Optional. Without SMTP, nobody can sign up (no verification email), so create logins as shown in step 5. |

`APP_ENV=production` is already set in the image. It hides the "Sign in to this site" and "Use a visible browser" options, because those open a window on the server's screen.

## 3. Azure DevOps

1. Push this code to the new repo.
2. Project settings → Service connections:
   - **Docker Registry** → Azure Container Registry, named `ada-acr`
   - **Azure Resource Manager**, named `ada-azure`
3. Set `acrLoginServer` in `azure-pipelines.yml` to your registry's login server.
4. Pipelines → New pipeline → Azure Repos Git → this repo → Existing YAML → `azure-pipelines.yml`.

Every push to `main` then tests, builds and deploys.

## 4. First start

Open `https://ada-tool-api.azurewebsites.net`. The first start pulls the image and creates the tables, which takes a few minutes. Logs: App Service → Log stream.

## 5. Create the client logins

From App Service → SSH (or any PC with `MSSQL_CONN_STR` pointing at Azure SQL):

```
python scripts/create_user.py client@example.com 'StrongPassw0rd!' First Last
```

## Known limits on a hosted server

- **Bot protection:** Sites behind Cloudflare and similar services are more likely to block a datacenter IP than your PC. Ask the site owner to allowlist the scanner's user agent token (`SCANNER_UA_TOKEN`, default `ADA-Accessibility-Scanner/1.0`).
- **Pages behind a login:** "Sign in to this site" only works when the tool runs on your own PC.
- **Restarts:** A crawl that is running when the app restarts or deploys is stopped. Deploy when no crawl is running.

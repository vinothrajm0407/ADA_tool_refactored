import os


def _parse_int_list(value: str, default: str) -> list[int]:
    raw = os.getenv(value, default)
    return [int(item) for item in (raw or "").split(",") if item.strip().isdigit()]


class Config:
    REDIS_URL = os.getenv("REDIS_URL", "")
    MSSQL_CONN_STR = os.getenv("MSSQL_CONN_STR", "")
    SCAN_QUEUE_NAME = os.getenv("SCAN_QUEUE_NAME", "ada_scan_queue")
    SCAN_WORKER_MAX_WORKERS = int(os.getenv("SCAN_WORKER_MAX_WORKERS", "2"))
    # in-memory queue: crawls get their own slots, so a long crawl can't hold up single-page scans
    CRAWL_WORKER_MAX_WORKERS = int(os.getenv("CRAWL_WORKER_MAX_WORKERS", "1"))  # each crawl runs CRAWL_CONCURRENCY browsers (~1 GB each on heavy sites); two at once filled 16 GB
    LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO")
    APP_ENV = os.getenv("APP_ENV", os.getenv("FLASK_ENV", "development"))
    IS_PRODUCTION = APP_ENV.lower() == "production"
    SCAN_TIMEOUT_SECONDS = int(os.getenv("SCAN_TIMEOUT_SECONDS", "300"))
    SCAN_JOB_RETRY_MAX = int(os.getenv("SCAN_JOB_RETRY_MAX", "2"))
    SCAN_JOB_RETRY_INTERVALS = _parse_int_list("SCAN_JOB_RETRY_INTERVALS", "15,30")
    SCAN_JOB_RESULT_TTL = int(os.getenv("SCAN_JOB_RESULT_TTL", "86400"))
    SCAN_JOB_FAILURE_TTL = int(os.getenv("SCAN_JOB_FAILURE_TTL", "604800"))
    ALLOW_LOCAL_QUEUE_FALLBACK = os.getenv(
        "ALLOW_LOCAL_QUEUE_FALLBACK",
        "true" if not IS_PRODUCTION else "false",
    ).lower() in ("1", "true", "yes")
    # Crawler defaults
    CRAWL_MAX_DEPTH = int(os.getenv("CRAWL_MAX_DEPTH", "3"))
    CRAWL_MAX_PAGES = int(os.getenv("CRAWL_MAX_PAGES", "50"))
    CRAWL_TIMEOUT_SECONDS = int(os.getenv("CRAWL_TIMEOUT_SECONDS", "1800"))
    # Pages scanned at once during a crawl, each in its own browser (~150-250 MB
    # RAM each). Lower it on a machine short of memory.
    CRAWL_CONCURRENCY = int(os.getenv("CRAWL_CONCURRENCY", "3"))
    # Full-site crawl ceilings (used when fullSite=true is sent from the UI)
    CRAWL_MAX_PAGES_FULL = int(os.getenv("CRAWL_MAX_PAGES_FULL", "10000"))
    CRAWL_MAX_DEPTH_FULL = int(os.getenv("CRAWL_MAX_DEPTH_FULL", "10"))
    # Email notification — crawl completion reports (all optional)
    SMTP_ENABLED = os.getenv("SMTP_ENABLED", "false").lower() in ("1", "true", "yes")
    SMTP_HOST = os.getenv("SMTP_HOST", "")
    SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USER = os.getenv("SMTP_USER", "")
    SMTP_PASS = os.getenv("SMTP_PASS", "")
    SMTP_FROM = os.getenv("SMTP_FROM", "")
    APP_BASE_URL = os.getenv("APP_BASE_URL", "http://localhost:5000")
    # Phase 3 — AI summary (Feature 2)
    ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
    # Needed only when the key isn't scoped to a workspace (the API then
    # rejects requests without an anthropic-workspace-id header).
    ANTHROPIC_WORKSPACE_ID = os.getenv("ANTHROPIC_WORKSPACE_ID", "").strip()
    AI_SUMMARY_ENABLED = bool(os.getenv("ANTHROPIC_API_KEY", ""))
    AI_SUMMARY_MODEL = os.getenv("AI_SUMMARY_MODEL", "claude-sonnet-4-6")
    # Auto-Fix Tier 2 — free-tier Gemini instead of a paid Anthropic key
    GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
    # gemini-3.6-flash's free tier is capped at 20 requests/day — that's a real
    # constraint for Fix All / repeated testing (gemini-3.5-flash-lite has its own,
    # much higher per-model quota bucket) — chosen anyway for its higher patch quality.
    GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.6-flash")
    # Used for an hour once GEMINI_MODEL answers 429 (its quota ran out). Empty = no fallback.
    GEMINI_FALLBACK_MODEL = os.getenv("GEMINI_FALLBACK_MODEL", "gemini-3.5-flash-lite")
    # Phase 3 — Alert thresholds (Feature 3)
    ALERT_SCORE_DROP_THRESHOLD = int(os.getenv("ALERT_SCORE_DROP_THRESHOLD", "5"))
    ALERT_VIOLATION_INCREASE_THRESHOLD = int(os.getenv("ALERT_VIOLATION_INCREASE_THRESHOLD", "10"))
    ALERT_EMAIL = os.getenv("ALERT_EMAIL", "")  # defaults to notify_email of the job
    # Phase 3 — Scheduler (Feature 1)
    SCHEDULER_ENABLED = os.getenv("SCHEDULER_ENABLED", "true").lower() in ("1", "true", "yes")
    SCHEDULER_INTERVAL_SECONDS = int(os.getenv("SCHEDULER_INTERVAL_SECONDS", "60"))
    # Tag added to the scanner browser's user agent so site owners can recognise
    # and allowlist our scans (e.g. in Cloudflare) instead of blocking them.
    SCANNER_UA_TOKEN = os.getenv("SCANNER_UA_TOKEN", "ADA-Accessibility-Scanner/1.0")
    # Auth
    JWT_SECRET = os.getenv("JWT_SECRET", "change-me-in-production-use-a-long-random-string")
    if IS_PRODUCTION and JWT_SECRET == "change-me-in-production-use-a-long-random-string":
        raise RuntimeError(
            "JWT_SECRET must be set to a strong random value in production. "
            "Generate one with: python -c \"import secrets; print(secrets.token_hex(32))\""
        )
    JWT_EXPIRE_HOURS = int(os.getenv("JWT_EXPIRE_HOURS", "24"))
    EMAIL_VERIFY_EXPIRE_HOURS = int(os.getenv("EMAIL_VERIFY_EXPIRE_HOURS", "24"))
    PASSWORD_RESET_EXPIRE_HOURS = int(os.getenv("PASSWORD_RESET_EXPIRE_HOURS", "1"))
    GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "")
    # Slack integration (OAuth bot token flow)
    SLACK_CLIENT_ID     = os.getenv("SLACK_CLIENT_ID", "")
    SLACK_CLIENT_SECRET = os.getenv("SLACK_CLIENT_SECRET", "")
    SLACK_ENABLED       = bool(os.getenv("SLACK_CLIENT_ID", ""))

"""
MSSQL persistence for ADA scan history.
Requires: pyodbc, ODBC Driver 18 for SQL Server, env MSSQL_CONN_STR.

If MSSQL_CONN_STR is set, the app will automatically create the database and
ScanHistory table on startup (when running on Azure, AWS, or locally). No manual setup needed.
"""
import hashlib
import json
import logging
import os
import re
import secrets
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse as _urlparse
from cryptography.fernet import Fernet, InvalidToken

logger = logging.getLogger(__name__)


def _load_local_env() -> None:
    """Load simple KEY=VALUE pairs from a local .env file if present."""
    env_path = Path(__file__).resolve().parent.parent / ".env"
    if not env_path.is_file():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key:
            os.environ.setdefault(key, value)


_load_local_env()

_CONNECTION_STRING = (os.getenv("MSSQL_CONN_STR") or "").strip()
_DATABASE = os.getenv("MSSQL_DATABASE", "ADA_DB")
_INIT_DONE = False
_INIT_ERROR = ""

_TOKEN_KEY = (os.getenv("REPO_TOKEN_ENCRYPTION_KEY") or "").strip()
_fernet = Fernet(_TOKEN_KEY.encode()) if _TOKEN_KEY else None


def _encrypt_token(token: str | None) -> str | None:
    """Encrypt a repo access token for storage. No-op (plaintext) if
    REPO_TOKEN_ENCRYPTION_KEY isn't set — same optional-feature pattern as
    GEMINI_API_KEY, so dev environments without a key still work."""
    if not token or not _fernet:
        return token
    return _fernet.encrypt(token.encode()).decode()


def _decrypt_token(value: str | None) -> str | None:
    """Decrypt a stored token. Falls back to the raw value on InvalidToken —
    this is the whole migration story for rows written before a key was
    configured: they keep working on read, and get encrypted the next time
    save_repo_link writes that row."""
    if not value or not _fernet:
        return value
    try:
        return _fernet.decrypt(value.encode()).decode()
    except InvalidToken:
        return value


def _validate_database_name(name: str) -> None:
    if not re.match(r"^[a-zA-Z0-9_]+$", name):
        raise ValueError(f"Invalid MSSQL_DATABASE: {name!r}")


def _connection_string_to_master() -> str | None:
    """Build a connection string that targets the master database so we can create ADA_DB."""
    if not _CONNECTION_STRING:
        return None
    s = _CONNECTION_STRING
    # Replace Database=... or Initial Catalog=... with master (case-insensitive)
    s = re.sub(r"Database=[^;]*", "Database=master", s, flags=re.IGNORECASE)
    s = re.sub(r"Initial Catalog=[^;]*", "Initial Catalog=master", s, flags=re.IGNORECASE)
    if "Database=" not in s and "Initial Catalog=" not in s:
        s = s.rstrip(";") + ";Database=master"
    return s


def _app_connection_string() -> str:
    """Connection string for the app database (e.g. ADA_DB). Ensures Database= is set."""
    if not _CONNECTION_STRING:
        raise RuntimeError("MSSQL_CONN_STR environment variable is not set")
    s = _CONNECTION_STRING
    _validate_database_name(_DATABASE)
    if "Database=" in s or "Initial Catalog=" in s:
        s = re.sub(r"Database=[^;]*", f"Database={_DATABASE}", s, flags=re.IGNORECASE)
        s = re.sub(r"Initial Catalog=[^;]*", f"Initial Catalog={_DATABASE}", s, flags=re.IGNORECASE)
    else:
        s = s.rstrip(";") + f";Database={_DATABASE}"
    return s


def _conn():
    import pyodbc
    return pyodbc.connect(_app_connection_string())


def is_enabled() -> bool:
    """Return True when scan history persistence is configured."""
    return bool(_CONNECTION_STRING)


def init_error() -> str:
    """Return the last database initialization error, if any."""
    return _INIT_ERROR


def is_ready() -> bool:
    """Return True when persistence is configured and startup init succeeded."""
    return is_enabled() and not _INIT_ERROR


def _ensure_database() -> None:
    """Create the database if it does not exist (connects to master)."""
    master_cs = _connection_string_to_master()
    if not master_cs:
        return
    import pyodbc
    _validate_database_name(_DATABASE)
    conn = pyodbc.connect(master_cs)
    try:
        conn.autocommit = True  # CREATE DATABASE requires autocommit
        cur = conn.cursor()
        # Database name cannot be parameterized in T-SQL; we validated _DATABASE above
        cur.execute(f"IF NOT EXISTS (SELECT * FROM sys.databases WHERE name = N'{_DATABASE}') CREATE DATABASE [{_DATABASE}]")
    finally:
        conn.close()


def _ensure_table() -> None:
    """Create required persistence tables and add missing columns."""
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = N'ScanHistory')
            CREATE TABLE dbo.ScanHistory (
                Id             INT IDENTITY(1,1) PRIMARY KEY,
                Url            NVARCHAR(2048) NOT NULL,
                TimestampUtc   DATETIME2(3)   NOT NULL,
                Passes         INT            NOT NULL,
                Violations     INT            NOT NULL,
                PassRate       INT            NOT NULL,
                UsedFallback   BIT            NOT NULL,
                IncludeBestPractices BIT      NOT NULL DEFAULT 0,
                ResultPayload  NVARCHAR(MAX)  NULL
            )
        """)
        conn.commit()
        # Small per-scan summary (impact / WCAG level / needs-review counts) kept
        # beside the heavy ResultPayload so history trends never have to parse
        # megabyte payloads. NULL for scans saved before this column existed.
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.ScanHistory') AND name = N'Breakdown'
            )
            ALTER TABLE dbo.ScanHistory ADD Breakdown NVARCHAR(500) NULL
        """)
        conn.commit()
        # Affected elements per rule and per WCAG tag, so the dashboard's
        # violation summary never parses the multi-MB payloads (that took
        # seconds, and 30s+ while a crawl ran in the same process).
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.ScanHistory') AND name = N'RuleCounts'
            )
            ALTER TABLE dbo.ScanHistory ADD RuleCounts NVARCHAR(MAX) NULL
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.tables WHERE name = N'ScanJobs')
            CREATE TABLE dbo.ScanJobs (
                JobId           NVARCHAR(100) PRIMARY KEY,
                Url             NVARCHAR(2048) NOT NULL,
                Status          NVARCHAR(50)  NOT NULL,
                WorkerName      NVARCHAR(128) NULL,
                Attempt         INT            NOT NULL DEFAULT 0,
                CreatedAt       DATETIME2(3)   NOT NULL,
                StartedAt       DATETIME2(3)   NULL,
                EndedAt         DATETIME2(3)   NULL,
                DurationSeconds FLOAT          NULL,
                FailureReason   NVARCHAR(MAX)  NULL,
                ResultPayload   NVARCHAR(MAX)  NULL,
                Metadata        NVARCHAR(MAX)  NULL
            )
        """)
        conn.commit()
        # Ensure schema evolution for ScanHistory
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.ScanHistory') AND name = N'ResultPayload'
            )
            ALTER TABLE dbo.ScanHistory ADD ResultPayload NVARCHAR(MAX) NULL
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.ScanHistory') AND name = N'IncludeBestPractices'
            )
            ALTER TABLE dbo.ScanHistory ADD IncludeBestPractices BIT NOT NULL CONSTRAINT DF_ScanHistory_IncludeBestPractices DEFAULT 0
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.indexes
                WHERE object_id = OBJECT_ID(N'dbo.ScanHistory') AND name = N'IX_ScanHistory_TimestampUtc'
            )
            CREATE INDEX IX_ScanHistory_TimestampUtc ON dbo.ScanHistory(TimestampUtc DESC)
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.indexes
                WHERE object_id = OBJECT_ID(N'dbo.ScanJobs') AND name = N'IX_ScanJobs_Status'
            )
            CREATE INDEX IX_ScanJobs_Status ON dbo.ScanJobs(Status)
        """)
        conn.commit()
        # ── Crawler tables ────────────────────────────────────────────────────
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.tables WHERE name = N'CrawlJob')
            CREATE TABLE dbo.CrawlJob (
                CrawlId         NVARCHAR(100)  PRIMARY KEY,
                RQJobId         NVARCHAR(100)  NULL,
                RootUrl         NVARCHAR(2048) NOT NULL,
                Status          NVARCHAR(50)   NOT NULL,
                MaxDepth        INT            NOT NULL DEFAULT 3,
                MaxPages        INT            NOT NULL DEFAULT 50,
                TotalDiscovered INT            NOT NULL DEFAULT 0,
                TotalScanned    INT            NOT NULL DEFAULT 0,
                TotalFailed     INT            NOT NULL DEFAULT 0,
                CreatedAt       DATETIME2(3)   NOT NULL,
                StartedAt       DATETIME2(3)   NULL,
                EndedAt         DATETIME2(3)   NULL,
                DurationSeconds FLOAT          NULL,
                FailureReason   NVARCHAR(MAX)  NULL,
                Metadata        NVARCHAR(MAX)  NULL
            )
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.CrawlJob') AND name = N'NotifyEmail'
            )
            ALTER TABLE dbo.CrawlJob ADD NotifyEmail NVARCHAR(500) NULL
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.tables WHERE name = N'CrawlPage')
            CREATE TABLE dbo.CrawlPage (
                Id              INT IDENTITY(1,1) PRIMARY KEY,
                CrawlId         NVARCHAR(100)  NOT NULL,
                Url             NVARCHAR(2048) NOT NULL,
                NormalizedUrl   NVARCHAR(2048) NOT NULL,
                ParentUrl       NVARCHAR(2048) NULL,
                Depth           INT            NOT NULL DEFAULT 0,
                Status          NVARCHAR(50)   NOT NULL,
                ScanHistoryId   INT            NULL,
                Passes          INT            NULL,
                Violations      INT            NULL,
                PassRate        INT            NULL,
                DiscoveredAt    DATETIME2(3)   NOT NULL,
                ScannedAt       DATETIME2(3)   NULL,
                FailureReason   NVARCHAR(MAX)  NULL
            )
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.indexes
                WHERE object_id = OBJECT_ID(N'dbo.CrawlJob') AND name = N'IX_CrawlJob_Status'
            )
            CREATE INDEX IX_CrawlJob_Status ON dbo.CrawlJob(Status)
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.indexes
                WHERE object_id = OBJECT_ID(N'dbo.CrawlPage') AND name = N'IX_CrawlPage_CrawlId'
            )
            CREATE INDEX IX_CrawlPage_CrawlId ON dbo.CrawlPage(CrawlId)
        """)
        conn.commit()
        # ── Phase 3 tables ────────────────────────────────────────────────────
        cur.execute("""
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'CrawlSchedule')
            CREATE TABLE dbo.CrawlSchedule (
                Id          INT IDENTITY(1,1) PRIMARY KEY,
                RootUrl     NVARCHAR(2048) NOT NULL,
                Frequency   NVARCHAR(20)   NOT NULL DEFAULT 'weekly',
                Enabled     BIT            NOT NULL DEFAULT 1,
                LastRunAt   DATETIME2(3)   NULL,
                NextRunAt   DATETIME2(3)   NOT NULL,
                CreatedAt   DATETIME2(3)   NOT NULL DEFAULT GETUTCDATE(),
                UpdatedAt   DATETIME2(3)   NOT NULL DEFAULT GETUTCDATE()
            )
        """)
        conn.commit()
        # ── CrawlSchedule schema evolution ─────────────────────────────────────
        _crawl_schedule_columns = [
            ("Name",            "NVARCHAR(120) NULL"),
            ("TimeOfDay",       "TIME NULL"),
            ("UserId",          "INT NULL"),
            ("ScheduleType",    "NVARCHAR(10) NOT NULL DEFAULT 'simple'"),
            ("CronExpression",  "NVARCHAR(100) NULL"),
        ]
        for col, defn in _crawl_schedule_columns:
            cur.execute(f"""
                IF NOT EXISTS (
                    SELECT 1 FROM sys.columns
                    WHERE object_id = OBJECT_ID(N'dbo.CrawlSchedule') AND name = N'{col}'
                )
                ALTER TABLE dbo.CrawlSchedule ADD {col} {defn}
            """)
            conn.commit()
        cur.execute("""
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'AccessibilityAlert')
            CREATE TABLE dbo.AccessibilityAlert (
                Id          INT IDENTITY(1,1) PRIMARY KEY,
                CrawlId     NVARCHAR(100)  NOT NULL,
                RootUrl     NVARCHAR(2048) NULL,
                AlertType   NVARCHAR(50)   NOT NULL,
                Severity    NVARCHAR(20)   NOT NULL DEFAULT 'moderate',
                Details     NVARCHAR(MAX)  NULL,
                Status      NVARCHAR(20)   NOT NULL DEFAULT 'active',
                CreatedAt   DATETIME2(3)   NOT NULL DEFAULT GETUTCDATE()
            )
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.indexes
                WHERE object_id = OBJECT_ID(N'dbo.AccessibilityAlert') AND name = N'IX_Alert_Status'
            )
            CREATE INDEX IX_Alert_Status ON dbo.AccessibilityAlert(Status, CreatedAt DESC)
        """)
        conn.commit()
        # ── AssistiveScanHistory table ────────────────────────────────────────
        cur.execute("""
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'AssistiveScanHistory')
            CREATE TABLE dbo.AssistiveScanHistory (
                Id            INT IDENTITY(1,1) PRIMARY KEY,
                ScanType      NVARCHAR(50)   NOT NULL,
                Url           NVARCHAR(2048) NOT NULL,
                TimestampUtc  DATETIME2(3)   NOT NULL,
                Passed        BIT            NOT NULL DEFAULT 0,
                ResultPayload NVARCHAR(MAX)  NULL
            )
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.indexes
                WHERE object_id = OBJECT_ID(N'dbo.AssistiveScanHistory')
                  AND name = N'IX_AssistiveScan_TimestampUtc'
            )
            CREATE INDEX IX_AssistiveScan_TimestampUtc
                ON dbo.AssistiveScanHistory(TimestampUtc DESC)
        """)
        conn.commit()
        # Who ran it — All activity shows a name on scans, crawls and tests, not only fixes.
        for table in ("ScanHistory", "CrawlJob", "AssistiveScanHistory"):
            cur.execute(f"""
                IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.{table}') AND name = N'UserId')
                ALTER TABLE dbo.{table} ADD UserId INT NULL
            """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.indexes
                WHERE object_id = OBJECT_ID(N'dbo.AssistiveScanHistory')
                  AND name = N'IX_AssistiveScan_ScanType'
            )
            CREATE INDEX IX_AssistiveScan_ScanType
                ON dbo.AssistiveScanHistory(ScanType, TimestampUtc DESC)
        """)
        conn.commit()
        # ── CrawlPage.ResultPayload — schema evolution ────────────────────────
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.CrawlPage') AND name = N'ResultPayload'
            )
            ALTER TABLE dbo.CrawlPage ADD ResultPayload NVARCHAR(MAX) NULL
        """)
        conn.commit()
        # ── CrawlPage.Via — label of the button that led to the page ──────────
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.CrawlPage') AND name = N'Via'
            )
            ALTER TABLE dbo.CrawlPage ADD Via NVARCHAR(200) NULL
        """)
        conn.commit()
        # ── CrawlPage.Section — login crawls: 'before_login' / 'after_login' ──
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.CrawlPage') AND name = N'Section'
            )
            ALTER TABLE dbo.CrawlPage ADD Section NVARCHAR(20) NULL
        """)
        conn.commit()
        # ── Score (services/scoring.py) on scans and crawled pages; NULL on
        # rows saved before it existed, which fall back to PassRate ──
        for table in ("ScanHistory", "CrawlPage"):
            cur.execute(f"""
                IF NOT EXISTS (
                    SELECT 1 FROM sys.columns
                    WHERE object_id = OBJECT_ID(N'dbo.{table}') AND name = N'Score'
                )
                ALTER TABLE dbo.{table} ADD Score INT NULL
            """)
            conn.commit()
        # ── Users ─────────────────────────────────────────────────────────────
        cur.execute("""
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'Users')
            CREATE TABLE dbo.Users (
                Id           INT IDENTITY(1,1) PRIMARY KEY,
                FirstName    NVARCHAR(100)  NOT NULL,
                LastName     NVARCHAR(100)  NOT NULL,
                Email        NVARCHAR(320)  NOT NULL,
                PasswordHash NVARCHAR(256)  NOT NULL,
                IsActive     BIT            NOT NULL DEFAULT 1,
                CreatedAtUtc DATETIME2(3)   NOT NULL DEFAULT GETUTCDATE()
            )
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.indexes
                WHERE object_id = OBJECT_ID(N'dbo.Users') AND name = N'UX_Users_Email'
            )
            CREATE UNIQUE INDEX UX_Users_Email ON dbo.Users (Email)
        """)
        conn.commit()
        # ── Users schema evolution ─────────────────────────────────────────────
        _user_columns = [
            ("FirstName",         "NVARCHAR(100) NULL"),
            ("LastName",          "NVARCHAR(100) NULL"),
            ("CreatedAtUtc",      "DATETIME2(3) NULL"),
            ("EmailVerified",     "BIT NOT NULL DEFAULT 0"),
            ("EmailVerifiedAt",   "DATETIME2(3) NULL"),
            ("VerifyToken",       "NVARCHAR(128) NULL"),
            ("VerifyTokenExpiry", "DATETIME2(3) NULL"),
            ("AuthProvider",      "NVARCHAR(50) NULL"),
            ("ProviderUserId",    "NVARCHAR(256) NULL"),
            ("ResetToken",        "NVARCHAR(128) NULL"),
            ("ResetTokenExpiry",  "DATETIME2(3) NULL"),
            ("Role",              "NVARCHAR(20) NULL"),  # 'approver' or NULL (developer)
        ]
        for col, defn in _user_columns:
            cur.execute(f"""
                IF NOT EXISTS (
                    SELECT 1 FROM sys.columns
                    WHERE object_id = OBJECT_ID(N'dbo.Users') AND name = N'{col}'
                )
                ALTER TABLE dbo.Users ADD {col} {defn}
            """)
            conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.indexes
                WHERE object_id = OBJECT_ID(N'dbo.Users') AND name = N'IX_Users_VerifyToken'
            )
            CREATE INDEX IX_Users_VerifyToken ON dbo.Users (VerifyToken)
            WHERE VerifyToken IS NOT NULL
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.indexes
                WHERE object_id = OBJECT_ID(N'dbo.Users') AND name = N'IX_Users_ResetToken'
            )
            CREATE INDEX IX_Users_ResetToken ON dbo.Users (ResetToken)
            WHERE ResetToken IS NOT NULL
        """)
        conn.commit()
        # ── Integrations (Slack / Teams) ──────────────────────────────────────
        cur.execute("""
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'Integration')
            CREATE TABLE dbo.Integration (
                Id            INT IDENTITY(1,1) PRIMARY KEY,
                UserId        INT            NOT NULL,
                Platform      NVARCHAR(20)   NOT NULL,
                WorkspaceId   NVARCHAR(200)  NOT NULL,
                WorkspaceName NVARCHAR(200)  NOT NULL,
                AccessToken   NVARCHAR(2000) NULL,
                ConnectedAt   DATETIME2(3)   NOT NULL DEFAULT SYSUTCDATETIME(),
                Status        NVARCHAR(20)   NOT NULL DEFAULT 'active'
            )
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'IntegrationChannel')
            CREATE TABLE dbo.IntegrationChannel (
                Id              INT IDENTITY(1,1) PRIMARY KEY,
                IntegrationId   INT            NOT NULL,
                ChannelId       NVARCHAR(200)  NOT NULL,
                ChannelName     NVARCHAR(200)  NOT NULL,
                Purpose         NVARCHAR(50)   NULL,
                WebhookUrl      NVARCHAR(2000) NULL,
                AddedAt         DATETIME2(3)   NOT NULL DEFAULT SYSUTCDATETIME()
            )
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'IntegrationDelivery')
            CREATE TABLE dbo.IntegrationDelivery (
                Id              INT IDENTITY(1,1) PRIMARY KEY,
                IntegrationId   INT            NOT NULL,
                ChannelId       NVARCHAR(200)  NULL,
                ChannelName     NVARCHAR(200)  NULL,
                ReportType      NVARCHAR(50)   NOT NULL,
                Status          NVARCHAR(20)   NOT NULL,
                SentAt          DATETIME2(3)   NOT NULL DEFAULT SYSUTCDATETIME(),
                ErrorMessage    NVARCHAR(500)  NULL,
                Reference       NVARCHAR(200)  NULL
            )
        """)
        conn.commit()
        # ── Fix review history: every Approver decision and developer resubmit ─
        # (the Fix row keeps only the latest decision; this keeps all of them).
        cur.execute("""
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'FixReview')
            CREATE TABLE dbo.FixReview (
                Id         INT IDENTITY(1,1) PRIMARY KEY,
                FixId      INT            NOT NULL,
                PrUrl      NVARCHAR(500)  NULL,
                Kind       NVARCHAR(30)   NOT NULL,
                UserId     INT            NULL,
                Comment    NVARCHAR(1000) NULL,
                CreatedAt  DATETIME2(3)   NOT NULL DEFAULT SYSUTCDATETIME()
            )
        """)
        conn.commit()
        # ── Repo Links (Auto-Fix source repo) ─────────────────────────────────
        # PathPrefix disambiguates multiple sites sharing one domain (e.g. two
        # GitHub Pages project sites both under the same *.github.io host) —
        # Domain alone isn't enough to pick the right repo for a given page_url.
        cur.execute("""
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'RepoLink')
            CREATE TABLE dbo.RepoLink (
                Id            INT IDENTITY(1,1) PRIMARY KEY,
                UserId        INT            NOT NULL,
                Domain        NVARCHAR(255)  NOT NULL,
                PathPrefix    NVARCHAR(200)  NOT NULL DEFAULT '',
                SiteUrl       NVARCHAR(500)  NOT NULL,
                RepoUrl       NVARCHAR(500)  NOT NULL,
                DefaultBranch NVARCHAR(100)  NOT NULL DEFAULT 'main',
                Framework     NVARCHAR(30)   NOT NULL DEFAULT 'react',
                Provider      NVARCHAR(20)   NOT NULL DEFAULT 'github',
                AccessToken   NVARCHAR(2000) NULL,
                ConnectedAt   DATETIME2(3)   NOT NULL DEFAULT SYSUTCDATETIME(),
                Status        NVARCHAR(20)   NOT NULL DEFAULT 'active'
            )
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.RepoLink') AND name = N'PathPrefix'
            )
            ALTER TABLE dbo.RepoLink ADD PathPrefix NVARCHAR(200) NOT NULL DEFAULT ''
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.RepoLink') AND name = N'Provider'
            )
            ALTER TABLE dbo.RepoLink ADD Provider NVARCHAR(20) NOT NULL DEFAULT 'github'
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.RepoLink') AND name = N'InstallationId'
            )
            ALTER TABLE dbo.RepoLink ADD InstallationId BIGINT NULL
        """)
        conn.commit()
        # When the access token stops working (NULL = never expires / unknown).
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.RepoLink') AND name = N'TokenExpiresAt'
            )
            ALTER TABLE dbo.RepoLink ADD TokenExpiresAt DATETIME2 NULL
        """)
        conn.commit()
        cur.execute("""
            IF EXISTS (
                SELECT 1 FROM sys.indexes
                WHERE object_id = OBJECT_ID(N'dbo.RepoLink') AND name = N'UX_RepoLink_User_Domain'
            )
            DROP INDEX UX_RepoLink_User_Domain ON dbo.RepoLink
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.indexes
                WHERE object_id = OBJECT_ID(N'dbo.RepoLink') AND name = N'UX_RepoLink_User_Domain_Path'
            )
            CREATE UNIQUE INDEX UX_RepoLink_User_Domain_Path ON dbo.RepoLink (UserId, Domain, PathPrefix)
            WHERE Status = 'active'
        """)
        conn.commit()
        # ── GitHub App installations (one row per org/account a user installed
        # the App on — a single user can install it on several orgs) ──────────
        cur.execute("""
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'GithubAppInstallation')
            CREATE TABLE dbo.GithubAppInstallation (
                Id             INT IDENTITY(1,1) PRIMARY KEY,
                UserId         INT           NOT NULL,
                InstallationId BIGINT        NOT NULL,
                AccountLogin   NVARCHAR(255) NOT NULL,
                CreatedAt      DATETIME2(3)  NOT NULL DEFAULT SYSUTCDATETIME()
            )
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.indexes
                WHERE object_id = OBJECT_ID(N'dbo.GithubAppInstallation') AND name = N'UX_GithubAppInstallation'
            )
            CREATE UNIQUE INDEX UX_GithubAppInstallation ON dbo.GithubAppInstallation (UserId, InstallationId)
        """)
        conn.commit()
        # ── GitLab OAuth connection — one per user (unlike GitHub's per-org
        # installs, this is a single personal-account-scoped grant) ───────────
        cur.execute("""
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'GitlabAppConnection')
            CREATE TABLE dbo.GitlabAppConnection (
                Id            INT IDENTITY(1,1) PRIMARY KEY,
                UserId        INT           NOT NULL UNIQUE,
                GitlabUserId  BIGINT        NOT NULL,
                GitlabUsername NVARCHAR(255) NOT NULL,
                AccessToken   NVARCHAR(MAX) NOT NULL,
                RefreshToken  NVARCHAR(MAX) NOT NULL,
                ExpiresAt     DATETIME2(3)  NOT NULL,
                CreatedAt     DATETIME2(3)  NOT NULL DEFAULT SYSUTCDATETIME()
            )
        """)
        conn.commit()
        cur.execute("""
            IF EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.GitlabAppConnection') AND name = N'AccessToken'
                AND max_length != -1
            )
            ALTER TABLE dbo.GitlabAppConnection ALTER COLUMN AccessToken NVARCHAR(MAX) NOT NULL
        """)
        conn.commit()
        cur.execute("""
            IF EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.GitlabAppConnection') AND name = N'RefreshToken'
                AND max_length != -1
            )
            ALTER TABLE dbo.GitlabAppConnection ALTER COLUMN RefreshToken NVARCHAR(MAX) NOT NULL
        """)
        conn.commit()
        # ── Bitbucket OAuth connection — one per user, same shape as
        # GitlabAppConnection (a per-user OAuth2 grant, not per-org) ──────────
        cur.execute("""
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'BitbucketAppConnection')
            CREATE TABLE dbo.BitbucketAppConnection (
                Id                INT IDENTITY(1,1) PRIMARY KEY,
                UserId            INT           NOT NULL UNIQUE,
                BitbucketAccountId NVARCHAR(255) NOT NULL,
                BitbucketUsername NVARCHAR(255) NOT NULL,
                -- MAX, not a fixed length like the other token columns —
                -- Bitbucket/Atlassian OAuth tokens are long JWTs, not short
                -- random strings, and a Fernet-encrypted one overflows
                -- NVARCHAR(2000) (found live: a real token got truncated
                -- and rejected by SQL Server's schema check).
                AccessToken       NVARCHAR(MAX) NOT NULL,
                RefreshToken      NVARCHAR(MAX) NOT NULL,
                ExpiresAt         DATETIME2(3)  NOT NULL,
                CreatedAt         DATETIME2(3)  NOT NULL DEFAULT SYSUTCDATETIME()
            )
        """)
        conn.commit()
        cur.execute("""
            IF EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.BitbucketAppConnection') AND name = N'AccessToken'
                AND max_length != -1
            )
            ALTER TABLE dbo.BitbucketAppConnection ALTER COLUMN AccessToken NVARCHAR(MAX) NOT NULL
        """)
        conn.commit()
        cur.execute("""
            IF EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.BitbucketAppConnection') AND name = N'RefreshToken'
                AND max_length != -1
            )
            ALTER TABLE dbo.BitbucketAppConnection ALTER COLUMN RefreshToken NVARCHAR(MAX) NOT NULL
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.BitbucketAppConnection') AND name = N'KnownWorkspaces'
            )
            -- Comma-separated workspace slugs this connection has ever
            -- successfully listed repos for. Bitbucket's OAuth API can't
            -- enumerate workspaces itself (see bitbucket_app_service.py) —
            -- once a workspace is found by any means (a connected repo
            -- link, or the user typing it in), it's remembered here
            -- permanently, independent of whether that repo link later gets
            -- disconnected. That repo link kept getting disconnected during
            -- testing and silently breaking the "auto-detect" path every
            -- time — this makes the detection durable instead of derived.
            ALTER TABLE dbo.BitbucketAppConnection ADD KnownWorkspaces NVARCHAR(1000) NULL
        """)
        conn.commit()
        # ── Fix attempts (Auto-Fix history) ───────────────────────────────────
        cur.execute("""
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'Fix')
            CREATE TABLE dbo.Fix (
                Id            INT IDENTITY(1,1) PRIMARY KEY,
                UserId        INT            NOT NULL,
                PageUrl       NVARCHAR(1000) NOT NULL,
                RuleId        NVARCHAR(100)  NOT NULL,
                NodeSignature NVARCHAR(64)   NULL,
                Status        NVARCHAR(20)   NOT NULL,
                BranchUrl     NVARCHAR(500)  NULL,
                ErrorMessage  NVARCHAR(1000) NULL,
                CreatedAt     DATETIME2(3)   NOT NULL DEFAULT SYSUTCDATETIME()
            )
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.Fix') AND name = N'PrUrl'
            )
            ALTER TABLE dbo.Fix ADD PrUrl NVARCHAR(500) NULL
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.Fix') AND name = N'Merged'
            )
            ALTER TABLE dbo.Fix ADD Merged BIT NOT NULL DEFAULT 0
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.Fix') AND name = N'NodeSignature'
            )
            ALTER TABLE dbo.Fix ADD NodeSignature NVARCHAR(64) NULL
        """)
        conn.commit()
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.Fix') AND name = N'PatchSignature'
            )
            ALTER TABLE dbo.Fix ADD PatchSignature NVARCHAR(64) NULL
        """)
        conn.commit()
        # Before/after screenshots + screen-reader text (JSON, see fix_proof.py)
        cur.execute("""
            IF NOT EXISTS (
                SELECT 1 FROM sys.columns
                WHERE object_id = OBJECT_ID(N'dbo.Fix') AND name = N'Proof'
            )
            ALTER TABLE dbo.Fix ADD Proof NVARCHAR(MAX) NULL
        """)
        conn.commit()
        # The Fix History list needs a few small fields from Proof, but reading
        # Proof pulls its screenshots off disk (~30 s for 171 fixes). Persisted
        # copies live in the row itself, so the list never opens Proof (2026-12-09).
        for col, path in (("ProofHelp", "$.help"), ("ProofImpact", "$.impact"), ("ProofSelector", "$.selector"),
                          ("ProofFile", "$.file"), ("ProofPages", "$.root_cause.page_count"),
                          ("ProofPagesClean", "$.root_cause.pages_clean"),
                          ("ProofPagesChecked", "$.root_cause.pages_checked"),
                          ("ProofPageFixIssues", "$.page_fix.issues"), ("ProofCrawlId", "$.root_cause.crawl_id"),
                          ("ProofWcag", None)):
            expr = f"JSON_VALUE(Proof, '{path}')" if path else "CAST(JSON_QUERY(Proof, '$.wcag') AS NVARCHAR(400))"
            cur.execute(f"""
                IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.Fix') AND name = N'{col}')
                ALTER TABLE dbo.Fix ADD {col} AS {expr} PERSISTED
            """)
        conn.commit()
        # Compliance audit trail: who approved / merged the PR and when,
        # refreshed from the git provider (see app._refresh_fix_reviews).
        for col, typ in (("PrState", "NVARCHAR(20)"), ("MergedBy", "NVARCHAR(200)"),
                         ("MergedAt", "NVARCHAR(40)"), ("ApprovedBy", "NVARCHAR(500)"),
                         ("ApprovedAt", "NVARCHAR(40)"),
                         # In-tool approval by an Approver account (pending / approved / rejected).
                         ("ApprovalStatus", "NVARCHAR(20)"), ("ReviewedBy", "INT"),
                         ("ReviewedAt", "DATETIME2(3)"), ("ReviewComment", "NVARCHAR(1000)")):
            cur.execute(f"""
                IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.Fix') AND name = N'{col}')
                ALTER TABLE dbo.Fix ADD {col} {typ} NULL
            """)
        conn.commit()
        # ── API keys (machine-to-machine auth, e.g. CI pipelines — a scoped
        # credential that isn't a human's login, unlike a JWT from /auth/login) ──
        cur.execute("""
            IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'ApiKey')
            CREATE TABLE dbo.ApiKey (
                Id         INT IDENTITY(1,1) PRIMARY KEY,
                UserId     INT            NOT NULL,
                Label      NVARCHAR(200)  NOT NULL,
                KeyHash    CHAR(64)       NOT NULL UNIQUE,
                KeyPrefix  NVARCHAR(12)   NOT NULL,
                CreatedAt  DATETIME2(3)   NOT NULL DEFAULT SYSUTCDATETIME(),
                LastUsedAt DATETIME2(3)   NULL,
                RevokedAt  DATETIME2(3)   NULL
            )
        """)
        conn.commit()
    finally:
        conn.close()


def init_db() -> None:
    """
    Create the database and ScanHistory table if they do not exist.
    Call this at app startup. Safe to call multiple times.
    """
    global _INIT_DONE, _INIT_ERROR
    if not _CONNECTION_STRING:
        _INIT_ERROR = "MSSQL_CONN_STR is not set"
        logger.warning("MSSQL_CONN_STR not set — scan history will not be persisted. Set it to create ADA_DB and table automatically.")
        return
    if _INIT_DONE:
        return
    try:
        logger.info("Creating database and table if needed...")
        try:
            # Preferred path for existing deployments: connect directly to ADA_DB
            # and create only the table if it is missing.
            _ensure_table()
        except Exception:
            # Fallback for fresh environments where the database itself does not exist yet.
            _ensure_database()
            _ensure_table()
        _INIT_DONE = True
        _INIT_ERROR = ""
        logger.info("Database and table ready.")
        reset_orphaned_jobs()
    except Exception as e:
        _INIT_ERROR = str(e)
        logger.exception("Database initialization failed: %s", e)
        _INIT_DONE = True  # Avoid repeated log spam


def create_user(first_name: str, last_name: str, email: str, password_hash: str) -> dict:
    """Insert a new user and return their record. Raises ValueError on duplicate email."""
    conn = _conn()
    try:
        cur = conn.cursor()
        # This table's actual live schema predates FirstName/LastName-based
        # accounts — it still carries a NOT NULL Username column from an
        # older auth design that current code never reads. Nothing else
        # depends on its value, so the email's local part is just a
        # reasonable, always-available fallback to satisfy the constraint.
        username = email.split("@")[0]
        # CreatedAt (distinct from the newer CreatedAtUtc column below) is
        # another NOT NULL holdover from that same older schema, with no
        # default constraint of its own on this live table.
        cur.execute(
            """
            INSERT INTO dbo.Users (Username, FirstName, LastName, Email, PasswordHash, CreatedAt)
            OUTPUT INSERTED.Id, INSERTED.FirstName, INSERTED.LastName,
                   INSERTED.Email, INSERTED.CreatedAtUtc
            VALUES (?, ?, ?, ?, ?, SYSUTCDATETIME())
            """,
            username, first_name, last_name, email, password_hash,
        )
        row = cur.fetchone()
        conn.commit()
        return {
            "id": row[0],
            "firstName": row[1],
            "lastName": row[2],
            "email": row[3],
            "createdAtUtc": _ts(row[4]),
        }
    except Exception as e:
        if "UX_Users_Email" in str(e) or "unique" in str(e).lower() or "duplicate" in str(e).lower():
            raise ValueError("email_already_registered")
        raise
    finally:
        conn.close()


def get_user_by_email(email: str) -> dict | None:
    """Return the user row for the given email, or None if not found."""
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute(
            """SELECT Id, FirstName, LastName, Email, PasswordHash, IsActive, CreatedAtUtc,
                      ISNULL(EmailVerified, 0) AS EmailVerified
               FROM dbo.Users WHERE Email = ?""",
            email,
        )
        row = cur.fetchone()
        if not row:
            return None
        return {
            "id": row[0],
            "firstName": row[1],
            "lastName": row[2],
            "email": row[3],
            "passwordHash": row[4],
            "isActive": bool(row[5]),
            "createdAtUtc": _ts(row[6]),
            "emailVerified": bool(row[7]),
        }
    finally:
        conn.close()


def get_user_by_id(user_id: int) -> dict | None:
    """Return the user row for the given id, or None if not found."""
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT Id, FirstName, LastName, Email, IsActive, CreatedAtUtc FROM dbo.Users WHERE Id = ?",
            user_id,
        )
        row = cur.fetchone()
        if not row:
            return None
        return {
            "id": row[0],
            "firstName": row[1],
            "lastName": row[2],
            "email": row[3],
            "isActive": bool(row[4]),
            "createdAtUtc": _ts(row[5]),
        }
    finally:
        conn.close()


def set_verify_token(user_id: int, token: str, expiry_utc) -> None:
    """Store an email-verification token and its expiry on the given user."""
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute(
            "UPDATE dbo.Users SET VerifyToken = ?, VerifyTokenExpiry = ? WHERE Id = ?",
            token, expiry_utc, user_id,
        )
        conn.commit()
    finally:
        conn.close()


def get_user_by_verify_token(token: str) -> dict | None:
    """Return the user whose VerifyToken matches and has not yet expired, or None."""
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute(
            """SELECT Id, FirstName, LastName, Email, ISNULL(EmailVerified, 0),
                      VerifyTokenExpiry
               FROM dbo.Users
               WHERE VerifyToken = ? AND VerifyTokenExpiry > GETUTCDATE()""",
            token,
        )
        row = cur.fetchone()
        if not row:
            return None
        return {
            "id": row[0],
            "firstName": row[1],
            "lastName": row[2],
            "email": row[3],
            "emailVerified": bool(row[4]),
            "verifyTokenExpiry": _ts(row[5]),
        }
    finally:
        conn.close()


def mark_email_verified(user_id: int) -> None:
    """Set EmailVerified = 1, record the timestamp, and clear the token."""
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute(
            """UPDATE dbo.Users
               SET EmailVerified = 1,
                   EmailVerifiedAt = GETUTCDATE(),
                   VerifyToken = NULL,
                   VerifyTokenExpiry = NULL
               WHERE Id = ?""",
            user_id,
        )
        conn.commit()
    finally:
        conn.close()


def get_verify_token_issued_at(user_id: int):
    """Return VerifyTokenExpiry for rate-limiting resend requests, or None."""
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT VerifyTokenExpiry FROM dbo.Users WHERE Id = ?",
            user_id,
        )
        row = cur.fetchone()
        return row[0] if row else None
    finally:
        conn.close()


def set_reset_token(user_id: int, token: str, expiry_utc) -> None:
    """Store a password-reset token and its expiry on the given user."""
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute(
            "UPDATE dbo.Users SET ResetToken = ?, ResetTokenExpiry = ? WHERE Id = ?",
            token, expiry_utc, user_id,
        )
        conn.commit()
    finally:
        conn.close()


def get_user_by_reset_token(token: str) -> dict | None:
    """Return the user whose ResetToken matches and has not yet expired, or None."""
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute(
            """SELECT Id, FirstName, LastName, Email, ResetTokenExpiry
               FROM dbo.Users
               WHERE ResetToken = ? AND ResetTokenExpiry > GETUTCDATE()""",
            token,
        )
        row = cur.fetchone()
        if not row:
            return None
        return {
            "id": row[0],
            "firstName": row[1],
            "lastName": row[2],
            "email": row[3],
            "resetTokenExpiry": _ts(row[4]),
        }
    finally:
        conn.close()


def reset_user_password(user_id: int, password_hash: str) -> None:
    """Update the user's password hash and clear the reset token."""
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute(
            """UPDATE dbo.Users
               SET PasswordHash = ?,
                   ResetToken = NULL,
                   ResetTokenExpiry = NULL
               WHERE Id = ?""",
            password_hash, user_id,
        )
        conn.commit()
    finally:
        conn.close()


def get_reset_token_issued_at(user_id: int):
    """Return ResetTokenExpiry for rate-limiting forgot-password requests, or None."""
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT ResetTokenExpiry FROM dbo.Users WHERE Id = ?",
            user_id,
        )
        row = cur.fetchone()
        return row[0] if row else None
    finally:
        conn.close()


# Rows created after this are this process's own (a new crawl writes its
# 'pending' row before the queue starts), so the restart reset leaves them alone.
_PROCESS_STARTED_UTC = datetime.utcnow()


def reset_interrupted_crawls() -> int:
    """Crawls still 'running'/'pending' when an in-memory queue starts were cut
    off by a restart (their threads died with the old process): mark them
    cancelled, keeping the pages already scanned. Only call it with the
    in-memory queue; with Redis, workers in other processes may still run them."""
    if not is_enabled() or _INIT_ERROR:
        return 0
    try:
        conn = _conn()
        try:
            with conn.cursor() as cur:
                cur.execute("""
                    UPDATE dbo.CrawlJob
                    SET    Status = 'cancelled', EndedAt = GETUTCDATE(),
                           FailureReason = 'Stopped: the server restarted while this crawl was running'
                    WHERE  Status IN ('running', 'pending') AND CreatedAt < ?
                """, _PROCESS_STARTED_UTC)
                count = cur.rowcount
            conn.commit()
            if count:
                logger.warning("Marked %d crawl(s) cut off by a restart as cancelled", count)
            return count
        finally:
            conn.close()
    except Exception:
        logger.exception("Failed to reset interrupted crawls")
        return 0


def reset_orphaned_jobs(stale_seconds: int = 600) -> int:
    """
    Mark ScanJobs rows stuck in 'running' for longer than stale_seconds as 'failed'.
    Protects against jobs that were running when the worker process crashed.
    Safe to call multiple times; only affects rows genuinely past the stale window.
    Returns the number of rows updated.
    """
    if not is_enabled() or _INIT_ERROR:
        return 0
    try:
        conn = _conn()
        try:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE dbo.ScanJobs
                    SET    Status        = 'failed',
                           FailureReason = 'Worker process crashed or restarted before job completed',
                           EndedAt       = GETUTCDATE()
                    WHERE  Status = 'running'
                      AND  StartedAt < DATEADD(SECOND, ?, GETUTCDATE())
                    """,
                    (-stale_seconds,),
                )
                count = cur.rowcount
            conn.commit()
            if count:
                logger.warning("Reset %d orphaned 'running' job(s) to 'failed'", count)
            return count
        finally:
            conn.close()
    except Exception:
        logger.exception("Failed to reset orphaned jobs")
        return 0


def _row_to_dict(row):
    if row is None:
        return None
    return {
        "job_id": row.JobId,
        "url": row.Url,
        "status": row.Status,
        "worker_name": row.WorkerName,
        "attempt": row.Attempt,
        "created_at": _ts(row.CreatedAt),
        "started_at": _ts(row.StartedAt),
        "ended_at": _ts(row.EndedAt),
        "duration_seconds": row.DurationSeconds,
        "failure_reason": row.FailureReason,
        "result_payload": json.loads(row.ResultPayload) if row.ResultPayload else None,
        "metadata": json.loads(row.Metadata) if row.Metadata else None,
    }


def save_scan_job(
    job_id: str,
    url: str,
    metadata: dict | None = None,
    status: str = "pending",
    created_at: str | None = None,
    attempt: int = 0,
    worker_name: str | None = None,
) -> None:
    if not is_enabled() or _INIT_ERROR:
        return
    metadata_json = json.dumps(metadata or {})
    created_at = created_at or datetime.utcnow().isoformat(timespec="milliseconds") + "Z"
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                IF EXISTS (SELECT 1 FROM dbo.ScanJobs WHERE JobId = ?)
                UPDATE dbo.ScanJobs
                SET Url = ?, Status = ?, WorkerName = ?, Attempt = ?, CreatedAt = ?, Metadata = ?
                WHERE JobId = ?
                ELSE
                INSERT INTO dbo.ScanJobs (JobId, Url, Status, WorkerName, Attempt, CreatedAt, Metadata)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (job_id, url, status, worker_name, attempt, created_at, metadata_json, job_id, job_id, url, status, worker_name, attempt, created_at, metadata_json),
            )
        conn.commit()
    finally:
        conn.close()


def update_scan_job_status(
    job_id: str,
    status: str,
    started_at: str | None = None,
    ended_at: str | None = None,
    duration_seconds: float | None = None,
    failure_reason: str | None = None,
    result_payload: dict | None = None,
    worker_name: str | None = None,
    attempt: int | None = None,
) -> None:
    if not is_enabled() or _INIT_ERROR:
        return
    updates = ["Status = ?"]
    params = [status]
    if started_at is not None:
        updates.append("StartedAt = ?")
        params.append(started_at)
    if ended_at is not None:
        updates.append("EndedAt = ?")
        params.append(ended_at)
    if duration_seconds is not None:
        updates.append("DurationSeconds = ?")
        params.append(duration_seconds)
    if failure_reason is not None:
        updates.append("FailureReason = ?")
        params.append(failure_reason)
    if result_payload is not None:
        updates.append("ResultPayload = ?")
        params.append(json.dumps(result_payload))
    if worker_name is not None:
        updates.append("WorkerName = ?")
        params.append(worker_name)
    if attempt is not None:
        updates.append("Attempt = ?")
        params.append(attempt)

    params.append(job_id)
    sql = f"UPDATE dbo.ScanJobs SET {', '.join(updates)} WHERE JobId = ?"
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(sql, params)
        conn.commit()
    finally:
        conn.close()


def get_scan_job(job_id: str) -> dict | None:
    if not is_enabled() or _INIT_ERROR:
        return None
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT * FROM dbo.ScanJobs WHERE JobId = ?",
                (job_id,),
            )
            row = cur.fetchone()
        return _row_to_dict(row)
    finally:
        conn.close()


def save_scan_history(result: dict, limit: int = 500, user_id: int | None = None) -> int | None:
    """
    Insert one row into dbo.ScanHistory with full result JSON for later retrieval.
    Returns the auto-assigned Id of the inserted row (used by the crawler to link
    CrawlPage.ScanHistoryId). Returns None if persistence is disabled or insert fails.
    result: dict from process_url() with keys axeResult, url, usedFallback.
    """
    axe = (result or {}).get("axeResult") or {}
    passes = len(axe.get("passes") or [])
    violations = len(axe.get("violations") or [])
    total = passes + violations
    pass_rate = round(passes / total * 100) if total else 0
    score = _compute_scan_score(result)
    timestamp = axe.get("timestamp") or datetime.utcnow().isoformat(timespec="milliseconds") + "Z"
    url = (axe.get("url") or result.get("url") or "").strip()
    used_fallback = bool(result.get("usedFallback"))
    include_best_practices = bool(result.get("includeBestPractices"))
    payload_json = json.dumps(result) if result else None
    breakdown_json = json.dumps(_scan_breakdown(result)) if result else None
    rule_counts_json = json.dumps(_rule_counts(result)) if result else None

    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO dbo.ScanHistory
                    (Url, TimestampUtc, Passes, Violations, PassRate, Score, UsedFallback, IncludeBestPractices, ResultPayload, Breakdown, RuleCounts, UserId)
                OUTPUT INSERTED.Id
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (url, timestamp, passes, violations, pass_rate, score,
                 1 if used_fallback else 0, 1 if include_best_practices else 0, payload_json, breakdown_json, rule_counts_json, user_id),
            )
            row = cur.fetchone()
            new_id = int(row[0]) if row and row[0] is not None else None
        conn.commit()
        return new_id
    finally:
        conn.close()


def get_scan_result(scan_id: int) -> dict | None:
    """
    Return the full stored result for a scan (same shape as process_url output).
    Returns None if scan_id not found or ResultPayload is null/empty.
    """
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT ResultPayload FROM dbo.ScanHistory WHERE Id = ?",
                (scan_id,),
            )
            row = cur.fetchone()
        if not row or not row.ResultPayload:
            return None
        return json.loads(row.ResultPayload)
    except (json.JSONDecodeError, TypeError):
        return None
    finally:
        conn.close()


def _safe_json(text):
    try:
        return json.loads(text) if text else None
    except (TypeError, ValueError):
        return None


def _wcag_level(tags) -> str:
    """Conformance level of one axe rule from its tags (AA wins over A when both appear)."""
    t = set(tags or [])
    if t & {"wcag2aaa", "wcag21aaa"}:
        return "aaa"
    if t & {"wcag2aa", "wcag21aa", "wcag22aa"}:
        return "aa"
    if t & {"wcag2a", "wcag21a"}:
        return "a"
    return "best_practice"


def _rule_counts(result: dict) -> dict:
    """Affected elements by impact, by rule and by WCAG tag, for the violation summary."""
    severity = {"critical": 0, "serious": 0, "moderate": 0, "minor": 0}
    rules: dict[str, int] = {}
    tags: dict[str, int] = {}
    axe = (result or {}).get("axeResult") if isinstance(result, dict) else None
    for v in (axe.get("violations") or []) if isinstance(axe, dict) else []:
        if not isinstance(v, dict):
            continue
        impact = (v.get("impact") or "minor").lower()
        n = max(len(v.get("nodes") or []), 1)
        severity[impact if impact in severity else "minor"] += n
        rule_id = v.get("id") or "unknown"
        rules[rule_id] = rules.get(rule_id, 0) + n
        for tag in v.get("tags") or []:
            if isinstance(tag, str) and tag.lower().startswith("wcag"):
                tags[tag] = tags.get(tag, 0) + n
    return {"severity": severity, "rules": rules, "tags": tags}


def _scan_breakdown(result: dict) -> dict:
    """Rule (and element) counts by impact and WCAG level, plus axe's 'needs review' (incomplete)
    count — the numbers Scan History trends chart without re-reading the payload."""
    axe = (result or {}).get("axeResult") or {}
    impact = {"critical": 0, "serious": 0, "moderate": 0, "minor": 0}
    nodes = dict(impact)  # affected elements by impact, for the dashboard trends
    level = {"a": 0, "aa": 0, "aaa": 0, "best_practice": 0}
    for v in axe.get("violations") or []:
        key = (v.get("impact") or "minor").lower()
        key = key if key in impact else "minor"
        impact[key] += 1
        nodes[key] += max(len(v.get("nodes") or []), 1)
        level[_wcag_level(v.get("tags"))] += 1
    return {"impact": impact, "nodes": nodes, "level": level, "review": len(axe.get("incomplete") or [])}


def get_scan_history(limit: int = 500):
    """
    Return list of scan summary dicts from dbo.ScanHistory, newest first.
    Each dict: id, url, timestamp, passes, violations, passRate, usedFallback.
    """
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT TOP (?) Id, Url, TimestampUtc, Passes, Violations, PassRate, Score, UsedFallback, IncludeBestPractices, Breakdown
                FROM dbo.ScanHistory
                ORDER BY TimestampUtc DESC
                """,
                (limit,),
            )
            rows = cur.fetchall()
        out = []
        for r in rows:
            ts = _ts(r.TimestampUtc)
            out.append({
                "id": f"SCAN-{r.Id}",
                "url": r.Url or "",
                "timestamp": ts,
                "passes": r.Passes,
                "violations": r.Violations,
                "passRate": r.PassRate,
                "score": r.Score if r.Score is not None else r.PassRate,
                "usedFallback": bool(r.UsedFallback),
                "includeBestPractices": bool(getattr(r, "IncludeBestPractices", 0)),
                "breakdown": _safe_json(getattr(r, "Breakdown", None)),
            })
        return out
    finally:
        conn.close()


def _compute_scan_score(result: dict) -> int:
    from services.scoring import score_violations
    return score_violations(((result or {}).get('axeResult') or {}).get('violations'))


def get_prev_scan_summary_for_url(url: str) -> dict | None:
    """
    Return the most recent *previous* scan summary for a URL.
    Fetches the two most recent scans for the URL (across http/https and
    trailing-slash variants); the second row is the previous scan.
    Returns None when fewer than two scans exist for this URL.
    """
    from urllib.parse import urlparse
    url = (url or '').strip()
    try:
        p = urlparse(url)
        host_path = p.netloc.lower() + p.path.lower().rstrip('/')
    except Exception:
        host_path = url.lower().rstrip('/')

    url_http  = 'http://'  + host_path
    url_https = 'https://' + host_path
    variants = (url_http, url_http + '/', url_https, url_https + '/')
    placeholders = ','.join(['?'] * len(variants))

    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                SELECT TOP 2 Id, Url, TimestampUtc, Violations, ResultPayload
                FROM dbo.ScanHistory
                WHERE LOWER(Url) IN ({placeholders})
                ORDER BY TimestampUtc DESC
                """,
                variants,
            )
            rows = cur.fetchall()

        if len(rows) < 2:
            return None

        prev = rows[1]
        ts = _ts(prev.TimestampUtc)

        score = 0
        try:
            if prev.ResultPayload:
                score = _compute_scan_score(json.loads(prev.ResultPayload))
        except Exception:
            pass

        return {
            'score': score,
            'totalViolations': prev.Violations or 0,
            'url': prev.Url or '',
            'timestamp': ts,
        }
    finally:
        conn.close()


# ── Trend aggregation ─────────────────────────────────────────────────────────

_TREND_SQL: dict[str, str] = {
    "daily": """
        SELECT
            CAST(TimestampUtc AS DATE)                   AS BucketDate,
            COUNT(*)                                      AS ScanCount,
            AVG(CAST(PassRate AS FLOAT))                  AS AvgPassRate,
            SUM(Violations)                               AS TotalViolations,
            SUM(Passes)                                   AS TotalPasses
        FROM dbo.ScanHistory
        WHERE TimestampUtc >= ? AND TimestampUtc < ?
        GROUP BY CAST(TimestampUtc AS DATE)
        ORDER BY BucketDate ASC
    """,
    "weekly": """
        SELECT
            MIN(CAST(TimestampUtc AS DATE))               AS BucketDate,
            COUNT(*)                                      AS ScanCount,
            AVG(CAST(PassRate AS FLOAT))                  AS AvgPassRate,
            SUM(Violations)                               AS TotalViolations,
            SUM(Passes)                                   AS TotalPasses
        FROM dbo.ScanHistory
        WHERE TimestampUtc >= ? AND TimestampUtc < ?
        GROUP BY YEAR(TimestampUtc), DATEPART(week, TimestampUtc)
        ORDER BY MIN(CAST(TimestampUtc AS DATE)) ASC
    """,
    "monthly": """
        SELECT
            CAST(DATEFROMPARTS(YEAR(TimestampUtc), MONTH(TimestampUtc), 1) AS DATE) AS BucketDate,
            COUNT(*)                                      AS ScanCount,
            AVG(CAST(PassRate AS FLOAT))                  AS AvgPassRate,
            SUM(Violations)                               AS TotalViolations,
            SUM(Passes)                                   AS TotalPasses
        FROM dbo.ScanHistory
        WHERE TimestampUtc >= ? AND TimestampUtc < ?
        GROUP BY YEAR(TimestampUtc), MONTH(TimestampUtc)
        ORDER BY YEAR(TimestampUtc) ASC, MONTH(TimestampUtc) ASC
    """,
}

_SUMMARY_SQL = """
    SELECT
        COUNT(*)                      AS TotalScans,
        AVG(CAST(PassRate AS FLOAT))  AS AvgPassRate,
        SUM(Violations)               AS TotalViolations,
        SUM(Passes)                   AS TotalPasses
    FROM dbo.ScanHistory
    WHERE TimestampUtc >= ? AND TimestampUtc < ?
"""


def get_scan_trends(
    granularity: str = "daily",
    start_date: str | None = None,
    end_date: str | None = None,
) -> dict:
    """
    Return time-bucketed scan aggregates for the trends dashboard.

    granularity: 'daily' | 'weekly' | 'monthly'
    start_date:  YYYY-MM-DD, inclusive (default: 30 days ago)
    end_date:    YYYY-MM-DD, inclusive (default: today)

    Returns {"data": [...], "summary": {...} | None}
    Each data item: date, scan_count, avg_pass_rate, total_violations, total_passes
    """
    if not is_enabled() or _INIT_ERROR:
        return {"data": [], "summary": None}
    if granularity not in _TREND_SQL:
        granularity = "daily"

    today = date.today()

    try:
        start = date.fromisoformat(start_date) if start_date else today - timedelta(days=30)
    except ValueError:
        start = today - timedelta(days=30)

    try:
        # end_date is inclusive from the caller's perspective; SQL uses strict <
        end = (date.fromisoformat(end_date) + timedelta(days=1)) if end_date else (today + timedelta(days=1))
    except ValueError:
        end = today + timedelta(days=1)

    start_str = start.isoformat()
    end_str = end.isoformat()

    conn = _conn()
    try:
        data: list[dict] = []
        with conn.cursor() as cur:
            cur.execute(_TREND_SQL[granularity], (start_str, end_str))
            for r in cur.fetchall():
                bucket = r[0]
                data.append({
                    "date": _ts(bucket),
                    "scan_count": int(r[1] or 0),
                    "avg_pass_rate": round(float(r[2] or 0), 1),
                    "total_violations": int(r[3] or 0),
                    "total_passes": int(r[4] or 0),
                })

        summary = None
        with conn.cursor() as cur:
            cur.execute(_SUMMARY_SQL, (start_str, end_str))
            row = cur.fetchone()
        if row and row[0]:
            summary = {
                "total_scans": int(row[0] or 0),
                "avg_pass_rate": round(float(row[1] or 0), 1),
                "total_violations": int(row[2] or 0),
                "total_passes": int(row[3] or 0),
            }

        # Per-day severity breakdown (critical/serious/moderate/minor): element
        # counts from each scan's small Breakdown, not its multi-MB payload
        # (30 days was 2.7 GB read per dashboard load: 21s, 2026-11-05). A scan
        # saved before Breakdown had "nodes" gets it computed once and stored.
        # Only meaningful at daily granularity — matching SQL Server's own
        # week/month bucketing exactly in Python isn't worth the risk for a path
        # the trends dashboard doesn't currently request.
        if granularity == "daily" and data:
            severity_by_date: dict[str, dict[str, int]] = {}
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT Id, CAST(TimestampUtc AS DATE), Breakdown FROM dbo.ScanHistory"
                    " WHERE TimestampUtc >= ? AND TimestampUtc < ?",
                    (start_str, end_str),
                )
                rows = cur.fetchall()
                for scan_id, bucket_date, breakdown_raw in rows:
                    nodes = (_safe_json(breakdown_raw) or {}).get("nodes")
                    if nodes is None:
                        cur.execute("SELECT ResultPayload FROM dbo.ScanHistory WHERE Id = ?", (scan_id,))
                        breakdown = _scan_breakdown(_safe_json(cur.fetchone()[0]) or {})
                        cur.execute("UPDATE dbo.ScanHistory SET Breakdown = ? WHERE Id = ?",
                                    (json.dumps(breakdown), scan_id))
                        conn.commit()
                        nodes = breakdown["nodes"]
                    bucket = severity_by_date.setdefault(
                        bucket_date.isoformat(), {"critical": 0, "serious": 0, "moderate": 0, "minor": 0}
                    )
                    for impact in bucket:
                        bucket[impact] += nodes.get(impact, 0)
            for item in data:
                sev = severity_by_date.get(
                    (item["date"] or "")[:10], {"critical": 0, "serious": 0, "moderate": 0, "minor": 0}
                )
                item.update(sev)

        return {"data": data, "summary": summary}
    finally:
        conn.close()


# ── Crawler persistence ────────────────────────────────────────────────────────

def _ts(value) -> str | None:
    """Convert a datetime to an ISO string (UTC) or return None.

    Every datetime stored by this module is UTC (GETUTCDATE() / datetime.now
    (timezone.utc)), but pyodbc returns DATETIME2 columns as timezone-naive —
    so without this, the ISO string carries no timezone marker and a browser's
    `new Date(...)` silently reinterprets it as *local* time instead of UTC,
    shifting every displayed date/time by the viewer's UTC offset (e.g. a
    schedule computed to fire in 1 hour could render as already overdue)."""
    if value is None:
        return None
    if not hasattr(value, "isoformat"):
        return str(value)
    # Plain date objects (as opposed to datetime) have no tzinfo/timezone
    # concept at all — only attach the UTC marker to actual datetimes.
    if isinstance(value, datetime) and value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.isoformat()


def save_crawl_job(
    crawl_id: str,
    root_url: str,
    max_depth: int,
    max_pages: int,
    rq_job_id: str | None = None,
    status: str = "pending",
    created_at: str | None = None,
    notify_email: str | None = None,
    metadata: dict | None = None,
    user_id: int | None = None,
) -> None:
    if not is_enabled() or _INIT_ERROR:
        return
    created_at = created_at or datetime.utcnow().isoformat(timespec="milliseconds") + "Z"
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO dbo.CrawlJob
                    (CrawlId, RQJobId, RootUrl, Status, MaxDepth, MaxPages, CreatedAt, NotifyEmail, Metadata, UserId)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (crawl_id, rq_job_id, root_url, status, max_depth, max_pages,
                 created_at, notify_email, json.dumps(metadata or {}), user_id),
            )
        conn.commit()
    finally:
        conn.close()


def update_crawl_job_status(
    crawl_id: str,
    status: str,
    started_at: str | None = None,
    ended_at: str | None = None,
    duration_seconds: float | None = None,
    failure_reason: str | None = None,
) -> None:
    if not is_enabled() or _INIT_ERROR:
        return
    updates = ["Status = ?"]
    params: list = [status]
    if started_at is not None:
        updates.append("StartedAt = ?")
        params.append(started_at)
    if ended_at is not None:
        updates.append("EndedAt = ?")
        params.append(ended_at)
    if duration_seconds is not None:
        updates.append("DurationSeconds = ?")
        params.append(duration_seconds)
    if failure_reason is not None:
        updates.append("FailureReason = ?")
        params.append(failure_reason)
    params.append(crawl_id)
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                f"UPDATE dbo.CrawlJob SET {', '.join(updates)} WHERE CrawlId = ?",
                params,
            )
        conn.commit()
    finally:
        conn.close()


def get_crawl_job_status(crawl_id: str) -> str | None:
    if not is_enabled() or _INIT_ERROR:
        return None
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT Status FROM dbo.CrawlJob WHERE CrawlId = ?", (crawl_id,))
            row = cur.fetchone()
            return row.Status if row else None
    finally:
        conn.close()


def update_crawl_job_progress(
    crawl_id: str,
    total_discovered: int | None = None,
    total_scanned: int | None = None,
    total_failed: int | None = None,
) -> None:
    if not is_enabled() or _INIT_ERROR:
        return
    updates: list[str] = []
    params: list = []
    if total_discovered is not None:
        updates.append("TotalDiscovered = ?")
        params.append(total_discovered)
    if total_scanned is not None:
        updates.append("TotalScanned = ?")
        params.append(total_scanned)
    if total_failed is not None:
        updates.append("TotalFailed = ?")
        params.append(total_failed)
    if not updates:
        return
    params.append(crawl_id)
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                f"UPDATE dbo.CrawlJob SET {', '.join(updates)} WHERE CrawlId = ?",
                params,
            )
        conn.commit()
    finally:
        conn.close()


def get_crawl_job(crawl_id: str) -> dict | None:
    if not is_enabled() or _INIT_ERROR:
        return None
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT * FROM dbo.CrawlJob WHERE CrawlId = ?",
                (crawl_id,),
            )
            row = cur.fetchone()
        if not row:
            return None
        meta = {}
        try:
            if row.Metadata:
                meta = json.loads(row.Metadata)
        except Exception:
            pass
        return {
            "crawl_id": row.CrawlId,
            "rq_job_id": row.RQJobId,
            "root_url": row.RootUrl,
            "status": row.Status,
            "max_depth": row.MaxDepth,
            "max_pages": row.MaxPages,
            "total_discovered": row.TotalDiscovered,
            "total_scanned": row.TotalScanned,
            "total_failed": row.TotalFailed,
            "created_at": _ts(row.CreatedAt),
            "started_at": _ts(row.StartedAt),
            "ended_at": _ts(row.EndedAt),
            "duration_seconds": row.DurationSeconds,
            "failure_reason": row.FailureReason,
            "notify_email": row.NotifyEmail,
            "site_score": meta.get("site_score"),
            "avg_pass_rate": meta.get("avg_pass_rate"),
            "total_violations": meta.get("total_violations"),
            "login": meta.get("login"),  # login page + username for Re-crawl; never the password
            "assisted": bool(meta.get("assisted")),
            "pair": meta.get("pair"),  # the linked signed-out / logged-in crawl
            "extra_urls": meta.get("extra_urls") or [],  # "Pages to include", for Re-crawl
        }
    finally:
        conn.close()


def save_crawl_page(
    crawl_id: str,
    url: str,
    normalized_url: str,
    parent_url: str | None,
    depth: int,
    status: str = "running",
    via: str | None = None,
) -> int:
    """Insert a CrawlPage row and return its auto-increment Id (-1 if disabled)."""
    if not is_enabled() or _INIT_ERROR:
        return -1
    discovered_at = datetime.utcnow().isoformat(timespec="milliseconds") + "Z"
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO dbo.CrawlPage
                    (CrawlId, Url, NormalizedUrl, ParentUrl, Depth, Status, DiscoveredAt, Via)
                OUTPUT INSERTED.Id
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (crawl_id, url[:2048], normalized_url[:2048],
                 parent_url[:2048] if parent_url else None,
                 depth, status, discovered_at, via[:200] if via else None),
            )
            row = cur.fetchone()
            page_id = int(row[0]) if row and row[0] is not None else -1
        conn.commit()
        return page_id
    finally:
        conn.close()


def update_crawl_page(
    page_id: int,
    status: str,
    passes: int | None = None,
    violations: int | None = None,
    pass_rate: int | None = None,
    score: int | None = None,
    scan_history_id: int | None = None,
    scanned_at: str | None = None,
    failure_reason: str | None = None,
    result_payload: str | None = None,
    section: str | None = None,
) -> None:
    if not is_enabled() or _INIT_ERROR or page_id < 0:
        return
    updates = ["Status = ?"]
    params: list = [status]
    if passes is not None:
        updates.append("Passes = ?")
        params.append(passes)
    if violations is not None:
        updates.append("Violations = ?")
        params.append(violations)
    if pass_rate is not None:
        updates.append("PassRate = ?")
        params.append(pass_rate)
    if score is not None:
        updates.append("Score = ?")
        params.append(score)
    if scan_history_id is not None:
        updates.append("ScanHistoryId = ?")
        params.append(scan_history_id)
    if scanned_at is not None:
        updates.append("ScannedAt = ?")
        params.append(scanned_at)
    if failure_reason is not None:
        updates.append("FailureReason = ?")
        params.append(failure_reason)
    if result_payload is not None:
        updates.append("ResultPayload = ?")
        params.append(result_payload)
    if section is not None:
        updates.append("Section = ?")
        params.append(section)
    params.append(page_id)
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                f"UPDATE dbo.CrawlPage SET {', '.join(updates)} WHERE Id = ?",
                params,
            )
        conn.commit()
    finally:
        conn.close()


def get_crawl_pages(crawl_id: str) -> list[dict]:
    if not is_enabled() or _INIT_ERROR:
        return []
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT Id, CrawlId, Url, NormalizedUrl, ParentUrl, Depth, Status,
                       ScanHistoryId, Passes, Violations, PassRate, Score,
                       DiscoveredAt, ScannedAt, FailureReason, Section, Via
                FROM dbo.CrawlPage
                WHERE CrawlId = ?
                ORDER BY Id ASC
                """,
                (crawl_id,),
            )
            rows = cur.fetchall()
        return [
            {
                "id": r.Id,
                "crawl_id": r.CrawlId,
                "url": r.Url,
                "normalized_url": r.NormalizedUrl,
                "parent_url": r.ParentUrl,
                "depth": r.Depth,
                "status": r.Status,
                "scan_history_id": f"SCAN-{r.ScanHistoryId}" if r.ScanHistoryId else None,
                "passes": r.Passes,
                "violations": r.Violations,
                "pass_rate": r.PassRate,
                "score": r.Score if r.Score is not None else r.PassRate,
                "discovered_at": _ts(r.DiscoveredAt),
                "scanned_at": _ts(r.ScannedAt),
                "failure_reason": r.FailureReason,
                "section": r.Section,
                "via": r.Via,
            }
            for r in rows
        ]
    finally:
        conn.close()


def get_crawl_page_result(crawl_id: str, page_id: int) -> dict | None:
    """Stored scan result (process_url shape) for one crawled page. Crawls keep
    it on CrawlPage.ResultPayload; older rows linked a ScanHistory row instead."""
    if not is_enabled() or _INIT_ERROR:
        return None
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT ResultPayload, ScanHistoryId FROM dbo.CrawlPage WHERE CrawlId = ? AND Id = ?",
                (crawl_id, page_id),
            )
            row = cur.fetchone()
    finally:
        conn.close()
    if not row:
        return None
    if row.ResultPayload:
        try:
            return json.loads(row.ResultPayload)
        except (TypeError, ValueError):
            return None
    return get_scan_result(row.ScanHistoryId) if row.ScanHistoryId else None


def get_all_crawl_jobs(limit: int = 25) -> list[dict]:
    """
    Return recent crawl jobs ordered by CreatedAt DESC.
    Each dict: crawl_id, root_url, status, total_scanned, total_failed,
               created_at, ended_at, duration_seconds.
    Returns empty list when persistence is disabled or no rows exist.
    """
    if not is_enabled() or _INIT_ERROR:
        return []
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT TOP (?) CrawlId, RootUrl, Status,
                               TotalScanned, TotalFailed,
                               CreatedAt, EndedAt, DurationSeconds, Metadata
                FROM dbo.CrawlJob
                ORDER BY CreatedAt DESC
                """,
                (limit,),
            )
            rows = cur.fetchall()
        result = []
        for r in rows:
            meta = {}
            try:
                if r.Metadata:
                    meta = json.loads(r.Metadata)
            except Exception:
                pass
            result.append({
                "crawl_id": r.CrawlId,
                "root_url": r.RootUrl or "",
                "status": r.Status or "unknown",
                "total_scanned": int(r.TotalScanned or 0),
                "total_failed": int(r.TotalFailed or 0),
                "created_at": _ts(r.CreatedAt),
                "ended_at": _ts(r.EndedAt),
                "duration_seconds": float(r.DurationSeconds) if r.DurationSeconds is not None else None,
                "site_score": meta.get("site_score"),
                "avg_pass_rate": meta.get("avg_pass_rate"),
                "total_violations": meta.get("total_violations"),
            })
        return result
    finally:
        conn.close()


def finalize_crawl_summary(crawl_id: str) -> dict:
    """
    Compute aggregate metrics from CrawlPage rows at crawl completion and
    store them in CrawlJob.Metadata for fast retrieval in the history list.

    Returns {"avg_pass_rate": int|None, "total_violations": int, "site_score": int|None}.
    Safe to call when DB is unavailable — returns empty summary without raising.
    """
    summary: dict = {"avg_pass_rate": None, "total_violations": 0, "site_score": None}
    if not is_enabled() or _INIT_ERROR:
        return summary
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT AVG(CAST(PassRate AS FLOAT)), SUM(Violations),
                       AVG(CAST(COALESCE(Score, PassRate) AS FLOAT))
                FROM dbo.CrawlPage
                WHERE CrawlId = ? AND Status = 'scanned'
                """,
                (crawl_id,),
            )
            row = cur.fetchone()
            avg_pass_rate = round(row[0]) if row and row[0] is not None else None
            total_violations = int(row[1]) if row and row[1] is not None else 0
            summary = {
                "avg_pass_rate": avg_pass_rate,
                "total_violations": total_violations,
                # average page score (services/scoring.py); PassRate for pages saved before Score
                "site_score": round(row[2]) if row and row[2] is not None else None,
            }
            cur.execute("SELECT Metadata FROM dbo.CrawlJob WHERE CrawlId = ?", (crawl_id,))
            existing = _safe_json((cur.fetchone() or [None])[0]) or {}
            cur.execute(
                "UPDATE dbo.CrawlJob SET Metadata = ? WHERE CrawlId = ?",
                (json.dumps({**existing, **summary}), crawl_id),
            )
        conn.commit()
    except Exception as exc:
        logger.warning("finalize_crawl_summary failed | crawl_id=%s err=%s", crawl_id, exc)
    finally:
        conn.close()
    return summary


# ── Violation intelligence ─────────────────────────────────────────────────────

def get_violation_intel(limit: int = 100) -> dict:
    """
    Aggregate violation intelligence from the most recent scan payloads.
    Reads each scan's small RuleCounts column (worked out from the payload once,
    for scans saved before the column existed), never the multi-MB payloads.

    Counts are per affected DOM node (not per unique rule), which gives a more
    accurate picture of how widespread each violation type is.

    Returns:
        severity_breakdown  – node counts keyed by impact level
        top_issue_types     – [{rule_id, count}] top 10 sorted desc
        wcag_breakdown      – [{tag, count}] sorted desc (wcag* tags only)
    """
    if not is_enabled() or _INIT_ERROR:
        return {
            "severity_breakdown": {"critical": 0, "serious": 0, "moderate": 0, "minor": 0},
            "top_issue_types": [],
            "wcag_breakdown": [],
        }
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT TOP (?) Id, RuleCounts
                FROM dbo.ScanHistory
                WHERE ResultPayload IS NOT NULL
                ORDER BY TimestampUtc DESC
                """,
                (limit,),
            )
            rows = cur.fetchall()
            counts = []
            for scan_id, raw in rows:
                c = _safe_json(raw)
                if not isinstance(c, dict):
                    # Saved before RuleCounts existed: work it out once and keep it.
                    cur.execute("SELECT ResultPayload FROM dbo.ScanHistory WHERE Id = ?", (scan_id,))
                    c = _rule_counts(_safe_json(cur.fetchone()[0]) or {})
                    cur.execute("UPDATE dbo.ScanHistory SET RuleCounts = ? WHERE Id = ?", (json.dumps(c), scan_id))
                    conn.commit()
                counts.append(c)
    finally:
        conn.close()

    severity: dict[str, int] = {"critical": 0, "serious": 0, "moderate": 0, "minor": 0}
    rule_counts: dict[str, int] = {}
    tag_counts: dict[str, int] = {}
    for c in counts:
        for k, n in (c.get("severity") or {}).items():
            if k in severity:
                severity[k] += n
        for k, n in (c.get("rules") or {}).items():
            rule_counts[k] = rule_counts.get(k, 0) + n
        for k, n in (c.get("tags") or {}).items():
            tag_counts[k] = tag_counts.get(k, 0) + n

    top_issue_types = sorted(
        [{"rule_id": k, "count": v} for k, v in rule_counts.items()],
        key=lambda x: x["count"],
        reverse=True,
    )[:10]

    wcag_breakdown = sorted(
        [{"tag": k, "count": v} for k, v in tag_counts.items()],
        key=lambda x: x["count"],
        reverse=True,
    )

    return {
        "severity_breakdown": severity,
        "top_issue_types": top_issue_types,
        "wcag_breakdown": wcag_breakdown,
    }


def get_regression_candidates() -> list[dict]:
    """
    Find URLs where the most recent scan has more violations than the previous scan.
    Uses only Url and Violations columns — no JSON parsing required.

    Returns list of {url, previous_violations, current_violations, delta}
    sorted by delta descending (worst regression first).
    """
    if not is_enabled() or _INIT_ERROR:
        return []
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute("""
                WITH ranked AS (
                    SELECT Url, Violations,
                           ROW_NUMBER() OVER (
                               PARTITION BY Url
                               ORDER BY TimestampUtc DESC
                           ) AS rn
                    FROM dbo.ScanHistory
                    WHERE Url IS NOT NULL AND Url != N''
                )
                SELECT
                    curr.Url,
                    prev.Violations AS PreviousViolations,
                    curr.Violations AS CurrentViolations
                FROM ranked curr
                JOIN ranked prev
                    ON curr.Url = prev.Url AND prev.rn = 2
                WHERE curr.rn = 1
                  AND curr.Violations > prev.Violations
                ORDER BY (curr.Violations - prev.Violations) DESC
            """)
            rows = cur.fetchall()
        return [
            {
                "url": row[0],
                "previous_violations": int(row[1]),
                "current_violations": int(row[2]),
                "delta": int(row[2]) - int(row[1]),
            }
            for row in rows
        ]
    finally:
        conn.close()


# ── Crawl analytics ────────────────────────────────────────────────────────────

import re as _re

_WCAG_PRINCIPLE_MAP = {'1': 'Perceivable', '2': 'Operable', '3': 'Understandable', '4': 'Robust'}

_WCAG_CRITERION_NAMES = {
    '1.1.1': 'Non-text Content',    '1.2.1': 'Audio-only & Video-only',
    '1.2.2': 'Captions',            '1.3.1': 'Info and Relationships',
    '1.3.2': 'Meaningful Sequence', '1.3.3': 'Sensory Characteristics',
    '1.4.1': 'Use of Color',        '1.4.2': 'Audio Control',
    '1.4.3': 'Contrast (Minimum)',  '1.4.4': 'Resize Text',
    '1.4.5': 'Images of Text',      '2.1.1': 'Keyboard',
    '2.1.2': 'No Keyboard Trap',    '2.2.1': 'Timing Adjustable',
    '2.2.2': 'Pause, Stop, Hide',   '2.3.1': 'Three Flashes',
    '2.4.1': 'Bypass Blocks',       '2.4.2': 'Page Titled',
    '2.4.3': 'Focus Order',         '2.4.4': 'Link Purpose',
    '2.4.6': 'Headings and Labels', '2.4.7': 'Focus Visible',
    '3.1.1': 'Language of Page',    '3.1.2': 'Language of Parts',
    '3.2.1': 'On Focus',            '3.2.2': 'On Input',
    '3.3.1': 'Error Identification', '3.3.2': 'Labels or Instructions',
    '4.1.1': 'Parsing',             '4.1.2': 'Name, Role, Value',
    '4.1.3': 'Status Messages',
}


def _wcag_tag_to_criterion(tag: str):
    """'wcag111' -> '1.1.1', 'wcag243' -> '2.4.3'. None for non-criterion tags."""
    m = _re.match(r'^wcag(\d)(\d)(\d)$', tag.lower())
    if m:
        return f'{m.group(1)}.{m.group(2)}.{m.group(3)}'
    return None


def get_crawl_page_payloads(crawl_id: str) -> list[tuple[str, dict]]:
    """[(page_url, scan payload)] for every scanned page of a crawl — stored on
    CrawlPage.ResultPayload, or on the linked ScanHistory row for older crawls."""
    if not is_enabled() or _INIT_ERROR:
        return []
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT cp.ResultPayload, cp.Url
                FROM dbo.CrawlPage cp
                WHERE cp.CrawlId = ? AND cp.Status = 'scanned'
                  AND cp.ResultPayload IS NOT NULL

                UNION ALL

                SELECT sh.ResultPayload, cp.Url
                FROM dbo.CrawlPage cp
                JOIN dbo.ScanHistory sh ON sh.Id = cp.ScanHistoryId
                WHERE cp.CrawlId = ? AND cp.Status = 'scanned'
                  AND cp.ResultPayload IS NULL
                  AND cp.ScanHistoryId IS NOT NULL
                  AND sh.ResultPayload IS NOT NULL
                """,
                (crawl_id, crawl_id),
            )
            rows = cur.fetchall()
    finally:
        conn.close()
    out = []
    for raw, url in rows:
        try:
            payload = json.loads(raw) if raw else None
        except (json.JSONDecodeError, TypeError):
            continue
        if isinstance(payload, dict):
            out.append((url or ((payload.get("axeResult") or {}).get("url") or ""), payload))
    return out


def get_crawl_violation_intel(crawl_id: str) -> dict:
    """
    Aggregate WCAG + severity + top-issue intelligence for a specific crawl.
    Parses ScanHistory.ResultPayload rows linked via CrawlPage.ScanHistoryId.
    """
    empty: dict = {
        "severity_breakdown": {"critical": 0, "serious": 0, "moderate": 0, "minor": 0},
        "top_issue_types": [],
        "wcag_breakdown": [],
        "wcag_principles": {"Perceivable": 0, "Operable": 0, "Understandable": 0, "Robust": 0},
    }
    if not is_enabled() or _INIT_ERROR:
        return empty

    severity: dict[str, int] = {"critical": 0, "serious": 0, "moderate": 0, "minor": 0}
    rule_counts: dict[str, int] = {}
    rule_pages: dict[str, set] = {}
    criterion_counts: dict[str, int] = {}
    principle_counts: dict[str, int] = {p: 0 for p in _WCAG_PRINCIPLE_MAP.values()}

    for page_url, payload in get_crawl_page_payloads(crawl_id):
        axe = payload.get("axeResult") or {}
        if not isinstance(axe, dict):
            continue
        for v in (axe.get("violations") or []):
            if not isinstance(v, dict):
                continue
            impact = (v.get("impact") or "minor").lower()
            if impact not in severity:
                impact = "minor"
            node_count = max(len(v.get("nodes") or []), 1)
            severity[impact] += node_count

            rule_id = v.get("id") or "unknown"
            rule_counts[rule_id] = rule_counts.get(rule_id, 0) + node_count
            rule_pages.setdefault(rule_id, set()).add(page_url)

            for tag in (v.get("tags") or []):
                if not isinstance(tag, str):
                    continue
                criterion = _wcag_tag_to_criterion(tag)
                if criterion:
                    criterion_counts[criterion] = criterion_counts.get(criterion, 0) + node_count
                    principle = _WCAG_PRINCIPLE_MAP.get(criterion[0])
                    if principle:
                        principle_counts[principle] = principle_counts.get(principle, 0) + node_count

    top_issue_types = sorted(
        [{"rule_id": k, "count": v, "affected_pages": len(rule_pages.get(k, set()))}
         for k, v in rule_counts.items()],
        key=lambda x: x["count"],
        reverse=True,
    )[:10]

    wcag_breakdown = sorted(
        [{
            "criterion": k,
            "name": _WCAG_CRITERION_NAMES.get(k, k),
            "principle": _WCAG_PRINCIPLE_MAP.get(k[0], "Unknown"),
            "count": v,
        } for k, v in criterion_counts.items()],
        key=lambda x: x["count"],
        reverse=True,
    )[:15]

    return {
        "severity_breakdown": severity,
        "top_issue_types": top_issue_types,
        "wcag_breakdown": wcag_breakdown,
        "wcag_principles": principle_counts,
    }


def get_crawl_regressions(crawl_id: str) -> dict:
    """
    Compare pages in crawl_id against the most recent previous completed crawl for
    the same root URL. Returns regressions, improvements, and new/removed pages.
    """
    empty: dict = {
        "previous_crawl_id": None, "previous_crawl_date": None,
        "has_comparison": False,
        "regressions": [], "improvements": [], "new_pages": [], "removed_pages": [],
    }
    if not is_enabled() or _INIT_ERROR:
        return empty

    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT RootUrl, CreatedAt FROM dbo.CrawlJob WHERE CrawlId = ?",
                (crawl_id,),
            )
            row = cur.fetchone()
            if not row:
                return empty
            root_url, created_at = row[0], row[1]

            cur.execute(
                """
                SELECT TOP 1 CrawlId, CreatedAt FROM dbo.CrawlJob
                WHERE RootUrl = ? AND Status = 'completed' AND CrawlId != ? AND CreatedAt < ?
                ORDER BY CreatedAt DESC
                """,
                (root_url, crawl_id, created_at),
            )
            prev = cur.fetchone()
            if not prev:
                return {**empty, "has_comparison": False}

            prev_crawl_id, prev_created_at = prev[0], prev[1]

            cur.execute(
                """
                SELECT curr.Url, ISNULL(curr.Violations, 0) AS CurrViol, prev.Violations AS PrevViol
                FROM dbo.CrawlPage curr
                LEFT JOIN dbo.CrawlPage prev
                    ON curr.NormalizedUrl = prev.NormalizedUrl AND prev.CrawlId = ?
                WHERE curr.CrawlId = ? AND curr.Status = 'scanned'
                """,
                (prev_crawl_id, crawl_id),
            )
            curr_rows = cur.fetchall()

            cur.execute(
                """
                SELECT prev.Url, ISNULL(prev.Violations, 0)
                FROM dbo.CrawlPage prev
                WHERE prev.CrawlId = ? AND prev.Status = 'scanned'
                  AND NOT EXISTS (
                      SELECT 1 FROM dbo.CrawlPage curr
                      WHERE curr.CrawlId = ? AND curr.NormalizedUrl = prev.NormalizedUrl
                  )
                """,
                (prev_crawl_id, crawl_id),
            )
            removed_rows = cur.fetchall()
    finally:
        conn.close()

    regressions, improvements, new_pages = [], [], []
    for r in curr_rows:
        curr_viol = int(r[1] or 0)
        if r[2] is None:
            new_pages.append({"url": r[0], "violations": curr_viol})
        else:
            prev_viol = int(r[2])
            delta = curr_viol - prev_viol
            entry = {"url": r[0], "previous_violations": prev_viol,
                     "current_violations": curr_viol, "delta": delta}
            if delta > 0:
                regressions.append(entry)
            elif delta < 0:
                improvements.append(entry)

    regressions.sort(key=lambda x: x["delta"], reverse=True)
    improvements.sort(key=lambda x: x["delta"])

    return {
        "previous_crawl_id": prev_crawl_id,
        "previous_crawl_date": _ts(prev_created_at),
        "has_comparison": True,
        "regressions": regressions[:25],
        "improvements": improvements[:25],
        "new_pages": new_pages[:25],
        "removed_pages": [{"url": r[0], "previous_violations": int(r[1] or 0)} for r in removed_rows][:25],
    }


def compare_crawls(crawl_id_a: str, crawl_id_b: str) -> dict | None:
    """
    Side-by-side comparison of two crawl runs: job metadata, page-level diffs, summary.
    Returns None if either crawl_id is not found.
    """
    if not is_enabled() or _INIT_ERROR:
        return None

    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT CrawlId, RootUrl, Status, CreatedAt, TotalScanned, TotalFailed,
                       DurationSeconds, Metadata
                FROM dbo.CrawlJob
                WHERE CrawlId IN (?, ?)
                """,
                (crawl_id_a, crawl_id_b),
            )
            job_map = {r[0]: r for r in cur.fetchall()}

            if crawl_id_a not in job_map or crawl_id_b not in job_map:
                return None

            def _parse_job(cid):
                r = job_map[cid]
                meta = {}
                try:
                    if r[7]:
                        meta = json.loads(r[7])
                except Exception:
                    pass
                return {
                    "crawl_id": r[0], "root_url": r[1], "status": r[2],
                    "created_at": _ts(r[3]),
                    "total_scanned": int(r[4] or 0), "total_failed": int(r[5] or 0),
                    "duration_seconds": float(r[6]) if r[6] is not None else None,
                    "site_score": meta.get("site_score"),
                    "avg_pass_rate": meta.get("avg_pass_rate"),
                    "total_violations": meta.get("total_violations"),
                }

            job_a = _parse_job(crawl_id_a)
            job_b = _parse_job(crawl_id_b)

            cur.execute(
                """
                SELECT CrawlId, NormalizedUrl, Url, ISNULL(Violations, 0), PassRate
                FROM dbo.CrawlPage
                WHERE CrawlId IN (?, ?) AND Status = 'scanned'
                """,
                (crawl_id_a, crawl_id_b),
            )
            page_rows = cur.fetchall()
    finally:
        conn.close()

    pages_a: dict[str, dict] = {}
    pages_b: dict[str, dict] = {}
    for r in page_rows:
        entry = {"url": r[2], "violations": int(r[3] or 0), "pass_rate": r[4]}
        (pages_a if r[0] == crawl_id_a else pages_b)[r[1]] = entry

    improved, regressed, unchanged, only_a, only_b = [], [], [], [], []
    for norm_url in set(pages_a) | set(pages_b):
        pa, pb = pages_a.get(norm_url), pages_b.get(norm_url)
        if pa and pb:
            delta = pb["violations"] - pa["violations"]
            e = {"url": pa["url"] or pb["url"],
                 "violations_a": pa["violations"], "violations_b": pb["violations"], "delta": delta}
            (regressed if delta > 0 else improved if delta < 0 else unchanged).append(e)
        elif pa:
            only_a.append({"url": pa["url"], "violations": pa["violations"]})
        else:
            only_b.append({"url": pb["url"], "violations": pb["violations"]})

    regressed.sort(key=lambda x: x["delta"], reverse=True)
    improved.sort(key=lambda x: x["delta"])

    def _d(a, b):
        return (b - a) if (a is not None and b is not None) else None

    return {
        "crawl_a": job_a, "crawl_b": job_b,
        "summary": {
            "score_delta": _d(job_a["site_score"], job_b["site_score"]),
            "pass_rate_delta": _d(job_a["avg_pass_rate"], job_b["avg_pass_rate"]),
            "violations_delta": _d(job_a["total_violations"], job_b["total_violations"]),
            "pages_improved": len(improved), "pages_regressed": len(regressed),
            "pages_unchanged": len(unchanged),
            "pages_only_in_a": len(only_a), "pages_only_in_b": len(only_b),
        },
        "regressed": regressed[:15],
        "improved": improved[:15],
        "only_in_a": only_a[:10],
        "only_in_b": only_b[:10],
    }


def get_crawl_score_timeline(root_url: str, limit: int = 20) -> list[dict]:
    """Return score history for all completed crawls of root_url, oldest first."""
    if not is_enabled() or _INIT_ERROR:
        return []
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT TOP (?) CrawlId, CreatedAt, TotalScanned, DurationSeconds, Metadata
                FROM dbo.CrawlJob
                WHERE RootUrl = ? AND Status = 'completed'
                ORDER BY CreatedAt ASC
                """,
                (limit, root_url),
            )
            rows = cur.fetchall()
        out = []
        for r in rows:
            meta = {}
            try:
                if r[4]:
                    meta = json.loads(r[4])
            except Exception:
                pass
            out.append({
                "crawl_id": r[0],
                "created_at": _ts(r[1]),
                "total_scanned": int(r[2] or 0),
                "duration_seconds": float(r[3]) if r[3] is not None else None,
                "site_score": meta.get("site_score"),
                "avg_pass_rate": meta.get("avg_pass_rate"),
                "total_violations": meta.get("total_violations"),
            })
        return out
    finally:
        conn.close()


# ═══════════════════════════════════════════════════════════════════════════
# Phase 3 — CrawlSchedule
# ═══════════════════════════════════════════════════════════════════════════

def _compute_next_run(frequency: str, from_dt=None, time_of_day=None):
    from datetime import timezone, timedelta
    now = from_dt or datetime.now(timezone.utc)
    if frequency == "hourly":
        if time_of_day is not None:
            # Only the minute component means anything for an hourly cadence
            # ("always run at :15 past the hour") — the hour part of
            # time_of_day is ignored. If that minute already passed within
            # the current hour, roll forward to the next hour's occurrence.
            candidate = now.replace(minute=time_of_day.minute, second=0, microsecond=0)
            if candidate <= now:
                candidate += timedelta(hours=1)
            return candidate
        return now + timedelta(hours=1)
    if frequency == "daily":
        next_run = now + timedelta(days=1)
    elif frequency == "monthly":
        next_run = now + timedelta(days=30)
    else:
        next_run = now + timedelta(weeks=1)
    if time_of_day is not None:
        next_run = next_run.replace(
            hour=time_of_day.hour, minute=time_of_day.minute, second=0, microsecond=0
        )
    return next_run


def _compute_next_run_cron(cron_expression: str, from_dt=None):
    """Next fire time for a 5-field cron expression, always in UTC — cron mode
    is explicitly UTC (no local-time conversion), unlike the Simple Time path
    above, to keep the math unambiguous for wraparound-heavy patterns."""
    from datetime import timezone
    from croniter import croniter
    now = from_dt or datetime.now(timezone.utc)
    return croniter(cron_expression, now).get_next(datetime)


def _time_str(value) -> str | None:
    """Format a TIME column value ('HH:MM') or return None."""
    if value is None:
        return None
    if hasattr(value, "hour"):
        return f"{value.hour:02d}:{value.minute:02d}"
    return str(value)[:5]


def parse_time_of_day(value: str):
    """Parse an 'HH:MM' string into a datetime.time, or None if blank/invalid."""
    from datetime import time as _dtime
    if not value:
        return None
    try:
        hh, mm = value.strip().split(":")[:2]
        return _dtime(int(hh), int(mm))
    except (ValueError, TypeError):
        return None


def create_crawl_schedule(root_url: str, frequency: str = "weekly", name: str | None = None,
                           time_of_day=None, user_id: int | None = None,
                           schedule_type: str = "simple", cron_expression: str | None = None) -> dict | None:
    if not is_enabled() or _INIT_ERROR:
        return None
    schedule_type = schedule_type if schedule_type in ("simple", "cron") else "simple"
    if schedule_type == "cron":
        next_run = _compute_next_run_cron(cron_expression)
        frequency = "cron"
    else:
        frequency = frequency if frequency in ("hourly", "daily", "weekly", "monthly") else "weekly"
        next_run = _compute_next_run(frequency, time_of_day=time_of_day)
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO dbo.CrawlSchedule
                    (RootUrl, Frequency, Enabled, NextRunAt, Name, TimeOfDay, UserId, ScheduleType, CronExpression)
                OUTPUT INSERTED.Id, INSERTED.CreatedAt
                VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)
                """,
                (root_url, frequency, next_run, name, time_of_day, user_id, schedule_type, cron_expression),
            )
            row = cur.fetchone()
            conn.commit()
        return {
            "id": row[0],
            "root_url": root_url,
            "frequency": frequency,
            "enabled": True,
            "name": name,
            "time_of_day": _time_str(time_of_day),
            "schedule_type": schedule_type,
            "cron_expression": cron_expression,
            "last_run_at": None,
            "next_run_at": _ts(next_run),
            "created_at": _ts(row[1]),
        }
    finally:
        conn.close()


def get_crawl_schedules(user_id: int) -> list[dict]:
    if not is_enabled() or _INIT_ERROR:
        return []
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT s.Id, s.RootUrl, s.Frequency, s.Enabled, s.LastRunAt, s.NextRunAt,
                       s.CreatedAt, s.Name, s.TimeOfDay,
                       (SELECT COUNT(1) FROM dbo.CrawlJob cj
                        WHERE cj.RootUrl = s.RootUrl AND cj.Status IN ('pending', 'running')) AS ActiveCount,
                       (SELECT TOP 1 cj2.Status FROM dbo.CrawlJob cj2
                        WHERE cj2.RootUrl = s.RootUrl ORDER BY cj2.CreatedAt DESC) AS LastRunStatus,
                       (SELECT TOP 1 cj3.CrawlId FROM dbo.CrawlJob cj3
                        WHERE cj3.RootUrl = s.RootUrl ORDER BY cj3.CreatedAt DESC) AS LastRunCrawlId,
                       s.ScheduleType, s.CronExpression
                FROM dbo.CrawlSchedule s
                WHERE s.UserId = ?
                ORDER BY s.CreatedAt DESC
                """,
                (user_id,),
            )
            rows = cur.fetchall()
        result = []
        for r in rows:
            is_running = (r[9] or 0) > 0
            result.append({
                "id": r[0],
                "root_url": r[1],
                "frequency": r[2],
                "enabled": bool(r[3]),
                "last_run_at": _ts(r[4]),
                "next_run_at": _ts(r[5]),
                "created_at": _ts(r[6]),
                "name": r[7],
                "time_of_day": _time_str(r[8]),
                "status": "running" if is_running else ("active" if bool(r[3]) else "paused"),
                "last_run_status": r[10],
                "last_run_crawl_id": r[11],
                "schedule_type": r[12],
                "cron_expression": r[13],
            })
        return result
    finally:
        conn.close()


def get_crawl_schedule(schedule_id: int, user_id: int) -> dict | None:
    if not is_enabled() or _INIT_ERROR:
        return None
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT Id, RootUrl, Frequency, Enabled, Name, TimeOfDay, ScheduleType, CronExpression "
                "FROM dbo.CrawlSchedule WHERE Id = ? AND UserId = ?",
                (schedule_id, user_id),
            )
            row = cur.fetchone()
        if not row:
            return None
        return {
            "id": row[0],
            "root_url": row[1],
            "frequency": row[2],
            "enabled": bool(row[3]),
            "name": row[4],
            "time_of_day": _time_str(row[5]),
            "schedule_type": row[6],
            "cron_expression": row[7],
        }
    finally:
        conn.close()


def get_active_crawl_id_for_url(root_url: str) -> str | None:
    """Return the crawl_id of the currently running/pending crawl for root_url, if any."""
    if not is_enabled() or _INIT_ERROR:
        return None
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT TOP 1 CrawlId FROM dbo.CrawlJob
                WHERE RootUrl = ? AND Status IN ('pending', 'running')
                ORDER BY CreatedAt DESC
                """,
                (root_url,),
            )
            row = cur.fetchone()
        return row[0] if row else None
    finally:
        conn.close()


def get_schedule_runs(root_url: str, limit: int = 5) -> list[dict]:
    """Return the most recent crawl runs for a schedule's root URL."""
    if not is_enabled() or _INIT_ERROR:
        return []
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT TOP (?) CrawlId, Status, TotalScanned, TotalFailed, CreatedAt, EndedAt, DurationSeconds
                FROM dbo.CrawlJob
                WHERE RootUrl = ?
                ORDER BY CreatedAt DESC
                """,
                (limit, root_url),
            )
            rows = cur.fetchall()
        return [
            {
                "crawl_id": r[0],
                "status": r[1],
                "total_scanned": r[2],
                "total_failed": r[3],
                "created_at": _ts(r[4]),
                "ended_at": _ts(r[5]),
                "duration_seconds": r[6],
            }
            for r in rows
        ]
    finally:
        conn.close()


def get_due_schedules() -> list[dict]:
    """Return enabled schedules whose NextRunAt is in the past."""
    if not is_enabled() or _INIT_ERROR:
        return []
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT Id, RootUrl, Frequency, TimeOfDay, UserId, ScheduleType, CronExpression
                FROM dbo.CrawlSchedule
                WHERE Enabled = 1 AND NextRunAt <= GETUTCDATE()
                """
            )
            rows = cur.fetchall()
        return [
            {
                "id": r[0], "root_url": r[1], "frequency": r[2], "time_of_day": r[3], "user_id": r[4],
                "schedule_type": r[5], "cron_expression": r[6],
            }
            for r in rows
        ]
    finally:
        conn.close()


def mark_schedule_ran(schedule_id: int, frequency: str, time_of_day=None,
                       schedule_type: str = "simple", cron_expression: str | None = None) -> bool:
    if not is_enabled() or _INIT_ERROR:
        return False
    if schedule_type == "cron":
        next_run = _compute_next_run_cron(cron_expression)
    else:
        next_run = _compute_next_run(frequency, time_of_day=time_of_day)
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE dbo.CrawlSchedule
                SET LastRunAt = GETUTCDATE(), NextRunAt = ?, UpdatedAt = GETUTCDATE()
                WHERE Id = ?
                """,
                (next_run, schedule_id),
            )
            conn.commit()
        return True
    except Exception:
        logger.exception("mark_schedule_ran failed for id=%s", schedule_id)
        return False
    finally:
        conn.close()


def update_crawl_schedule(schedule_id: int, user_id: int, **kwargs) -> bool:
    """Update Name, Enabled, Frequency, and/or TimeOfDay for a schedule owned by user_id."""
    if not is_enabled() or _INIT_ERROR:
        return False
    allowed = {}
    if "enabled" in kwargs:
        allowed["Enabled"] = 1 if kwargs["enabled"] else 0
    if "name" in kwargs:
        allowed["Name"] = kwargs["name"]

    freq_changed = "frequency" in kwargs and kwargs["frequency"] in ("hourly", "daily", "weekly", "monthly")
    tod_changed = "time_of_day" in kwargs
    type_changed = "schedule_type" in kwargs and kwargs["schedule_type"] in ("simple", "cron")
    cron_changed = "cron_expression" in kwargs
    if type_changed:
        allowed["ScheduleType"] = kwargs["schedule_type"]
    if cron_changed:
        allowed["CronExpression"] = kwargs["cron_expression"]

    if freq_changed or tod_changed or type_changed or cron_changed:
        conn = _conn()
        try:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT Frequency, TimeOfDay, ScheduleType, CronExpression FROM dbo.CrawlSchedule "
                    "WHERE Id = ? AND UserId = ?",
                    (schedule_id, user_id),
                )
                row = cur.fetchone()
        finally:
            conn.close()
        if not row:
            return False
        frequency = kwargs["frequency"] if freq_changed else row[0]
        time_of_day = kwargs["time_of_day"] if tod_changed else row[1]
        schedule_type = kwargs["schedule_type"] if type_changed else row[2]
        cron_expression = kwargs["cron_expression"] if cron_changed else row[3]
        if freq_changed:
            allowed["Frequency"] = frequency
        if tod_changed:
            allowed["TimeOfDay"] = time_of_day
        if schedule_type == "cron":
            allowed["NextRunAt"] = _compute_next_run_cron(cron_expression)
        else:
            allowed["NextRunAt"] = _compute_next_run(frequency, time_of_day=time_of_day)

    if not allowed:
        return False
    set_parts = ", ".join(f"{k} = ?" for k in allowed)
    values = list(allowed.values()) + [schedule_id, user_id]
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                f"UPDATE dbo.CrawlSchedule SET {set_parts}, UpdatedAt = GETUTCDATE() WHERE Id = ? AND UserId = ?",
                values,
            )
            conn.commit()
            return cur.rowcount > 0
    except Exception:
        logger.exception("update_crawl_schedule failed for id=%s", schedule_id)
        return False
    finally:
        conn.close()


def delete_crawl_schedule(schedule_id: int, user_id: int) -> bool:
    if not is_enabled() or _INIT_ERROR:
        return False
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM dbo.CrawlSchedule WHERE Id = ? AND UserId = ?", (schedule_id, user_id))
            conn.commit()
            return cur.rowcount > 0
    except Exception:
        logger.exception("delete_crawl_schedule failed for id=%s", schedule_id)
        return False
    finally:
        conn.close()


def has_active_crawl_for_url(root_url: str) -> bool:
    """Return True if a crawl is currently running or pending for root_url."""
    if not is_enabled() or _INIT_ERROR:
        return False
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT COUNT(1) FROM dbo.CrawlJob
                WHERE RootUrl = ? AND Status IN ('pending', 'running')
                """,
                (root_url,),
            )
            row = cur.fetchone()
        return (row[0] if row else 0) > 0
    finally:
        conn.close()


# ═══════════════════════════════════════════════════════════════════════════
# Phase 3 — AI Summary (stored in CrawlJob.Metadata)
# ═══════════════════════════════════════════════════════════════════════════

def get_crawl_ai_summary(crawl_id: str) -> str | None:
    """Return the stored AI summary text for a crawl, or None."""
    if not is_enabled() or _INIT_ERROR:
        return None
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT Metadata FROM dbo.CrawlJob WHERE CrawlId = ?", (crawl_id,))
            row = cur.fetchone()
        if not row or not row[0]:
            return None
        meta = json.loads(row[0])
        return meta.get("ai_summary")
    except Exception:
        return None
    finally:
        conn.close()


def set_crawl_ai_summary(crawl_id: str, summary_text: str) -> bool:
    """Merge ai_summary into CrawlJob.Metadata JSON."""
    if not is_enabled() or _INIT_ERROR:
        return False
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT Metadata FROM dbo.CrawlJob WHERE CrawlId = ?", (crawl_id,))
            row = cur.fetchone()
            meta = {}
            if row and row[0]:
                try:
                    meta = json.loads(row[0])
                except Exception:
                    pass
            meta["ai_summary"] = summary_text
            cur.execute(
                "UPDATE dbo.CrawlJob SET Metadata = ? WHERE CrawlId = ?",
                (json.dumps(meta), crawl_id),
            )
            conn.commit()
        return True
    except Exception:
        logger.exception("set_crawl_ai_summary failed for crawl_id=%s", crawl_id)
        return False
    finally:
        conn.close()


# ═══════════════════════════════════════════════════════════════════════════
# Phase 3 — AccessibilityAlert
# ═══════════════════════════════════════════════════════════════════════════

def create_alert(crawl_id: str, root_url: str, alert_type: str, severity: str, details: dict) -> int | None:
    if not is_enabled() or _INIT_ERROR:
        return None
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO dbo.AccessibilityAlert (CrawlId, RootUrl, AlertType, Severity, Details)
                OUTPUT INSERTED.Id
                VALUES (?, ?, ?, ?, ?)
                """,
                (crawl_id, root_url, alert_type, severity, json.dumps(details)),
            )
            row = cur.fetchone()
            conn.commit()
        return row[0] if row else None
    except Exception:
        logger.exception("create_alert failed for crawl_id=%s", crawl_id)
        return None
    finally:
        conn.close()


def get_alerts(status: str | None = None, limit: int = 50) -> list[dict]:
    if not is_enabled() or _INIT_ERROR:
        return []
    conn = _conn()
    try:
        with conn.cursor() as cur:
            if status:
                cur.execute(
                    f"""
                    SELECT TOP (?) Id, CrawlId, RootUrl, AlertType, Severity, Details, Status, CreatedAt
                    FROM dbo.AccessibilityAlert WHERE Status = ? ORDER BY CreatedAt DESC
                    """,
                    (limit, status),
                )
            else:
                cur.execute(
                    f"""
                    SELECT TOP (?) Id, CrawlId, RootUrl, AlertType, Severity, Details, Status, CreatedAt
                    FROM dbo.AccessibilityAlert ORDER BY CreatedAt DESC
                    """,
                    (limit,),
                )
            rows = cur.fetchall()
        out = []
        for r in rows:
            details = {}
            try:
                if r[5]:
                    details = json.loads(r[5])
            except Exception:
                pass
            out.append({
                "id": r[0],
                "crawl_id": r[1],
                "root_url": r[2],
                "alert_type": r[3],
                "severity": r[4],
                "details": details,
                "status": r[6],
                "created_at": _ts(r[7]),
            })
        return out
    finally:
        conn.close()


def acknowledge_alert(alert_id: int) -> bool:
    if not is_enabled() or _INIT_ERROR:
        return False
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE dbo.AccessibilityAlert SET Status = 'acknowledged' WHERE Id = ?",
                (alert_id,),
            )
            conn.commit()
        return True
    except Exception:
        return False
    finally:
        conn.close()


def get_unacknowledged_alert_count() -> int:
    if not is_enabled() or _INIT_ERROR:
        return 0
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT COUNT(1) FROM dbo.AccessibilityAlert WHERE Status = 'active'")
            row = cur.fetchone()
        return int(row[0]) if row else 0
    finally:
        conn.close()


# ═══════════════════════════════════════════════════════════════════════════
# Phase 3 — Page Trends (most improved / most regressed)
# ═══════════════════════════════════════════════════════════════════════════

def get_page_trends(crawl_id: str) -> dict:
    """
    Compare pages in crawl_id against the previous completed crawl for the same root URL.
    Returns most_improved and most_regressed ranked lists.
    """
    empty = {"has_comparison": False, "most_improved": [], "most_regressed": []}
    if not is_enabled() or _INIT_ERROR:
        return empty
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT RootUrl, CreatedAt FROM dbo.CrawlJob WHERE CrawlId = ?", (crawl_id,))
            row = cur.fetchone()
        if not row:
            return empty
        root_url, created_at = row[0], row[1]

        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT TOP 1 CrawlId FROM dbo.CrawlJob
                WHERE RootUrl = ? AND Status = 'completed'
                  AND CrawlId != ? AND CreatedAt < ?
                ORDER BY CreatedAt DESC
                """,
                (root_url, crawl_id, created_at),
            )
            prev_row = cur.fetchone()
        if not prev_row:
            return empty
        prev_id = prev_row[0]

        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT cur.Url,
                       ISNULL(prev.Violations, 0) AS PrevViol,
                       ISNULL(cur.Violations, 0)  AS CurViol,
                       ISNULL(prev.PassRate, 0)   AS PrevRate,
                       ISNULL(cur.PassRate, 0)    AS CurRate
                FROM dbo.CrawlPage cur
                JOIN dbo.CrawlPage prev ON prev.NormalizedUrl = cur.NormalizedUrl
                                       AND prev.CrawlId = ?
                WHERE cur.CrawlId = ?
                  AND cur.Status = 'scanned'
                  AND prev.Status = 'scanned'
                """,
                (prev_id, crawl_id),
            )
            rows = cur.fetchall()

        pages = [
            {
                "url": r[0],
                "prev_violations": int(r[1] or 0),
                "curr_violations": int(r[2] or 0),
                "prev_pass_rate": int(r[3] or 0),
                "curr_pass_rate": int(r[4] or 0),
                "violation_delta": int(r[2] or 0) - int(r[1] or 0),
                "pass_rate_delta": int(r[4] or 0) - int(r[3] or 0),
            }
            for r in rows
        ]

        most_regressed = sorted(
            [p for p in pages if p["violation_delta"] > 0],
            key=lambda p: p["violation_delta"],
            reverse=True,
        )[:10]

        most_improved = sorted(
            [p for p in pages if p["violation_delta"] < 0],
            key=lambda p: p["violation_delta"],
        )[:10]

        return {
            "has_comparison": True,
            "previous_crawl_id": prev_id,
            "most_improved": most_improved,
            "most_regressed": most_regressed,
        }
    except Exception:
        logger.exception("get_page_trends failed for crawl_id=%s", crawl_id)
        return empty
    finally:
        conn.close()


# ═══════════════════════════════════════════════════════════════════════════
# AssistiveScanHistory
# ═══════════════════════════════════════════════════════════════════════════

def save_assistive_scan(
    scan_type: str,
    url: str,
    passed: bool,
    result_payload: dict,
    user_id: int | None = None,
) -> int | None:
    """
    Persist one assistive test run (keyboard or contrast).
    Returns the auto-assigned Id or None if persistence is disabled.
    """
    if not is_enabled() or _INIT_ERROR:
        return None
    timestamp = datetime.utcnow().isoformat(timespec="milliseconds") + "Z"
    payload_json = json.dumps(result_payload) if result_payload else None
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO dbo.AssistiveScanHistory
                    (ScanType, Url, TimestampUtc, Passed, ResultPayload, UserId)
                OUTPUT INSERTED.Id
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (scan_type[:50], url[:2048], timestamp, 1 if passed else 0, payload_json, user_id),
            )
            row = cur.fetchone()
            new_id = int(row[0]) if row and row[0] is not None else None
        conn.commit()
        return new_id
    except Exception:
        logger.exception("save_assistive_scan failed | scan_type=%s url=%s", scan_type, url)
        return None
    finally:
        conn.close()


def get_assistive_scans(
    scan_type: str | None = None,
    url: str | None = None,
    from_date: str | None = None,
    to_date: str | None = None,
    limit: int = 200,
) -> list[dict]:
    """
    Return AssistiveScanHistory rows, newest first.
    Supports optional filtering by scan_type, url substring, and date range.
    """
    if not is_enabled() or _INIT_ERROR:
        return []
    conditions = []
    params: list = []
    if scan_type:
        conditions.append("ScanType = ?")
        params.append(scan_type)
    if url:
        conditions.append("Url LIKE ?")
        params.append(f"%{url}%")
    if from_date:
        conditions.append("TimestampUtc >= ?")
        params.append(from_date)
    if to_date:
        conditions.append("TimestampUtc < ?")
        params.append(to_date)
    where = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                SELECT TOP (?) Id, ScanType, Url, TimestampUtc, Passed
                FROM dbo.AssistiveScanHistory
                {where}
                ORDER BY TimestampUtc DESC
                """,
                [limit] + params,
            )
            rows = cur.fetchall()
        out = []
        for r in rows:
            ts = _ts(r.TimestampUtc)
            out.append({
                "id": r.Id,
                "scan_type": r.ScanType,
                "url": r.Url or "",
                "timestamp": ts,
                "passed": bool(r.Passed),
            })
        return out
    finally:
        conn.close()


def get_assistive_scan_result(scan_id: int) -> dict | None:
    """Return one AssistiveScanHistory row with its full ResultPayload."""
    if not is_enabled() or _INIT_ERROR:
        return None
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT Id, ScanType, Url, TimestampUtc, Passed, ResultPayload
                FROM dbo.AssistiveScanHistory WHERE Id = ?
                """,
                (scan_id,),
            )
            row = cur.fetchone()
        if not row:
            return None
        try:
            payload = json.loads(row.ResultPayload) if row.ResultPayload else {}
        except (json.JSONDecodeError, TypeError):
            payload = {}
        return {
            "id": row.Id,
            "scan_type": row.ScanType,
            "url": row.Url or "",
            "timestamp": _ts(row.TimestampUtc),
            "passed": bool(row.Passed),
            "payload": payload,
        }
    finally:
        conn.close()


# ── Integration CRUD ──────────────────────────────────────────────────────────

def save_integration(user_id: int, platform: str, workspace_id: str,
                     workspace_name: str, access_token: str | None) -> int:
    """Upsert a workspace connection. Returns the Integration.Id."""
    if not is_enabled() or _INIT_ERROR:
        raise RuntimeError("Database not available")
    conn = _conn()
    try:
        cur = conn.cursor()
        # Update if same workspace already exists for this user
        cur.execute("""
            UPDATE dbo.Integration
            SET WorkspaceName = ?, AccessToken = ?, Status = 'active'
            WHERE UserId = ? AND Platform = ? AND WorkspaceId = ?
        """, workspace_name, access_token, user_id, platform, workspace_id)
        if cur.rowcount == 0:
            cur.execute("""
                INSERT INTO dbo.Integration (UserId, Platform, WorkspaceId, WorkspaceName, AccessToken)
                OUTPUT INSERTED.Id
                VALUES (?, ?, ?, ?, ?)
            """, user_id, platform, workspace_id, workspace_name, access_token)
            row = cur.fetchone()
            conn.commit()
            return int(row[0])
        conn.commit()
        cur.execute("""
            SELECT Id FROM dbo.Integration
            WHERE UserId = ? AND Platform = ? AND WorkspaceId = ?
        """, user_id, platform, workspace_id)
        return int(cur.fetchone()[0])
    finally:
        conn.close()


def get_integrations(user_id: int) -> list[dict]:
    """Return all active integrations for a user."""
    if not is_enabled() or _INIT_ERROR:
        return []
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            SELECT i.Id, i.Platform, i.WorkspaceId, i.WorkspaceName, i.ConnectedAt,
                   (SELECT COUNT(*) FROM dbo.IntegrationChannel c WHERE c.IntegrationId = i.Id) AS ChannelCount
            FROM dbo.Integration i
            WHERE i.UserId = ? AND i.Status = 'active'
            ORDER BY i.ConnectedAt DESC
        """, user_id)
        rows = cur.fetchall()
    finally:
        conn.close()
    out = []
    for r in rows:
        ts = _ts(r.ConnectedAt)
        out.append({
            "id": r.Id,
            "platform": r.Platform,
            "workspace_id": r.WorkspaceId,
            "workspace_name": r.WorkspaceName,
            "connected_at": ts,
            "channel_count": r.ChannelCount,
        })
    return out


def get_integration(integration_id: int, user_id: int) -> dict | None:
    """Fetch a single integration, verifying ownership."""
    if not is_enabled() or _INIT_ERROR:
        return None
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            SELECT Id, Platform, WorkspaceId, WorkspaceName, AccessToken, ConnectedAt
            FROM dbo.Integration
            WHERE Id = ? AND UserId = ? AND Status = 'active'
        """, integration_id, user_id)
        r = cur.fetchone()
    finally:
        conn.close()
    if not r:
        return None
    ts = _ts(r.ConnectedAt)
    return {
        "id": r.Id,
        "platform": r.Platform,
        "workspace_id": r.WorkspaceId,
        "workspace_name": r.WorkspaceName,
        "access_token": r.AccessToken,
        "connected_at": ts,
    }


def delete_integration(integration_id: int, user_id: int) -> bool:
    """Soft-delete an integration and its channels."""
    if not is_enabled() or _INIT_ERROR:
        return False
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            UPDATE dbo.Integration SET Status = 'disconnected'
            WHERE Id = ? AND UserId = ?
        """, integration_id, user_id)
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def save_integration_channel(integration_id: int, channel_id: str,
                              channel_name: str, purpose: str | None,
                              webhook_url: str | None = None) -> int:
    """Add or update a channel on an integration. Returns IntegrationChannel.Id."""
    if not is_enabled() or _INIT_ERROR:
        raise RuntimeError("Database not available")
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            UPDATE dbo.IntegrationChannel
            SET ChannelName = ?, Purpose = ?, WebhookUrl = ?
            WHERE IntegrationId = ? AND ChannelId = ?
        """, channel_name, purpose, webhook_url, integration_id, channel_id)
        if cur.rowcount == 0:
            cur.execute("""
                INSERT INTO dbo.IntegrationChannel
                    (IntegrationId, ChannelId, ChannelName, Purpose, WebhookUrl)
                OUTPUT INSERTED.Id
                VALUES (?, ?, ?, ?, ?)
            """, integration_id, channel_id, channel_name, purpose, webhook_url)
            row = cur.fetchone()
            conn.commit()
            return int(row[0])
        conn.commit()
        cur.execute("""
            SELECT Id FROM dbo.IntegrationChannel
            WHERE IntegrationId = ? AND ChannelId = ?
        """, integration_id, channel_id)
        return int(cur.fetchone()[0])
    finally:
        conn.close()


def get_integration_channels(integration_id: int) -> list[dict]:
    """Return configured channels for an integration."""
    if not is_enabled() or _INIT_ERROR:
        return []
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            SELECT Id, ChannelId, ChannelName, Purpose, WebhookUrl, AddedAt
            FROM dbo.IntegrationChannel
            WHERE IntegrationId = ?
            ORDER BY AddedAt
        """, integration_id)
        rows = cur.fetchall()
    finally:
        conn.close()
    out = []
    for r in rows:
        ts = _ts(r.AddedAt)
        out.append({
            "id": r.Id,
            "channel_id": r.ChannelId,
            "channel_name": r.ChannelName,
            "purpose": r.Purpose,
            "webhook_url": r.WebhookUrl,
            "added_at": ts,
        })
    return out


def delete_integration_channel(integration_id: int, channel_id: str) -> bool:
    if not is_enabled() or _INIT_ERROR:
        return False
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            DELETE FROM dbo.IntegrationChannel
            WHERE IntegrationId = ? AND ChannelId = ?
        """, integration_id, channel_id)
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def log_integration_delivery(integration_id: int, channel_id: str | None,
                              channel_name: str | None, report_type: str,
                              status: str, error_msg: str | None = None,
                              reference: str | None = None) -> None:
    if not is_enabled() or _INIT_ERROR:
        return
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            INSERT INTO dbo.IntegrationDelivery
                (IntegrationId, ChannelId, ChannelName, ReportType, Status, ErrorMessage, Reference)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, integration_id, channel_id, channel_name, report_type, status, error_msg, reference)
        conn.commit()
    finally:
        conn.close()


def get_integration_deliveries(user_id: int, limit: int = 20) -> list[dict]:
    """Recent delivery log entries across all integrations for a user."""
    if not is_enabled() or _INIT_ERROR:
        return []
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            SELECT TOP (?) d.Id, d.ReportType, d.Status, d.SentAt,
                           d.ChannelName, d.ErrorMessage, d.Reference,
                           i.Platform, i.WorkspaceName
            FROM dbo.IntegrationDelivery d
            JOIN dbo.Integration i ON i.Id = d.IntegrationId
            WHERE i.UserId = ?
            ORDER BY d.SentAt DESC
        """, limit, user_id)
        rows = cur.fetchall()
    finally:
        conn.close()
    out = []
    for r in rows:
        ts = _ts(r.SentAt)
        out.append({
            "id": r.Id,
            "report_type": r.ReportType,
            "status": r.Status,
            "sent_at": ts,
            "channel_name": r.ChannelName,
            "error_message": r.ErrorMessage,
            "reference": r.Reference,
            "platform": r.Platform,
            "workspace_name": r.WorkspaceName,
        })
    return out


# ── Repo Link CRUD (Auto-Fix source repo) ──────────────────────────────────────

def _normalize_path_prefix(path: str) -> str:
    """'' for a link that owns its whole domain, otherwise always trailing-slashed
    so prefix matching can't confuse '/ada-test' with '/ada-test-lab/...'."""
    path = (path or "").strip()
    if not path or path == "/":
        return ""
    if not path.endswith("/"):
        path += "/"
    return path


def save_repo_link(user_id: int, domain: str, site_url: str, repo_url: str,
                    default_branch: str, framework: str, access_token: str | None,
                    path_prefix: str = "", provider: str = "github", link_id: int | None = None,
                    installation_id: int | None = None, token_expires_at=None) -> int:
    """Create or update a site-to-repo link. Returns RepoLink.Id.
    token_expires_at is stored only together with a new token (a new token
    replaces the old expiry, including with NULL = never expires).

    Two distinct paths, not one upsert-by-domain for both:
    - link_id given (editing an existing row from the UI): update that exact
      row by Id, regardless of what site_url/domain the edit changes it to.
      Matching by (domain, path_prefix) here would silently miss the row the
      instant an edit changes the domain, and insert a duplicate instead of
      updating — that's the actual bug this parameter fixes.
    - link_id omitted (connecting a new site): upsert keyed on domain + path
      prefix, so re-connecting the same site reuses its existing row instead
      of creating a duplicate (multiple sites can share one domain, e.g. two
      GitHub Pages project sites under the same *.github.io host, hence path
      prefix as part of the key, not domain alone).

    access_token=None (or "") on an existing row keeps its currently stored
    token unchanged instead of clearing it (see the COALESCE below) — lets the
    edit flow update other fields without forcing the token to be re-entered."""
    if not is_enabled() or _INIT_ERROR:
        raise RuntimeError("Database not available")
    path_prefix = _normalize_path_prefix(path_prefix)
    encrypted_token = _encrypt_token(access_token)
    new_token = 1 if access_token else 0
    conn = _conn()
    try:
        cur = conn.cursor()
        if link_id is not None:
            cur.execute("""
                UPDATE dbo.RepoLink
                SET Domain = ?, PathPrefix = ?, SiteUrl = ?, RepoUrl = ?, DefaultBranch = ?,
                    Framework = ?, Provider = ?, AccessToken = COALESCE(?, AccessToken),
                    InstallationId = COALESCE(?, InstallationId), Status = 'active',
                    TokenExpiresAt = CASE WHEN ? = 1 THEN ? ELSE TokenExpiresAt END
                WHERE Id = ? AND UserId = ?
            """, domain, path_prefix, site_url, repo_url, default_branch, framework, provider,
                 encrypted_token, installation_id, new_token, token_expires_at, link_id, user_id)
            conn.commit()
            if cur.rowcount == 0:
                raise ValueError(f"Repo link {link_id} not found for this user")
            return link_id

        cur.execute("""
            UPDATE dbo.RepoLink
            SET SiteUrl = ?, RepoUrl = ?, DefaultBranch = ?, Framework = ?, Provider = ?,
                AccessToken = COALESCE(?, AccessToken), InstallationId = COALESCE(?, InstallationId),
                Status = 'active', TokenExpiresAt = CASE WHEN ? = 1 THEN ? ELSE TokenExpiresAt END
            WHERE UserId = ? AND Domain = ? AND PathPrefix = ?
        """, site_url, repo_url, default_branch, framework, provider, encrypted_token, installation_id,
             new_token, token_expires_at, user_id, domain, path_prefix)
        if cur.rowcount == 0:
            cur.execute("""
                INSERT INTO dbo.RepoLink
                    (UserId, Domain, PathPrefix, SiteUrl, RepoUrl, DefaultBranch, Framework, Provider,
                     AccessToken, InstallationId, TokenExpiresAt)
                OUTPUT INSERTED.Id
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, user_id, domain, path_prefix, site_url, repo_url, default_branch, framework, provider,
                 encrypted_token, installation_id, token_expires_at)
            row = cur.fetchone()
            conn.commit()
            return int(row[0])
        conn.commit()
        cur.execute("""
            SELECT Id FROM dbo.RepoLink WHERE UserId = ? AND Domain = ? AND PathPrefix = ?
        """, user_id, domain, path_prefix)
        return int(cur.fetchone()[0])
    finally:
        conn.close()


def approver_tokens_for_repo(repo_url: str, exclude_user_id: int) -> list[str]:
    """Decrypted access tokens of every Approver's active link to this repo (other users only)."""
    if not is_enabled() or _INIT_ERROR:
        return []
    base = repo_url.strip().rstrip("/").removesuffix(".git").lower()
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            SELECT l.RepoUrl, l.AccessToken FROM dbo.RepoLink l JOIN dbo.Users u ON u.Id = l.UserId
            WHERE l.Status = 'active' AND u.Role = 'approver' AND l.UserId <> ? AND l.AccessToken IS NOT NULL
        """, exclude_user_id)
        rows = cur.fetchall()
    finally:
        conn.close()
    return [t for r in rows if r.RepoUrl.strip().rstrip("/").removesuffix(".git").lower() == base
            for t in [_decrypt_token(r.AccessToken)] if t]


def get_repo_links(user_id: int) -> list[dict]:
    """Return all active repo links for a user (no access token)."""
    if not is_enabled() or _INIT_ERROR:
        return []
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            SELECT Id, Domain, PathPrefix, SiteUrl, RepoUrl, DefaultBranch, Framework, Provider, InstallationId, ConnectedAt,
                   TokenExpiresAt
            FROM dbo.RepoLink
            WHERE UserId = ? AND Status = 'active'
            ORDER BY ConnectedAt DESC
        """, user_id)
        rows = cur.fetchall()
    finally:
        conn.close()
    out = []
    for r in rows:
        ts = _ts(r.ConnectedAt)
        out.append({
            "id": r.Id,
            "domain": r.Domain,
            "path_prefix": r.PathPrefix,
            "site_url": r.SiteUrl,
            "repo_url": r.RepoUrl,
            "default_branch": r.DefaultBranch,
            "framework": r.Framework,
            "provider": r.Provider,
            "installation_id": r.InstallationId,
            "connected_at": ts,
            "token_expires_at": _ts(r.TokenExpiresAt),
        })
    return out


def get_repo_link(link_id: int, user_id: int) -> dict | None:
    """Fetch a single repo link including its access token, verifying ownership."""
    if not is_enabled() or _INIT_ERROR:
        return None
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            SELECT Id, Domain, PathPrefix, SiteUrl, RepoUrl, DefaultBranch, Framework, Provider,
                   AccessToken, InstallationId, ConnectedAt
            FROM dbo.RepoLink
            WHERE Id = ? AND UserId = ? AND Status = 'active'
        """, link_id, user_id)
        r = cur.fetchone()
    finally:
        conn.close()
    if not r:
        return None
    ts = _ts(r.ConnectedAt)
    return {
        "id": r.Id,
        "user_id": user_id,
        "domain": r.Domain,
        "path_prefix": r.PathPrefix,
        "site_url": r.SiteUrl,
        "repo_url": r.RepoUrl,
        "default_branch": r.DefaultBranch,
        "framework": r.Framework,
        "provider": r.Provider,
        "access_token": _decrypt_token(r.AccessToken),
        "installation_id": r.InstallationId,
        "connected_at": ts,
    }


def get_repo_link_for_url(page_url: str, user_id: int, own_only: bool = False) -> dict | None:
    """
    own_only=True: only this user's own link — for anything that acts on git as
    them (opening a PR, approving, merging), so it is never done with someone
    else's token. Default also allows an Approver's shared link (read-only uses).
    Find the repo link that best matches a page URL — same domain, and the
    longest PathPrefix that's actually a prefix of the page's path. Needed
    because Domain alone can't tell apart two sites sharing one host (e.g.
    two GitHub Pages project sites under the same *.github.io domain).
    """
    if not is_enabled() or _INIT_ERROR:
        return None
    parsed = _urlparse(page_url)
    domain = parsed.netloc
    path = parsed.path or "/"
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            SELECT Id, UserId, Domain, PathPrefix, SiteUrl, RepoUrl, DefaultBranch, Framework, Provider,
                   AccessToken, InstallationId, ConnectedAt
            FROM dbo.RepoLink
            WHERE Domain = ? AND Status = 'active'
              AND (UserId = ? OR (? = 0 AND UserId IN (SELECT Id FROM dbo.Users WHERE Role = 'approver')))
        """, domain, user_id, 1 if own_only else 0)
        rows = cur.fetchall()
    finally:
        conn.close()
    # PathPrefix is always "" or trailing-slashed (see _normalize_path_prefix), but a
    # scanned page's own path never has one — append "/" before comparing so a repo
    # link's own root page matches itself, not just its sub-pages.
    candidates = [r for r in rows if (path + "/").startswith(r.PathPrefix)]
    if not candidates:
        return None
    # Longest prefix wins; on a tie the user's own link beats an Approver's shared one.
    best = max(candidates, key=lambda r: (len(r.PathPrefix), r.UserId == user_id))
    ts = _ts(best.ConnectedAt)
    return {
        "id": best.Id,
        "user_id": user_id,
        "owner_id": best.UserId,  # whose token this is (may differ from user_id when shared)
        "domain": best.Domain,
        "path_prefix": best.PathPrefix,
        "site_url": best.SiteUrl,
        "repo_url": best.RepoUrl,
        "default_branch": best.DefaultBranch,
        "framework": best.Framework,
        "provider": best.Provider,
        "access_token": _decrypt_token(best.AccessToken),
        "installation_id": best.InstallationId,
        "connected_at": ts,
    }


def delete_repo_link(link_id: int, user_id: int) -> bool:
    """Soft-delete a repo link and clear its stored token — disconnecting
    should actually revoke the credential, not leave it sitting in the table
    indefinitely under a flipped status flag."""
    if not is_enabled() or _INIT_ERROR:
        return False
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            UPDATE dbo.RepoLink SET Status = 'disconnected', AccessToken = NULL
            WHERE Id = ? AND UserId = ?
        """, link_id, user_id)
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


# ── Fix history (Auto-Fix) ──────────────────────────────────────────────────────

def save_fix(user_id: int, page_url: str, rule_id: str, status: str,
             branch_url: str | None, error_message: str | None, pr_url: str | None = None,
             merged: bool = False, node_signature: str | None = None,
             patch_signature: str | None = None, proof: dict | None = None) -> int:
    """Record one Auto-Fix attempt. Returns Fix.Id."""
    if not is_enabled() or _INIT_ERROR:
        raise RuntimeError("Database not available")
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            INSERT INTO dbo.Fix (UserId, PageUrl, RuleId, NodeSignature, Status, BranchUrl, ErrorMessage, PrUrl, Merged,
                                 PatchSignature, Proof, ApprovalStatus)
            OUTPUT INSERTED.Id
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, user_id, page_url, rule_id, node_signature, status, branch_url, error_message, pr_url, 1 if merged else 0,
            patch_signature, json.dumps(proof) if proof else None, "pending" if pr_url and not merged else None)
        row = cur.fetchone()
        conn.commit()
        return int(row[0])
    finally:
        conn.close()


def get_fixes(user_id: int | None, limit: int = 50) -> list[dict]:
    """Recent Auto-Fix attempts, newest first — one user's, or everyone's when
    user_id is None (an Approver reviews every developer's fixes)."""
    if not is_enabled() or _INIT_ERROR:
        return []
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            SELECT TOP (?) f.Id, f.UserId, f.PageUrl, f.RuleId, f.Status, f.BranchUrl, f.PrUrl, f.Merged, f.ErrorMessage, f.CreatedAt,
                   CASE WHEN f.Proof IS NULL THEN 0 ELSE 1 END AS HasProof,
                   f.PrState, f.MergedBy, f.MergedAt, f.ApprovedBy, f.ApprovedAt,
                   f.ApprovalStatus, f.ReviewedAt, f.ReviewComment,
                   LTRIM(RTRIM(CONCAT(u.FirstName, ' ', u.LastName))) AS FixedBy, u.Email AS FixedByEmail,
                   LTRIM(RTRIM(CONCAT(rv.FirstName, ' ', rv.LastName))) AS Reviewer,
                   -- persisted copies of Proof fields: reading Proof itself is slow (see init)
                   f.ProofHelp AS Help, f.ProofImpact AS Impact, f.ProofSelector AS Selector,
                   f.ProofFile AS SourceFile, f.ProofWcag AS Wcag, f.ProofPages AS SourcePages,
                   f.ProofPagesClean AS SourcePagesClean, f.ProofPagesChecked AS SourcePagesChecked,
                   f.ProofPageFixIssues AS PageFixIssues, f.ProofCrawlId AS SourceCrawlId
            FROM dbo.Fix f
            LEFT JOIN dbo.Users u ON u.Id = f.UserId
            LEFT JOIN dbo.Users rv ON rv.Id = f.ReviewedBy
            WHERE (? IS NULL OR f.UserId = ?)
            ORDER BY f.CreatedAt DESC
            -- The wide nvarchar columns make SQL Server ask for a huge sort memory
            -- grant; on Express that request queued ~28 s before running (2026-12-09).
            OPTION (MAX_GRANT_PERCENT = 1)
        """, limit, user_id, user_id)
        rows = cur.fetchall()
    finally:
        conn.close()
    out = []
    for r in rows:
        ts = _ts(r.CreatedAt)
        approvers = [a for a in (r.ApprovedBy or "").split(", ") if a]
        if r.ApprovalStatus == "approved" and r.Reviewer and r.Reviewer not in approvers:
            approvers.insert(0, r.Reviewer)  # in-tool approval counts as the approval
        out.append({
            "id": r.Id,
            "user_id": r.UserId,
            "fixed_by": r.FixedBy or r.FixedByEmail or "",
            "approval_status": r.ApprovalStatus,
            "reviewed_by": r.Reviewer or None,
            "reviewed_at": _ts(r.ReviewedAt),
            "review_comment": r.ReviewComment,
            "page_url": r.PageUrl,
            "rule_id": r.RuleId,
            "status": r.Status,
            "branch_url": r.BranchUrl,
            "pr_url": r.PrUrl,
            "merged": bool(r.Merged),
            "error_message": r.ErrorMessage,
            "created_at": ts,
            "has_proof": bool(r.HasProof),
            "pr_state": r.PrState or ("merged" if r.Merged else None),
            "merged_by": r.MergedBy,
            "merged_at": r.MergedAt,
            "approved_by": approvers,
            "approved_at": _ts(r.ReviewedAt) if r.ApprovalStatus == "approved" else r.ApprovedAt,
            "help": r.Help,
            "impact": r.Impact,
            "selector": r.Selector,
            "file": r.SourceFile,
            "wcag": json.loads(r.Wcag) if r.Wcag else [],
            # Fix at the source: one fix for a component shared by many pages
            "source_pages": int(r.SourcePages) if r.SourcePages else None,
            "source_pages_clean": int(r.SourcePagesClean) if r.SourcePagesClean else None,
            "source_pages_checked": int(r.SourcePagesChecked) if r.SourcePagesChecked else None,
            "page_fix_issues": int(r.PageFixIssues) if r.PageFixIssues else None,  # part of a "Fix all" PR
            "source_crawl_id": r.SourceCrawlId,
        })
    reviews = get_fix_reviews(f["pr_url"] for f in out)
    for f in out:  # full decision history: changes requested -> resubmitted -> approved ...
        f["reviews"] = reviews.get(f["pr_url"], [])
    return out


def update_fix_review(user_id: int | None, fix_id: int, review: dict) -> None:
    """Store the PR's approval / merge state fetched from the git provider."""
    if not is_enabled() or _INIT_ERROR:
        return
    conn = _conn()
    try:
        conn.cursor().execute("""
            UPDATE dbo.Fix SET PrState = ?, MergedBy = ?, MergedAt = ?, ApprovedBy = ?, ApprovedAt = ?,
                   Merged = CASE WHEN ? = 'merged' THEN 1 ELSE Merged END
            WHERE Id = ? AND (? IS NULL OR UserId = ?)
        """, review.get("state"), review.get("merged_by"), review.get("merged_at"),
            ", ".join(review.get("approved_by") or [])[:500] or None, review.get("approved_at"),
            review.get("state"), fix_id, user_id, user_id)
        conn.commit()
    finally:
        conn.close()


def get_page_scans(urls) -> dict:
    """{url: {"latest_id": newest ScanHistory.Id, "dates": [scan times, oldest first]}}
    for the evidence pack: when each issue was found, and the page's latest result."""
    urls = list(dict.fromkeys(u for u in urls if u))
    if not urls or not is_enabled() or _INIT_ERROR:
        return {}
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("SELECT Id, Url, TimestampUtc FROM dbo.ScanHistory WHERE Url IN (" + ",".join("?" * len(urls)) + ")"
                    " ORDER BY TimestampUtc", *urls)
        rows = cur.fetchall()
    finally:
        conn.close()
    out = {}
    for r in rows:
        page = out.setdefault(r.Url, {"latest_id": None, "dates": []})
        page["latest_id"] = r.Id
        page["dates"].append(_ts(r.TimestampUtc))
    return out


def get_fix_proofs(user_id: int | None, fix_id: int | None = None, page_url: str | None = None) -> list[dict]:
    """Stored proofs (screenshots + screen-reader text) for one fix, or for
    every verified fix on one page (newest first, for the PDF report)."""
    if not is_enabled() or _INIT_ERROR:
        return []
    where, params = ("Id = ?", [fix_id]) if fix_id is not None else ("PageUrl = ? AND Status = 'verified'", [page_url])
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute(f"""
            SELECT TOP 20 Id, RuleId, PrUrl, CreatedAt, Proof FROM dbo.Fix
            WHERE (? IS NULL OR UserId = ?) AND Proof IS NOT NULL AND {where}
            ORDER BY CreatedAt DESC
        """, user_id, user_id, *params)
        rows = cur.fetchall()
    finally:
        conn.close()
    return [{"id": r.Id, "rule_id": r.RuleId, "pr_url": r.PrUrl, "created_at": _ts(r.CreatedAt),
             **json.loads(r.Proof)} for r in rows]


def _skip_clause(skip_pr_urls) -> tuple[str, list]:
    """SQL fragment + params excluding PRs the caller already found closed."""
    skip = [u for u in skip_pr_urls if u]
    if not skip:
        return "", []
    return " AND PrUrl NOT IN (" + ",".join("?" * len(skip)) + ")", skip


def get_open_fix(user_id: int, page_url: str, rule_id: str, node_signature: str | None,
                 skip_pr_urls=()) -> dict | None:
    """
    Most recent fix for this exact element (same page, rule, and node
    signature) that already has an open, unmerged PR — used to avoid opening
    a duplicate PR when Auto-Fix is clicked again before the existing one is
    reviewed. Keyed on node_signature too, not just page+rule, so fixing
    several different elements flagged by the same rule on the same page
    (e.g. via "Fix All") isn't mistaken for re-fixing the same one.
    """
    if not is_enabled() or _INIT_ERROR:
        return None
    conn = _conn()
    try:
        cur = conn.cursor()
        skip_sql, skip_params = _skip_clause(skip_pr_urls)
        cur.execute("""
            SELECT TOP (1) PrUrl, BranchUrl
            FROM dbo.Fix
            WHERE UserId = ? AND PageUrl = ? AND RuleId = ?
                AND (NodeSignature = ? OR Proof LIKE ?)
                AND Status IN ('verified', 'partial') AND Merged = 0 AND PrUrl IS NOT NULL""" + skip_sql + """
            ORDER BY CreatedAt DESC
        """, user_id, page_url, rule_id, node_signature,
            # a page-wide Fix all saves one row per rule; every element it fixed
            # is listed in Proof.page_fix.signatures (hex, so LIKE is exact enough)
            f'%"{node_signature}"%' if node_signature else "", *skip_params)
        row = cur.fetchone()
    finally:
        conn.close()
    if not row:
        return None
    return {"pr_url": row.PrUrl, "branch_url": row.BranchUrl}


def _repo_prefix(repo_url: str) -> str:
    """LIKE pattern matching every PR URL of this repo."""
    base = (repo_url or "").strip().rstrip("/")
    if base.endswith(".git"):
        base = base[:-4]
    return base.replace("[", "[[]").replace("%", "[%]").replace("_", "[_]") + "/%"


def get_page_fixes(user_id: int | None, page_urls: list[str]) -> dict:
    """{page_url: {rule_id: latest fix}} — what Auto Fix already did on these
    pages, so the crawl page can show it after a reload. user_id None = every
    user's (Approver)."""
    urls = [u for u in dict.fromkeys(page_urls) if u][:2000]
    if not urls or not is_enabled() or _INIT_ERROR:
        return {}
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute(f"""
            SELECT Id, PageUrl, RuleId, Status, PrUrl, PrState, Merged, ApprovalStatus, ErrorMessage, CreatedAt
            FROM dbo.Fix
            WHERE (? IS NULL OR UserId = ?) AND PageUrl IN ({",".join("?" * len(urls))})
            ORDER BY CreatedAt ASC
        """, user_id, user_id, *urls)
        rows = cur.fetchall()
    finally:
        conn.close()
    out: dict = {}
    for r in rows:  # oldest first, so the newest attempt per rule wins
        out.setdefault(r.PageUrl, {})[r.RuleId] = {
            "fix_id": r.Id, "status": r.Status, "pr_url": r.PrUrl, "error": r.ErrorMessage,
            "approval_status": r.ApprovalStatus,
            "pr_state": r.PrState or ("merged" if r.Merged else ("open" if r.PrUrl else None)),
            "created_at": _ts(r.CreatedAt),
        }
    return out


def get_fix_states(user_id: int | None, signatures: list[str]) -> dict:
    """{(rule_id, node_signature): latest fix} for these element signatures —
    which root causes already have a fix. user_id None = every user's (Approver)."""
    sigs = [x for x in dict.fromkeys(signatures) if x][:2000]
    if not sigs or not is_enabled() or _INIT_ERROR:
        return {}
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute(f"""
            SELECT Id, RuleId, NodeSignature, Status, PrUrl, PrState, Merged, ApprovalStatus, CreatedAt, MergedAt
            FROM dbo.Fix
            WHERE (? IS NULL OR UserId = ?) AND NodeSignature IN ({",".join("?" * len(sigs))})
            ORDER BY CreatedAt ASC
        """, user_id, user_id, *sigs)
        rows = cur.fetchall()
    finally:
        conn.close()
    out = {}
    for r in rows:  # oldest first, so the newest attempt wins
        out[(r.RuleId, r.NodeSignature)] = {
            "fix_id": r.Id, "status": r.Status, "pr_url": r.PrUrl, "approval_status": r.ApprovalStatus,
            "pr_state": r.PrState or ("merged" if r.Merged else ("open" if r.PrUrl else None)),
            "merged_at": r.MergedAt,
        }
    return out


def get_open_fix_by_patch(user_id: int, repo_url: str, patch_signature: str, skip_pr_urls=()) -> dict | None:
    """Most recent unmerged fix in this repo whose actual patch (file + before
    + after text) is identical — different elements, even on different pages,
    can share one root cause (five links styled by one CSS class, one header
    template on every page), which get_open_fix's per-element signature can't see."""
    if not is_enabled() or _INIT_ERROR:
        return None
    conn = _conn()
    try:
        cur = conn.cursor()
        skip_sql, skip_params = _skip_clause(skip_pr_urls)
        cur.execute("""
            SELECT TOP (1) PrUrl, BranchUrl
            FROM dbo.Fix
            WHERE UserId = ? AND PrUrl LIKE ? AND PatchSignature = ?
                AND Status IN ('verified', 'partial') AND Merged = 0 AND PrUrl IS NOT NULL""" + skip_sql + """
            ORDER BY CreatedAt DESC
        """, user_id, _repo_prefix(repo_url), patch_signature, *skip_params)
        row = cur.fetchone()
    finally:
        conn.close()
    return {"pr_url": row.PrUrl, "branch_url": row.BranchUrl} if row else None


# ── API keys (machine auth, e.g. CI pipelines) ────────────────────────────────

def create_api_key(user_id: int, label: str) -> dict:
    """Generate a new API key for a user. Returns the raw key ONCE — only its
    hash is stored, so this is the only time the caller can see the full value."""
    raw_key = "ada_" + secrets.token_urlsafe(32)
    key_hash = hashlib.sha256(raw_key.encode()).hexdigest()
    key_prefix = raw_key[:12]
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            INSERT INTO dbo.ApiKey (UserId, Label, KeyHash, KeyPrefix)
            OUTPUT INSERTED.Id, INSERTED.CreatedAt
            VALUES (?, ?, ?, ?)
        """, user_id, label, key_hash, key_prefix)
        row = cur.fetchone()
        conn.commit()
    finally:
        conn.close()
    return {"id": row.Id, "label": label, "key": raw_key, "key_prefix": key_prefix, "created_at": row.CreatedAt}


def get_user_id_by_api_key(raw_key: str) -> int | None:
    """Validate an API key and return its owning user_id, or None if unknown/revoked.
    Also stamps LastUsedAt so keys can be audited for staleness later."""
    if not raw_key or not raw_key.startswith("ada_"):
        return None
    key_hash = hashlib.sha256(raw_key.encode()).hexdigest()
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            SELECT Id, UserId FROM dbo.ApiKey WHERE KeyHash = ? AND RevokedAt IS NULL
        """, key_hash)
        row = cur.fetchone()
        if not row:
            return None
        cur.execute("UPDATE dbo.ApiKey SET LastUsedAt = SYSUTCDATETIME() WHERE Id = ?", row.Id)
        conn.commit()
        return row.UserId
    finally:
        conn.close()


def list_api_keys(user_id: int) -> list[dict]:
    """Active (non-revoked) API keys for a user — prefix only, never the full key."""
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            SELECT Id, Label, KeyPrefix, CreatedAt, LastUsedAt
            FROM dbo.ApiKey WHERE UserId = ? AND RevokedAt IS NULL
            ORDER BY CreatedAt DESC
        """, user_id)
        rows = cur.fetchall()
    finally:
        conn.close()
    return [{
        "id": r.Id, "label": r.Label, "key_prefix": r.KeyPrefix,
        "created_at": r.CreatedAt, "last_used_at": r.LastUsedAt,
    } for r in rows]


def revoke_api_key(user_id: int, key_id: int) -> bool:
    """Revoke a key so it stops authenticating immediately. Returns False if
    the key doesn't exist or doesn't belong to this user (no cross-account revoke)."""
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("""
            UPDATE dbo.ApiKey SET RevokedAt = SYSUTCDATETIME()
            WHERE Id = ? AND UserId = ? AND RevokedAt IS NULL
        """, key_id, user_id)
        changed = cur.rowcount > 0
        conn.commit()
    finally:
        conn.close()
    return changed


# ── Client health tree (Website -> Page -> open/fixed issues) ────────────────
# No standalone Website/Client table exists in this schema — grouping is
# derived from each scanned page's own URL domain, and "fixed" comes from
# merged Fix rows for that exact page.

def get_health_tree(limit: int = 5000) -> dict:
    """
    Aggregate scan + fix data into a Website -> Page tree for a client-facing
    health report: each page's latest violation count, and how many of its
    issues have a merged Auto-Fix PR, grouped by domain.
    """
    if not is_enabled() or _INIT_ERROR:
        return {"websites": []}
    conn = _conn()
    try:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT TOP (?) Id, Url, TimestampUtc, Violations, PassRate
                FROM dbo.ScanHistory
                WHERE Url IS NOT NULL AND Url <> ''
                ORDER BY TimestampUtc DESC
            """, limit)
            scan_rows = cur.fetchall()
            cur.execute("""
                SELECT PageUrl, RuleId, NodeSignature
                FROM dbo.Fix
                WHERE Merged = 1
            """)
            fix_rows = cur.fetchall()
    finally:
        conn.close()

    # Rows are newest-first, so the first time a URL is seen is its latest scan.
    latest_by_url: dict[str, dict] = {}
    for r in scan_rows:
        if r.Url in latest_by_url:
            continue
        latest_by_url[r.Url] = {
            "last_scan_id": r.Id,
            "last_scanned": _ts(r.TimestampUtc),
            "open_issues": r.Violations or 0,
            "pass_rate": r.PassRate,
        }

    fixed_by_url: dict[str, set] = {}
    for r in fix_rows:
        fixed_by_url.setdefault(r.PageUrl, set()).add((r.RuleId, r.NodeSignature))

    sites: dict[str, list] = {}
    for url, info in latest_by_url.items():
        domain = _urlparse(url).netloc or url
        sites.setdefault(domain, []).append({
            "url": url,
            "last_scan_id": info["last_scan_id"],
            "last_scanned": info["last_scanned"],
            "open_issues": info["open_issues"],
            "fixed_issues": len(fixed_by_url.get(url, ())),
            "pass_rate": info["pass_rate"],
        })

    websites = []
    for domain, pages in sites.items():
        pages.sort(key=lambda p: p["last_scanned"] or "", reverse=True)
        websites.append({
            "domain": domain,
            "page_count": len(pages),
            "open_issues": sum(p["open_issues"] for p in pages),
            "fixed_issues": sum(p["fixed_issues"] for p in pages),
            "pages": pages,
        })
    websites.sort(key=lambda w: w["open_issues"], reverse=True)
    return {"websites": websites}



# ── Activity history: every piece of work, one timeline ────────────────────────

# Report emails have no integration row; they are logged in IntegrationDelivery
# with IntegrationId 0 and the sender in ChannelId (see log_report_email).
_EMAIL_INTEGRATION_ID = 0


def log_report_email(user_id: int, to_email: str, kind: str, record_id: str, ok: bool) -> None:
    log_integration_delivery(_EMAIL_INTEGRATION_ID, f"user:{user_id}", to_email, f"email:{kind}",
                             "sent" if ok else "failed", None if ok else "SMTP send failed", str(record_id))


def _iso_or_none(value):
    """Provider date strings ('...Z') and DB datetimes -> comparable UTC ISO string."""
    if value is None:
        return None
    if isinstance(value, datetime):
        return _ts(value)
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return (dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)).astimezone(timezone.utc).isoformat()
    except ValueError:
        return None


def get_activity(user_id: int, limit: int = 500, all_fixes: bool = False) -> list[dict]:
    """Newest-first timeline of all work: scans, crawls, assistive tests,
    Auto-Fixes, PR approvals/merges, alerts, Slack/Teams/email report
    deliveries, repo connections and schedules.
    Each event: {at, kind, action, target, result, status: ok|fail|info, by, link, ref}.
    Scans, crawls, assistive tests, alerts and schedules are workspace-wide, each
    credited to who ran it (older rows from before UserId was stored show no name);
    fixes, repos and deliveries are this user's."""
    if not is_enabled() or _INIT_ERROR:
        return []
    user = get_user_by_id(user_id) or {}
    me = " ".join(x for x in (user.get("firstName"), user.get("lastName")) if x) or user.get("email") or ""
    ev = []

    def add(at, kind, action, target, result="", status="info", by="", link=None, ref=None):
        at = _iso_or_none(at)
        if at:
            ev.append({"at": at, "kind": kind, "action": action, "target": target or "", "result": result or "",
                       "status": status, "by": by or "", "link": link, "ref": ref})

    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("SELECT TOP (?) s.Id, s.Url, s.TimestampUtc, s.Violations, s.PassRate, COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(u.FirstName, ' ', u.LastName))), ''), u.Email) AS ByName "
                    "FROM dbo.ScanHistory s LEFT JOIN dbo.Users u ON u.Id = s.UserId ORDER BY s.TimestampUtc DESC", limit)
        for r in cur.fetchall():
            add(r.TimestampUtc, "scan", "Page scanned", r.Url,
                f"{r.Violations} failed rule{'s' if r.Violations != 1 else ''} · {r.PassRate}% pass rate",
                "fail" if r.Violations else "ok", r.ByName, ref=f"SCAN-{r.Id}")

        cur.execute("SELECT TOP (?) c.CrawlId, c.RootUrl, c.Status, c.TotalScanned, c.TotalFailed, c.CreatedAt, c.FailureReason, COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(u.FirstName, ' ', u.LastName))), ''), u.Email) AS ByName "
                    "FROM dbo.CrawlJob c LEFT JOIN dbo.Users u ON u.Id = c.UserId ORDER BY c.CreatedAt DESC", limit)
        for r in cur.fetchall():
            ok = (r.Status or "").lower() in ("completed", "complete", "done", "finished")
            failed = (r.Status or "").lower() in ("failed", "error", "cancelled", "canceled")
            add(r.CreatedAt, "crawl", "Site crawl", r.RootUrl,
                f"{r.Status} · {r.TotalScanned} page{'s' if r.TotalScanned != 1 else ''} scanned"
                + (f", {r.TotalFailed} failed" if r.TotalFailed else "")
                + (f" — {r.FailureReason[:120]}" if failed and r.FailureReason else ""),
                "ok" if ok else "fail" if failed else "info", r.ByName, ref=r.CrawlId)

        cur.execute("SELECT TOP (?) a.Id, a.ScanType, a.Url, a.TimestampUtc, a.Passed, COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(u.FirstName, ' ', u.LastName))), ''), u.Email) AS ByName FROM dbo.AssistiveScanHistory a "
                    "LEFT JOIN dbo.Users u ON u.Id = a.UserId ORDER BY a.TimestampUtc DESC", limit)
        for r in cur.fetchall():
            add(r.TimestampUtc, "assistive", f"Assistive test — {(r.ScanType or '').replace('-', ' ')}", r.Url,
                "Passed" if r.Passed else "Failed", "ok" if r.Passed else "fail", r.ByName, ref=f"ASSISTIVE-{r.Id}")

        # Every recorded decision (FixReview): approve, request changes, reject, resubmit.
        cur.execute("""SELECT TOP (?) r.Kind, r.Comment, r.CreatedAt, r.PrUrl, f.Id, f.RuleId, f.PageUrl,
                              COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(u.FirstName, ' ', u.LastName))), ''), u.Email) AS ByName
                       FROM dbo.FixReview r JOIN dbo.Fix f ON f.Id = r.FixId LEFT JOIN dbo.Users u ON u.Id = r.UserId
                       WHERE (? = 1 OR f.UserId = ?) ORDER BY r.CreatedAt DESC""", limit, 1 if all_fixes else 0, user_id)
        reviewed_prs = set()
        labels = {"approved": ("approved", "ok"), "rejected": ("rejected", "fail"),
                  "changes_requested": ("changes requested", "info"), "resubmitted": ("resubmitted", "info")}
        for r in cur.fetchall():
            reviewed_prs.add(r.PrUrl)
            verb, status = labels.get(r.Kind, (r.Kind, "info"))
            add(r.CreatedAt, "review", f"Fix {verb} — {r.RuleId}", r.PageUrl,
                f"{verb.capitalize()} by {r.ByName}" + (f": “{r.Comment}”" if r.Comment else ""),
                status, r.ByName, r.PrUrl, f"FIX-{r.Id}")
        # An Approver (all_fixes) sees every developer's fixes, each credited to its developer.
        cur.execute("""SELECT TOP (?) f.Id, f.PageUrl, f.RuleId, f.Status, f.PrUrl, f.BranchUrl, f.ErrorMessage, f.CreatedAt,
                              f.PrState, f.MergedBy, f.MergedAt, f.ApprovedBy, f.ApprovedAt,
                              f.ApprovalStatus, f.ReviewedAt, f.ReviewComment,
                              LTRIM(RTRIM(CONCAT(u.FirstName, ' ', u.LastName))) AS FixedBy,
                              LTRIM(RTRIM(CONCAT(rv.FirstName, ' ', rv.LastName))) AS Reviewer
                       FROM dbo.Fix f
                       LEFT JOIN dbo.Users u ON u.Id = f.UserId
                       LEFT JOIN dbo.Users rv ON rv.Id = f.ReviewedBy
                       WHERE (? = 1 OR f.UserId = ?) ORDER BY f.CreatedAt DESC
                       OPTION (MAX_GRANT_PERCENT = 1)  -- see get_fixes""", limit, 1 if all_fixes else 0, user_id)
        for r in cur.fetchall():
            ok = r.Status in ("verified", "partial")
            add(r.CreatedAt, "fix", f"Auto-Fix — {r.RuleId}", r.PageUrl,
                ("Fixed, re-scan verified" + (" · pull request opened" if r.PrUrl else "")) if r.Status == "verified"
                else ("Partly fixed" if r.Status == "partial" else (r.ErrorMessage or "Failed")[:160]),
                "ok" if ok else "fail", r.FixedBy or me, r.PrUrl or r.BranchUrl, f"FIX-{r.Id}")
            if r.ApprovalStatus in ("approved", "rejected", "changes_requested") and r.ReviewedAt and r.PrUrl not in reviewed_prs:
                verb = {"approved": "approved", "rejected": "rejected"}.get(r.ApprovalStatus, "changes requested")
                add(r.ReviewedAt, "review", f"Fix {verb} — {r.RuleId}", r.PageUrl,
                    f"{verb.capitalize()} by {r.Reviewer}" + (f": “{r.ReviewComment}”" if r.ReviewComment else ""),
                    {"approved": "ok", "rejected": "fail"}.get(r.ApprovalStatus, "info"), r.Reviewer, r.PrUrl, f"FIX-{r.Id}")
            if r.ApprovedBy:
                add(r.ApprovedAt or r.MergedAt, "review", f"PR approved — {r.RuleId}", r.PageUrl,
                    f"Approved by {r.ApprovedBy}", "ok", r.ApprovedBy, r.PrUrl, f"FIX-{r.Id}")
            if r.PrState == "merged" and r.MergedAt:
                add(r.MergedAt, "review", f"PR merged — {r.RuleId}", r.PageUrl,
                    "Merged" + ("" if r.ApprovedBy else " without a review approval"), "ok", r.MergedBy, r.PrUrl, f"FIX-{r.Id}")

        cur.execute("SELECT TOP (?) al.Id, al.CrawlId, al.RootUrl, al.AlertType, al.Severity, al.Status, al.CreatedAt, COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(u.FirstName, ' ', u.LastName))), ''), u.Email) AS ByName "
                    "FROM dbo.AccessibilityAlert al LEFT JOIN dbo.CrawlJob c ON c.CrawlId = al.CrawlId "
                    "LEFT JOIN dbo.Users u ON u.Id = c.UserId ORDER BY al.CreatedAt DESC", limit)
        for r in cur.fetchall():
            add(r.CreatedAt, "alert", f"Alert — {(r.AlertType or '').replace('_', ' ')}", r.RootUrl,
                f"{r.Severity} · {r.Status}", "fail" if r.Status == "active" else "info", r.ByName, ref=r.CrawlId)

        cur.execute("""SELECT TOP (?) d.ReportType, d.Status, d.SentAt, d.ChannelName, d.ErrorMessage, d.Reference, i.Platform
                       FROM dbo.IntegrationDelivery d
                       LEFT JOIN dbo.Integration i ON i.Id = d.IntegrationId
                       WHERE i.UserId = ? OR (d.IntegrationId = ? AND d.ChannelId = ?)
                       ORDER BY d.SentAt DESC""", limit, user_id, _EMAIL_INTEGRATION_ID, f"user:{user_id}")
        for r in cur.fetchall():
            ok = (r.Status or "").lower() in ("sent", "success", "ok", "delivered")
            via = "email" if (r.ReportType or "").startswith("email:") else (r.Platform or "integration").title()
            what = (r.ReportType or "").removeprefix("email:")
            add(r.SentAt, "report", f"Report sent by {via}", r.ChannelName,
                f"{what} report {r.Reference or ''}".strip() + ("" if ok else f" — failed: {r.ErrorMessage or ''}"),
                "ok" if ok else "fail", me if via == "email" else "", ref=r.Reference)

        cur.execute("SELECT Id, SiteUrl, RepoUrl, Provider, ConnectedAt, Status FROM dbo.RepoLink WHERE UserId = ?", user_id)
        for r in cur.fetchall():
            add(r.ConnectedAt, "setup", f"Repo connected ({r.Provider})", r.SiteUrl, r.RepoUrl, "info", me, r.RepoUrl)

        cur.execute("SELECT cs.Id, cs.RootUrl, cs.Frequency, cs.Enabled, cs.LastRunAt, cs.CreatedAt, COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(u.FirstName, ' ', u.LastName))), ''), u.Email) AS ByName "
                    "FROM dbo.CrawlSchedule cs LEFT JOIN dbo.Users u ON u.Id = cs.UserId")
        for r in cur.fetchall():
            add(r.CreatedAt, "setup", "Schedule created", r.RootUrl,
                f"{r.Frequency}{'' if r.Enabled else ' (paused)'}", "info", r.ByName, ref=f"SCHEDULE-{r.Id}")
    finally:
        conn.close()
    ev.sort(key=lambda e: e["at"], reverse=True)
    return ev[:limit]


# ── Approval workflow ──────────────────────────────────────────────────────────

def get_user_role(user_id: int) -> str:
    """'approver' or 'developer' (the default for every account)."""
    if not is_enabled() or _INIT_ERROR:
        return "developer"
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("SELECT Role FROM dbo.Users WHERE Id = ?", user_id)
        row = cur.fetchone()
    finally:
        conn.close()
    return "approver" if row and (row[0] or "").lower() == "approver" else "developer"


def set_user_role(email: str, role: str | None) -> bool:
    if not is_enabled() or _INIT_ERROR:
        return False
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("UPDATE dbo.Users SET Role = ? WHERE Email = ?", role, email)
        conn.commit()
        return cur.rowcount == 1
    finally:
        conn.close()


def list_users() -> list[dict]:
    """Every account with its role — for the Approver's Team & roles screen."""
    if not is_enabled() or _INIT_ERROR:
        return []
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("SELECT Id, FirstName, LastName, Email, Role, EmailVerified, CreatedAtUtc FROM dbo.Users ORDER BY Email")
        rows = cur.fetchall()
    finally:
        conn.close()
    return [{"id": r.Id, "name": " ".join(x for x in (r.FirstName, r.LastName) if x) or r.Email, "email": r.Email,
             "role": "approver" if (r.Role or "").lower() == "approver" else "developer",
             "verified": bool(r.EmailVerified), "created_at": _ts(r.CreatedAtUtc)} for r in rows]


def set_user_role_by_id(user_id: int, role: str) -> bool:
    """role: 'approver' or 'developer' (stored as NULL, the default)."""
    if not is_enabled() or _INIT_ERROR:
        return False
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("UPDATE dbo.Users SET Role = ? WHERE Id = ?", "approver" if role == "approver" else None, user_id)
        conn.commit()
        return cur.rowcount == 1
    finally:
        conn.close()


def get_approvers() -> list[dict]:
    return [u for u in list_users() if u["role"] == "approver"]


def resubmit_fix(fix_id: int) -> None:
    """Developer updated the PR after "changes requested": back to the Approver's queue.
    Same batch rule as review_fix — every fix on the PR moves together."""
    if not is_enabled() or _INIT_ERROR:
        return
    conn = _conn()
    try:
        conn.cursor().execute("""
            UPDATE dbo.Fix SET ApprovalStatus = 'pending'
            WHERE Id = ? OR PrUrl = (SELECT PrUrl FROM dbo.Fix WHERE Id = ?)
        """, fix_id, fix_id)
        conn.commit()
    finally:
        conn.close()


REVIEW_KINDS = ("approved", "rejected", "changes_requested", "resubmitted")


def add_fix_review(fix_id: int, kind: str, user_id: int, comment: str | None = None) -> None:
    """Append one decision to the audit trail. Stored against the fix's PR, so a
    batch PR's rows all show it."""
    if kind not in REVIEW_KINDS or not is_enabled() or _INIT_ERROR:
        return
    conn = _conn()
    try:
        conn.cursor().execute("""
            INSERT INTO dbo.FixReview (FixId, PrUrl, Kind, UserId, Comment)
            SELECT Id, PrUrl, ?, ?, ? FROM dbo.Fix WHERE Id = ?
        """, kind, user_id, (comment or "")[:1000] or None, fix_id)
        conn.commit()
    finally:
        conn.close()


def get_fix_reviews(pr_urls) -> dict:
    """{pr_url: [{kind, by, comment, at}]} oldest first — the full decision history per PR."""
    urls = [u for u in dict.fromkeys(pr_urls) if u][:2000]
    if not urls or not is_enabled() or _INIT_ERROR:
        return {}
    out: dict = {}
    conn = _conn()
    try:
        cur = conn.cursor()
        for i in range(0, len(urls), 500):  # stay under SQL Server's parameter limit
            chunk = urls[i:i + 500]
            cur.execute(f"""
                SELECT r.PrUrl, r.Kind, r.Comment, r.CreatedAt,
                       COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(u.FirstName, ' ', u.LastName))), ''), u.Email) AS ByName
                FROM dbo.FixReview r LEFT JOIN dbo.Users u ON u.Id = r.UserId
                WHERE r.PrUrl IN ({",".join("?" * len(chunk))})
                ORDER BY r.CreatedAt ASC, r.Id ASC
            """, *chunk)
            for r in cur.fetchall():
                out.setdefault(r.PrUrl, []).append({"kind": r.Kind, "by": r.ByName or "", "comment": r.Comment,
                                                    "at": _ts(r.CreatedAt)})
    finally:
        conn.close()
    return out


def get_fix(fix_id: int) -> dict | None:
    """One fix row (any user) — for the Approver's approve / reject actions."""
    if not is_enabled() or _INIT_ERROR:
        return None
    conn = _conn()
    try:
        cur = conn.cursor()
        cur.execute("SELECT Id, UserId, PageUrl, RuleId, Status, PrUrl, PrState, ApprovalStatus FROM dbo.Fix WHERE Id = ?", fix_id)
        r = cur.fetchone()
    finally:
        conn.close()
    if not r:
        return None
    return {"id": r.Id, "user_id": r.UserId, "page_url": r.PageUrl, "rule_id": r.RuleId, "status": r.Status,
            "pr_url": r.PrUrl, "pr_state": r.PrState, "approval_status": r.ApprovalStatus}


def review_fix(fix_id: int, reviewer_id: int, status: str, comment: str | None,
               pr_state: str | None = None, merged_by: str | None = None) -> None:
    """Record an Approver's decision; pr_state/merged_by when it also merged or closed
    the PR. Applies to every fix on the same PR (a batch fix shares one PR)."""
    if not is_enabled() or _INIT_ERROR:
        return
    conn = _conn()
    try:
        conn.cursor().execute("""
            UPDATE dbo.Fix SET ApprovalStatus = ?, ReviewedBy = ?, ReviewedAt = SYSUTCDATETIME(), ReviewComment = ?,
                   PrState = COALESCE(?, PrState),
                   MergedBy = CASE WHEN ? = 'merged' THEN ? ELSE MergedBy END,
                   MergedAt = CASE WHEN ? = 'merged' THEN CONVERT(NVARCHAR(40), SYSUTCDATETIME(), 127) + 'Z' ELSE MergedAt END,
                   Merged = CASE WHEN ? = 'merged' THEN 1 ELSE Merged END
            WHERE Id = ? OR PrUrl = (SELECT PrUrl FROM dbo.Fix WHERE Id = ?)
        """, status, reviewer_id, (comment or "")[:1000] or None, pr_state, pr_state, merged_by, pr_state, pr_state, fix_id, fix_id)
        conn.commit()
    finally:
        conn.close()

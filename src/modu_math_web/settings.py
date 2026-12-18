from __future__ import annotations

import os
from pathlib import Path

import dj_database_url

BASE_DIR = Path(__file__).resolve().parents[2]


def _load_dotenv(path: Path) -> None:
    if not path.exists():
        return
    for raw_line in path.read_text(encoding="utf-8-sig").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and not os.environ.get(key):
            os.environ[key] = value


from modu_math_web.test_safety import assert_local_test_resources, running_tests  # noqa: E402

if running_tests():
    # Never read real connection strings from .env during tests.
    assert_local_test_resources()
elif os.environ.get("MODU_LOCAL_OFFLINE", "").lower() not in {"1", "true", "yes"}:
    _load_dotenv(BASE_DIR / ".env")

SECRET_KEY = os.environ.get("MODU_MATH_WEB_SECRET_KEY", "dev-secret-key")
DEBUG = os.environ.get("DJANGO_DEBUG", "true").lower() in {"1", "true", "yes"}
STUDIO_DB_PATH = os.environ.get("MODU_STUDIO_DB", "").strip()
STUDIO_POSTGRES_URL = os.environ.get("MODU_STUDIO_POSTGRES_URL", "").strip()
STUDIO_ASSET_ROOT = os.environ.get("MODU_STUDIO_ASSET_ROOT", "").strip()
ALLOWED_HOSTS = [
    host.strip()
    for host in os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")
    if host.strip()
]
EDITOR_PUBLIC_HOST = os.environ.get("MODU_EDITOR_PUBLIC_HOST", "").strip()
if EDITOR_PUBLIC_HOST:
    ALLOWED_HOSTS.append(EDITOR_PUBLIC_HOST)
ROOT_URLCONF = "modu_math_web.urls"
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.common.CommonMiddleware",
    "modu_math_web.learning.middleware.EditorAccessMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
]
INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "rest_framework.authtoken",
    "modu_math_web.editor",
    "modu_math_web.editor_next",
    "modu_math_web.learning",
]
TEMPLATES: list[dict] = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [],
        },
    }
]
WSGI_APPLICATION = "modu_math_web.wsgi.application"
DATABASE_URL = os.environ.get("DATABASE_URL")


def _env_bool(name: str, default: bool = False) -> bool:
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


USE_X_FORWARDED_HOST = bool(EDITOR_PUBLIC_HOST)


def build_database_config(
    database_url: str | None,
    *,
    default_sqlite_path: Path,
    ssl_require: bool | None = None,
    conn_max_age: int | None = None,
    disable_server_side_cursors: bool | None = None,
) -> dict:
    if not database_url:
        return dj_database_url.config(
            default=f"sqlite:///{default_sqlite_path.as_posix()}",
            conn_max_age=0,
            conn_health_checks=False,
        )

    lowered_url = database_url.lower()
    is_supabase = "supabase.co" in lowered_url or "supabase.com" in lowered_url
    is_transaction_pooler = ":6543" in lowered_url

    effective_ssl = is_supabase if ssl_require is None else ssl_require
    effective_disable_cursors = (
        is_transaction_pooler
        if disable_server_side_cursors is None
        else disable_server_side_cursors
    )
    if conn_max_age is not None:
        effective_conn_max_age = conn_max_age
    else:
        effective_conn_max_age = 0 if is_transaction_pooler else 60

    config = dj_database_url.parse(
        database_url,
        conn_max_age=effective_conn_max_age,
        conn_health_checks=effective_conn_max_age > 0,
        ssl_require=effective_ssl,
    )
    if effective_disable_cursors:
        config["DISABLE_SERVER_SIDE_CURSORS"] = True
    return config


_db_ssl_env = os.environ.get("DJANGO_DB_SSL_REQUIRE")
_db_conn_max_age_env = os.environ.get("DJANGO_DB_CONN_MAX_AGE")
_db_disable_cursors_env = os.environ.get("DJANGO_DB_DISABLE_SERVER_SIDE_CURSORS")

DATABASES = {
    "default": build_database_config(
        DATABASE_URL,
        default_sqlite_path=BASE_DIR / "db.sqlite3",
        ssl_require=_env_bool("DJANGO_DB_SSL_REQUIRE") if _db_ssl_env else None,
        conn_max_age=int(_db_conn_max_age_env) if _db_conn_max_age_env else None,
        disable_server_side_cursors=(
            _env_bool("DJANGO_DB_DISABLE_SERVER_SIDE_CURSORS")
            if _db_disable_cursors_env
            else None
        ),
    )
}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STUDENT_STATIC_ROOT = os.environ.get("MODU_STUDENT_STATIC_ROOT")
STATICFILES_DIRS = [STUDENT_STATIC_ROOT] if STUDENT_STATIC_ROOT else []
USE_TZ = True
TIME_ZONE = "Asia/Seoul"
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "modu_math_web.learning.authentication.EditorTokenAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 50,
}
CORS_ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.environ.get(
        "DJANGO_CORS_ALLOWED_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000,capacitor://localhost,https://localhost,http://localhost",
    ).split(",")
    if origin.strip()
]
CORS_ALLOWED_ORIGIN_REGEXES = [
    pattern.strip()
    for pattern in os.environ.get("DJANGO_CORS_ALLOWED_ORIGIN_REGEXES", "").split(",")
    if pattern.strip()
]
CSRF_TRUSTED_ORIGINS = [
    origin.strip()
    for origin in os.environ.get("DJANGO_CSRF_TRUSTED_ORIGINS", "").split(",")
    if origin.strip()
]
if EDITOR_PUBLIC_HOST:
    CSRF_TRUSTED_ORIGINS.append(f"https://{EDITOR_PUBLIC_HOST}")
if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
PROBLEMS_ROOT = Path(
    os.environ.get("MODU_PROBLEMS_ROOT", BASE_DIR / "examples" / "problems")
)
PROBLEM_BANK_WEB_EDITOR = _env_bool("MODU_PROBLEM_BANK_WEB_EDITOR")
STUDIO_HOSTED_WORKFLOW = PROBLEM_BANK_WEB_EDITOR and not DEBUG and _env_bool(
    "MODU_STUDIO_HOSTED_WORKFLOW",
    default=os.environ.get("RENDER_EXTERNAL_HOSTNAME") == "onswim-edu.onrender.com",
)
STUDIO_APPROVED_RELEASE_ONLY = _env_bool("MODU_STUDIO_APPROVED_RELEASE_ONLY")
GOLDEN_PROBLEMS_ROOT = Path(
    os.environ.get("MODU_GOLDEN_PROBLEMS_ROOT", BASE_DIR / "examples" / "golden")
)

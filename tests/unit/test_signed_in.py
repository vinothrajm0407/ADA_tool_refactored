import pytest

from backend.services.crawl_task import _signed_in

STORE_LOGIN = "https://www.tommyjohn.com/account/login"


@pytest.mark.unit
@pytest.mark.parametrize("url, done", [
    # Shopify passwordless: store login -> shopify.com email step -> code step -> account
    (STORE_LOGIN, False),
    ("https://shopify.com/authentication/29647474/login?client_id=x", False),
    ("https://shopify.com/authentication/29647474/verify?code=1", False),
    ("https://shopify.com/29647474/account", True),
    ("https://www.tommyjohn.com/", True),
    # Microsoft / Google sign-in steps never count as done
    ("https://login.microsoftonline.com/common/kmsi", False),
    ("https://accounts.google.com/v3/signin/challenge/pwd", False),
])
def test_signed_in(url, done):
    assert _signed_in(url, STORE_LOGIN, "www.tommyjohn.com") is done


@pytest.mark.unit
def test_same_site_landing_after_password_login():
    # The old rule still holds: back on the site, off the login page.
    assert _signed_in("https://app.example.com/dashboard", "https://app.example.com/login", "app.example.com")
    assert not _signed_in("https://app.example.com/login", "https://app.example.com/login", "app.example.com")


class _FakePage:
    """URLs the window shows, one per second."""
    def __init__(self, urls):
        self.urls, self.i = urls, 0

    @property
    def url(self):
        return self.urls[min(self.i, len(self.urls) - 1)]

    def wait_for_timeout(self, ms):
        self.i += 1


@pytest.mark.unit
def test_passing_through_account_page_does_not_end_the_wait(monkeypatch):
    from backend.services import crawl_task
    monkeypatch.setattr(crawl_task, "_find", lambda *a, **k: None)
    account = "https://shopify.com/29647474/account"
    code = "https://shopify.com/authentication/29647474/login"
    page = _FakePage([STORE_LOGIN, account, code, code, code, account, account, account, account])
    crawl_task._wait_for_person_to_log_in(page, STORE_LOGIN, "shopify.com")
    assert page.i == 7  # not at second 1 (the pass-through): after the code step, then 3 s on the account page


@pytest.mark.unit
def test_person_login_is_saved_and_reused(monkeypatch, tmp_path):
    from backend.services import crawl_task
    monkeypatch.setattr(crawl_task, "_SAVED_LOGINS", str(tmp_path))
    calls = []
    monkeypatch.setattr(crawl_task, "_log_in",
                        lambda *a: calls.append(1) or ({"cookies": [{"name": "c"}]}, "https://shopify.com/1/account"))
    login = {"url": STORE_LOGIN, "username": "test@example.com"}
    first = crawl_task.sign_in(login, "shopify.com", True)
    again = crawl_task.sign_in(login, "shopify.com", True)
    assert len(calls) == 1  # second scan: no window, no code
    assert again[0]["cookies"] == first[0]["cookies"] and again[1] == first[1]
    crawl_task.forget_login(login)
    crawl_task.sign_in(login, "shopify.com", True)
    assert len(calls) == 2  # forgotten (expired): sign in again


@pytest.mark.unit
def test_no_login_url_landing_back_on_scanned_page_is_done():
    # Login URL left empty: the window opens the scanned page itself.
    account = "https://shopify.com/29647474/account"
    assert _signed_in(account, None, "shopify.com")
    assert not _signed_in("https://shopify.com/authentication/29647474/login", None, "shopify.com")


@pytest.mark.unit
def test_site_sign_in_is_kept_per_site(monkeypatch, tmp_path):
    from backend.services import crawl_task
    monkeypatch.setattr(crawl_task, "_SAVED_LOGINS", str(tmp_path))
    acct = "https://shopify.com/29647474/account"
    assert crawl_task.load_site_login(acct) is None
    crawl_task._write_saved(crawl_task._site_path(acct), {"cookies": [{"name": "c"}]})
    # any page on the same site uses it; another site doesn't
    assert crawl_task.load_site_login("https://shopify.com/29647474/orders")["cookies"]
    assert crawl_task.load_site_login("https://www.tommyjohn.com/") is None
    assert crawl_task.site_login_status(acct)["saved"]
    crawl_task.forget_site_login(acct)
    assert not crawl_task.site_login_status(acct)["saved"]

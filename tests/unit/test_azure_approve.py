import json
from unittest.mock import patch

from backend.services.auto_fix_service import approve_pull_request

REPO = "https://dev.azure.com/acme/Web%20Site/_git/shop"


class _Resp:
    def __init__(self, body):
        self.body = json.dumps(body).encode()

    def read(self):
        return self.body

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def test_azure_approval_votes_as_the_token_owner():
    calls = []

    def fake_open(req, timeout=15):
        calls.append((req.get_method(), req.full_url, req.data))
        return _Resp({"authenticatedUser": {"id": "user-123"}} if "connectionData" in req.full_url else {"vote": 10})

    with patch("urllib.request.urlopen", fake_open):
        ok, why = approve_pull_request(REPO, "pat", 7, "azure")

    assert (ok, why) == (True, "")
    assert calls[0][:2] == ("GET", "https://dev.azure.com/acme/_apis/connectionData") and calls[0][2] is None
    method, url, data = calls[1]
    assert method == "PUT"
    assert url == "https://dev.azure.com/acme/Web%20Site/_apis/git/repositories/shop/pullrequests/7/reviewers/user-123?api-version=7.1"
    assert json.loads(data) == {"vote": 10}

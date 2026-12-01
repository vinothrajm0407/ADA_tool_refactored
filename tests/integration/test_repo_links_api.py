"""
Integration tests for repo-linking endpoints (Auto-Fix Phase 0).

Endpoints covered:
  GET    /api/repo-links
  POST   /api/repo-links
  DELETE /api/repo-links/<id>
"""
import json
import urllib.error
from datetime import datetime
from unittest.mock import patch, MagicMock
import pytest


def gh_response(push=True, headers=None):
    """A fake GitHub GET /repos/... response (works as a context manager)."""
    r = MagicMock()
    r.__enter__.return_value = r
    r.read.return_value = json.dumps({"private": False, "permissions": {"push": push}}).encode()
    r.headers = headers or {}
    return r

VALID_BODY = {
    "site_url": "https://example.com",
    "repo_url": "https://github.com/acme/example-site",
    "access_token": "ghp_test_token",
}


class TestRepoLinksList:
    def test_list_returns_items(self, client, db_mock, authed_headers):
        db_mock.get_repo_links.return_value = [
            {"id": 1, "domain": "example.com", "repo_url": "https://github.com/acme/example-site",
             "default_branch": "main", "framework": "react", "connected_at": "2026-08-01T00:00:00Z"},
        ]
        resp = client.get("/api/repo-links", headers=authed_headers)
        assert resp.status_code == 200
        data = resp.get_json()
        assert data["ok"] is True
        assert len(data["links"]) == 1

    def test_empty_list(self, client, db_mock, authed_headers):
        db_mock.get_repo_links.return_value = []
        resp = client.get("/api/repo-links", headers=authed_headers)
        assert resp.status_code == 200
        assert resp.get_json()["links"] == []

    def test_no_auth_401(self, client):
        resp = client.get("/api/repo-links")
        assert resp.status_code == 401


class TestRepoLinksCreate:
    def test_create_success(self, client, db_mock, authed_headers):
        db_mock.save_repo_link.return_value = 7
        with patch("urllib.request.urlopen", return_value=gh_response()) as mock_open:
            resp = client.post("/api/repo-links", json=VALID_BODY, headers=authed_headers)
        assert resp.status_code == 201
        data = resp.get_json()
        assert data["ok"] is True
        assert data["id"] == 7
        assert mock_open.called
        db_mock.save_repo_link.assert_called_once()
        args = db_mock.save_repo_link.call_args[0]
        assert args[1] == "example.com"          # domain
        assert args[5] == "react"                 # framework fixed for MVP

    def test_read_only_account_is_refused(self, client, db_mock, authed_headers):
        with patch("urllib.request.urlopen", return_value=gh_response(push=False)):
            resp = client.post("/api/repo-links", json=VALID_BODY, headers=authed_headers)
        assert resp.status_code == 403 and "Write access" in resp.get_json()["error"]
        db_mock.save_repo_link.assert_not_called()

    def test_classic_token_without_repo_scope_is_refused(self, client, db_mock, authed_headers):
        with patch("urllib.request.urlopen", return_value=gh_response(headers={"X-OAuth-Scopes": "read:user, gist"})):
            resp = client.post("/api/repo-links", json=VALID_BODY, headers=authed_headers)
        assert resp.status_code == 403 and "'repo'" in resp.get_json()["error"]
        db_mock.save_repo_link.assert_not_called()

    def test_developer_token_from_the_approvers_account_is_refused(self, client, db_mock, authed_headers):
        db_mock.get_user_role.return_value = None  # developer
        db_mock.approver_tokens_for_repo.return_value = ["approver-token"]
        with patch("urllib.request.urlopen", return_value=gh_response()),              patch("app._git_login", return_value="vinothrajm0407"):
            resp = client.post("/api/repo-links", json=VALID_BODY, headers=authed_headers)
        assert resp.status_code == 403 and "'vinothrajm0407'" in resp.get_json()["error"]
        db_mock.save_repo_link.assert_not_called()

    def test_developer_with_own_account_and_approvers_are_not_blocked(self, client, db_mock, authed_headers):
        db_mock.save_repo_link.return_value = 7
        db_mock.approver_tokens_for_repo.return_value = ["approver-token"]
        logins = {"ghp_test_token": "vinoth0430", "approver-token": "vinothrajm0407"}
        with patch("urllib.request.urlopen", return_value=gh_response()),              patch("app._git_login", side_effect=lambda prov, tok: logins[tok]):
            db_mock.get_user_role.return_value = None
            assert client.post("/api/repo-links", json=VALID_BODY, headers=authed_headers).status_code == 201
        with patch("urllib.request.urlopen", return_value=gh_response()),              patch("app._git_login", return_value="vinothrajm0407") as login:
            db_mock.get_user_role.return_value = "approver"  # an Approver connecting their own token is fine
            assert client.post("/api/repo-links", json=VALID_BODY, headers=authed_headers).status_code == 201
            login.assert_not_called()

    def test_token_expiry_is_saved(self, client, db_mock, authed_headers):
        db_mock.save_repo_link.return_value = 7
        hdrs = {"X-OAuth-Scopes": "repo, workflow", "GitHub-Authentication-Token-Expiration": "2027-03-01 10:20:30 UTC"}
        with patch("urllib.request.urlopen", return_value=gh_response(headers=hdrs)):
            resp = client.post("/api/repo-links", json=VALID_BODY, headers=authed_headers)
        assert resp.status_code == 201
        assert db_mock.save_repo_link.call_args.kwargs["token_expires_at"] == datetime(2027, 3, 1, 10, 20, 30)

    def test_create_missing_fields_400(self, client, authed_headers):
        resp = client.post("/api/repo-links", json={"site_url": "https://example.com"}, headers=authed_headers)
        assert resp.status_code == 400

    def test_create_bad_repo_url_400(self, client, authed_headers):
        body = {**VALID_BODY, "repo_url": "not-a-github-url"}
        resp = client.post("/api/repo-links", json=body, headers=authed_headers)
        assert resp.status_code == 400

    def test_create_github_validation_fails_502(self, client, db_mock, authed_headers):
        err = urllib.error.HTTPError("url", 404, "Not Found", {}, None)
        with patch("urllib.request.urlopen", side_effect=err):
            resp = client.post("/api/repo-links", json=VALID_BODY, headers=authed_headers)
        assert resp.status_code == 502
        assert resp.get_json()["ok"] is False
        db_mock.save_repo_link.assert_not_called()

    def test_no_auth_401(self, client):
        resp = client.post("/api/repo-links", json=VALID_BODY)
        assert resp.status_code == 401


class TestRepoLinksDelete:
    def test_delete_existing(self, client, db_mock, authed_headers):
        db_mock.delete_repo_link.return_value = True
        resp = client.delete("/api/repo-links/1", headers=authed_headers)
        assert resp.status_code == 200
        assert resp.get_json()["ok"] is True

    def test_delete_nonexistent_404(self, client, db_mock, authed_headers):
        db_mock.delete_repo_link.return_value = False
        resp = client.delete("/api/repo-links/999", headers=authed_headers)
        assert resp.status_code == 404

    def test_no_auth_401(self, client):
        resp = client.delete("/api/repo-links/1")
        assert resp.status_code == 401

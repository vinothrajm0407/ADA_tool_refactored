"""Load test for the read-only API a logged-in user hits most (dashboard, alerts).

Run (backend up on :5000):
    set PERF_EMAIL=...  &  set PERF_PASSWORD=...
    python -m locust -f tests/perf/locustfile.py --host http://127.0.0.1:5000
then open http://localhost:8089. Use 127.0.0.1, not localhost: on Windows
"localhost" tries IPv6 first and adds ~2s to every request. Headless / CI:
    python -m locust -f tests/perf/locustfile.py --host http://127.0.0.1:5000 --headless -u 5 -r 1 -t 1m --csv perf_results

POST /api/scan and crawls are left out on purpose: each launches a real browser
and visits the target site, so load-testing them hammers someone else's server.
"""
import os

from locust import HttpUser, between, task


class AppUser(HttpUser):
    wait_time = between(1, 3)  # think time between clicks, like a real user

    def on_start(self):
        r = self.client.post("/api/auth/login", json={
            "email": os.environ["PERF_EMAIL"], "password": os.environ["PERF_PASSWORD"]})
        r.raise_for_status()
        self.client.headers["Authorization"] = f"Bearer {r.json()['token']}"

    @task(5)
    def dashboard_crawls(self):
        self.client.get("/api/crawls?limit=25")

    @task(3)
    def alerts_unread_count(self):
        self.client.get("/api/alerts/unread-count")

    @task(1)
    def who_am_i(self):
        self.client.get("/api/auth/me")

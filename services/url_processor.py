"""
URL processing: runs ADA check using axe-playwright-python (Playwright + axe-core)
and returns axe-core JSON for the frontend to show on the ADA Results page.

Execution uses the same Playwright path as scripts/run_ada_check_python.py.
Requires: pip install axe-playwright-python && python -m playwright install chromium
"""
import base64
import json
import logging
import re
import sys
from pathlib import Path

logger = logging.getLogger(__name__)

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))
OUTPUT_JSON = PROJECT_ROOT / "output" / "ada_result.json"

from scripts.run_ada_check_python import BROWSER_ARGS, load_page_checked, scanner_user_agent  # noqa: E402  (needs PROJECT_ROOT on sys.path)
import threading  # noqa: E402
from contextlib import contextmanager  # noqa: E402

_shared = threading.local()


@contextmanager
def _page_for(url: str, assisted: bool, viewport: dict, settle_ms: int = 800):
    """A loaded page for an Assistive Testing module. Inside
    run_assistive_modules() it is the one page already loaded for every
    selected module (one browser, one page load); on its own, a fresh browser
    loads the url, as each module always did."""
    shared = getattr(_shared, "page", None)
    if shared is not None:
        yield shared
        return
    from playwright.sync_api import sync_playwright
    from backend.services.crawl_task import add_session_storage, load_site_login
    session = load_site_login(url)  # signed in earlier with "Sign in to this site"
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=not assisted, args=BROWSER_ARGS)
        context = browser.new_context(
            viewport=viewport, ignore_https_errors=True,
            # Harmless on every other site — only an ngrok-tunneled dev URL checks
            # for this header, to skip its free-tier browser-warning interstitial.
            extra_http_headers={"ngrok-skip-browser-warning": "true"},
            user_agent=scanner_user_agent(browser, headless=not assisted),
            storage_state=session,
        )
        add_session_storage(context, session)
        try:
            page = context.new_page()
            load_page_checked(page, url, assisted, settle_ms=settle_ms)
            yield page
        finally:
            context.close()
            browser.close()


def _safe_int(value, default=0):
    try:
        return int(value)
    except Exception:
        return default


def _extract_fix_text(failure_summary: str) -> str:
    """
    Convert axe failureSummary into a short readable fix line.
    Removes generic prefixes like 'Fix any of the following:'.
    """
    text = (failure_summary or "").strip()
    if not text:
        return ""
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        line = line.replace("Fix all of the following:", "").replace("Fix any of the following:", "").replace("Fix one of the following:", "").strip()
        if line:
            return line
    return ""


def _extract_ratio_info(failure_summary: str) -> dict:
    """
    Parse ratio details from axe color-contrast failure summary.
    Example source text: "insufficient color contrast of 4.31 ... Expected contrast ratio of 4.5:1"
    """
    text = (failure_summary or "").strip()
    if not text:
        return {"current": None, "required": None, "gap": None}

    current_match = re.search(r"contrast of\s+([0-9]+(?:\.[0-9]+)?)", text, flags=re.IGNORECASE)
    required_match = re.search(r"Expected contrast ratio of\s+([0-9]+(?:\.[0-9]+)?)", text, flags=re.IGNORECASE)

    current = float(current_match.group(1)) if current_match else None
    required = float(required_match.group(1)) if required_match else None
    gap = round((required - current), 2) if current is not None and required is not None else None
    return {"current": current, "required": required, "gap": gap}


def process_url(url: str, include_best_practices: bool = False, write_output: bool = False,
                assisted: bool = False, login: dict | None = None) -> dict:
    """
    Run ADA check for the given URL using Playwright + axe (axe-playwright-python).
    Returns dict with axeResult (full axe report) and message.
    """
    url = (url or "").strip()
    if not url:
        raise ValueError("URL is required")

    from scripts.run_ada_check_python import run_axe_playwright, audit_running

    try:
        with audit_running():
            axe_result = run_axe_playwright(url, include_best_practices=include_best_practices, assisted=assisted,
                                            login=login)
    except Exception as e:
        logger.exception("Playwright scan failed for %s", url)
        raise

    if write_output:
        OUTPUT_JSON.parent.mkdir(parents=True, exist_ok=True)
        with open(OUTPUT_JSON, "w", encoding="utf-8") as f:
            json.dump(axe_result, f, indent=2)

    return {
        "url": url,
        "message": "ADA check completed",
        "axeResult": axe_result,
        "includeBestPractices": include_best_practices,
        "usedFallback": False,
    }


def run_keyboard_assisted_test(url: str, assisted: bool = False) -> dict:
    """
    Run a lightweight automated keyboard test for a URL.
    Returns pass/fail-style checks and simple evidence.
    """
    url = (url or "").strip()
    if not url:
        raise ValueError("URL is required")

    checks = []
    focus_path = []
    errors = []
    page_title = ""
    focusable_count = 0

    with _page_for(url, assisted, {"width": 1366, "height": 768}) as page:
        try:
            page_title = page.title() or ""

            focusable_count = _safe_int(page.evaluate("""
              () => {
                const nodes = document.querySelectorAll(
                  'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'
                );
                return Array.from(nodes).filter((el) => !el.disabled && el.offsetParent !== null).length;
              }
            """))
            checks.append({
                "id": "focusable-elements-present",
                "label": "Focusable elements detected",
                "passed": focusable_count > 0,
                "details": f"{focusable_count} visible focusable elements found",
            })

            page.keyboard.press("Tab")
            page.wait_for_timeout(120)

            active_exists = bool(page.evaluate("() => !!document.activeElement"))
            checks.append({
                "id": "initial-focus-reachable",
                "label": "Initial keyboard focus is reachable",
                "passed": active_exists,
                "details": "Tab key moved focus to an element" if active_exists else "No focused element after Tab",
            })

            for _ in range(8):
                info = page.evaluate("""
                  () => {
                    const el = document.activeElement;
                    if (!el || el === document.body) return null;
                    const tag = (el.tagName || '').toLowerCase();

                    // ID is always the most specific selector
                    if (el.id) return `${tag}#${el.id}`;

                    // Links: prefer the href path
                    if (tag === 'a') {
                      const href = el.getAttribute('href') || '';
                      if (href && href !== '#' && href !== '/') return `a[href="${href.slice(0, 60)}"]`;
                      const text = (el.textContent || '').trim().slice(0, 30);
                      if (text) return `a("${text}")`;
                    }

                    // Inputs: type + name/placeholder
                    if (tag === 'input') {
                      const type = el.type ? `[type="${el.type}"]` : '';
                      const name = el.name ? `[name="${el.name}"]` : '';
                      const ph = (!name && el.placeholder) ? `[placeholder="${el.placeholder.slice(0,30)}"]` : '';
                      return `input${type}${name}${ph}`;
                    }

                    // Buttons: visible text
                    if (tag === 'button') {
                      const text = (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30);
                      return text ? `button("${text}")` : 'button';
                    }

                    // Select / textarea: name or placeholder
                    if (tag === 'select' || tag === 'textarea') {
                      const name = el.name ? `[name="${el.name}"]` : '';
                      return `${tag}${name}`;
                    }

                    // aria-label / title as fallback descriptor
                    const aria = el.getAttribute('aria-label') || el.getAttribute('title') || '';
                    if (aria) return `${tag}[aria-label="${aria.slice(0, 40)}"]`;

                    // Class-based fallback (first 2 classes only)
                    const cls = (typeof el.className === 'string' && el.className.trim())
                      ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.')
                      : '';

                    return `${tag}${cls}` || tag;
                  }
                """)
                if info:
                    focus_path.append(info)
                page.keyboard.press("Tab")
                page.wait_for_timeout(80)

            unique_focus_count = len(set(focus_path))
            checks.append({
                "id": "tab-navigation-progresses",
                "label": "Tab navigation progresses across elements",
                "passed": unique_focus_count >= 3,
                "details": f"{unique_focus_count} unique focused elements during tab sequence",
            })

            focus_visible = bool(page.evaluate("""
              () => {
                const el = document.activeElement;
                if (!el) return false;
                const s = window.getComputedStyle(el);
                const outlineVisible = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth || '0') > 0;
                const shadowVisible = s.boxShadow && s.boxShadow !== 'none';
                return outlineVisible || shadowVisible;
              }
            """))
            checks.append({
                "id": "focus-indicator-visible",
                "label": "Focused element has a visible indicator",
                "passed": focus_visible,
                "details": "Outline or focus ring detected" if focus_visible else "No clear outline/shadow on focused element",
            })
        except Exception as e:
            errors.append(str(e))

    passed = all(c.get("passed") for c in checks) and len(errors) == 0 and len(checks) > 0
    failed_checks = [c for c in checks if not c.get("passed")]

    return {
        "url": url,
        "module": "keyboard",
        "ok": len(errors) == 0,
        "passed": passed,
        "title": page_title,
        "checks": checks,
        "failedChecks": failed_checks,
        "focusPathSample": focus_path[:8],
        "errors": errors,
        "summary": (
            "Keyboard automated checks passed."
            if passed
            else f"Keyboard automated checks found {len(failed_checks)} issue(s)."
        ),
    }


def run_color_contrast_assisted_test(url: str, assisted: bool = False) -> dict:
    """
    Run automated color contrast checks for a URL using axe rule: color-contrast.
    Returns pass/fail summary and affected element samples.
    """
    url = (url or "").strip()
    if not url:
        raise ValueError("URL is required")

    from axe_playwright_python.sync_playwright import Axe

    # Only axe's color-contrast rule and no screenshots. This used to run the
    # whole page scan (every WCAG rule + a full-page and up to 10 element
    # screenshots) just to read one rule — the slowest module, and on a busy
    # machine it ran out of memory (MemoryError, 2026-10-22). Same viewport as
    # the page scan, since contrast results depend on layout.
    with _page_for(url, assisted, {"width": 1920, "height": 1080}, settle_ms=3000) as page:
        axe_result = Axe().run(page, options={"runOnly": {"type": "rule", "values": ["color-contrast"]}}).response or {}
    violations = axe_result.get("violations") or []
    contrast_rules = [v for v in violations if (v.get("id") or "").lower() == "color-contrast"]

    total_nodes = 0
    samples = []
    ratio_values = []
    grouped = {}
    for rule in contrast_rules:
        nodes = rule.get("nodes") or []
        total_nodes += len(nodes)
        for node in nodes:
            failure_summary = node.get("failureSummary") or ""
            target = node.get("target") or []
            if isinstance(target, list):
                target_text = " ".join([str(t) for t in target])
            else:
                target_text = str(target)

            # Extract structured color data from axe's "any" checks
            axe_data = {}
            for check in (node.get("any") or []):
                if check.get("id") in ("color-contrast", "color-contrast-enhanced"):
                    axe_data = check.get("data") or {}
                    break

            ratio = _extract_ratio_info(failure_summary)
            # Prefer axe's structured contrastRatio over regex extraction
            if axe_data.get("contrastRatio") is not None:
                try:
                    ratio["current"] = round(float(axe_data["contrastRatio"]), 2)
                except (TypeError, ValueError):
                    pass

            if ratio["current"] is not None:
                ratio_values.append(ratio["current"])

            fg_color = axe_data.get("fgColor") or ""
            bg_color = axe_data.get("bgColor") or ""

            samples.append({
                "target": target_text or "Unknown target",
                "summary": _extract_fix_text(failure_summary),
                # Full (untruncated) outerHTML — Auto-Fix needs an exact match
                # against the real source, a truncated snippet would weaken that.
                "html": node.get("html") or "",
                "ratio": ratio,
                "fgColor": fg_color,
                "bgColor": bg_color,
                "fontSize": axe_data.get("fontSize") or "",
                "fontWeight": axe_data.get("fontWeight") or "",
            })

            key = target_text or "Unknown target"
            if key not in grouped:
                grouped[key] = {
                    "target": key,
                    "count": 0,
                    "summary": _extract_fix_text(failure_summary),
                    "html": node.get("html") or "",
                    "ratio": ratio,
                    "fgColor": fg_color,
                    "bgColor": bg_color,
                }
            grouped[key]["count"] += 1

    grouped_targets = sorted(grouped.values(), key=lambda x: x["count"], reverse=True)
    min_ratio = round(min(ratio_values), 2) if ratio_values else None
    avg_ratio = round(sum(ratio_values) / len(ratio_values), 2) if ratio_values else None

    passed = len(contrast_rules) == 0
    checks = [
        {
            "id": "color-contrast-rule",
            "label": "Axe color contrast rule",
            "passed": passed,
            "details": "No color contrast violations found" if passed else f"{len(contrast_rules)} contrast rule violation(s), {total_nodes} affected element(s)",
        }
    ]

    return {
        "url": url,
        "module": "color-contrast",
        "ok": True,
        "passed": passed,
        "checks": checks,
        "failedChecks": [] if passed else checks,
        "totalContrastRules": len(contrast_rules),
        "totalAffectedElements": total_nodes,
        "affectedSamples": samples[:200],
        "groupedTargets": grouped_targets[:200],
        "ratioOverview": {
            "requiredAA": 4.5,
            "lowestFound": min_ratio,
            "averageFound": avg_ratio,
            "sampleCount": len(ratio_values),
        },
        "summary": (
            "Color contrast automated checks passed."
            if passed
            else f"Color contrast checks found {total_nodes} affected element(s)."
        ),
    }


def run_page_structure_assisted_test(url: str, assisted: bool = False) -> dict:
    """
    Audit page structure: heading hierarchy and landmark regions.
    Uses Playwright to extract the real DOM state, plus axe for violations.
    """
    url = (url or "").strip()
    if not url:
        raise ValueError("URL is required")

    headings = []
    landmarks = []
    page_title = ""
    errors = []

    try:
        with _page_for(url, assisted, {"width": 1366, "height": 768}) as page:
            page_title = page.title() or ""

            headings = page.evaluate("""() => {
                const hs = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6'));
                return hs.map(h => ({
                    level: parseInt(h.tagName[1], 10),
                    text: (h.innerText || h.textContent || '').trim().slice(0, 120),
                    id: h.id || '',
                    visible: h.offsetParent !== null || h.offsetWidth > 0 || h.offsetHeight > 0,
                    outerHTML: h.outerHTML || '',
                }));
            }""")

            landmarks = page.evaluate("""() => {
                const ROLE_TO_LABEL = {
                    main: 'main', navigation: 'navigation', banner: 'banner',
                    contentinfo: 'contentinfo', complementary: 'complementary',
                    search: 'search', form: 'form', region: 'region',
                };
                const IMPLICIT = {
                    main: 'main', nav: 'navigation', header: 'banner',
                    footer: 'contentinfo', aside: 'complementary',
                    form: 'form', section: 'region',
                };
                const elems = Array.from(document.querySelectorAll(
                    'main,[role="main"],nav,[role="navigation"],header,[role="banner"],' +
                    'footer,[role="contentinfo"],aside,[role="complementary"],' +
                    '[role="search"],[role="form"],[role="region"],section[aria-label],section[aria-labelledby]'
                ));
                return elems.map(el => {
                    const explicitRole = (el.getAttribute('role') || '').toLowerCase();
                    const tagRole = IMPLICIT[el.tagName.toLowerCase()] || '';
                    const role = explicitRole || tagRole || 'region';
                    const ariaLabel = el.getAttribute('aria-label') || '';
                    const ariaLabelledby = el.getAttribute('aria-labelledby') || '';
                    return {
                        role: ROLE_TO_LABEL[role] || role,
                        tagName: el.tagName.toLowerCase(),
                        label: ariaLabel,
                        labelledby: ariaLabelledby,
                        visible: el.offsetParent !== null,
                        outerHTML: el.outerHTML || '',
                    };
                });
            }""")
    except Exception as exc:
        errors.append(str(exc))

    # ── Analyze heading hierarchy ─────────────────────────────────────────────
    visible_headings = [h for h in headings if h.get("visible", True)]
    heading_issues = []

    h1_count = sum(1 for h in visible_headings if h["level"] == 1)
    if h1_count == 0:
        heading_issues.append({
            "type": "no_h1",
            "severity": "error",
            "message": "Page has no H1 heading",
            "detail": "Every page should have exactly one H1 that describes the page content.",
        })
    elif h1_count > 1:
        heading_issues.append({
            "type": "multiple_h1",
            "severity": "warning",
            "message": f"Page has {h1_count} H1 headings",
            "detail": "Most pages should have exactly one H1 heading.",
        })

    prev_level = 0
    for h in visible_headings:
        if prev_level > 0 and h["level"] > prev_level + 1:
            heading_issues.append({
                "type": "skipped_level",
                "severity": "error",
                "message": f"Heading level skips from H{prev_level} to H{h['level']}",
                "detail": f'Near: "{h["text"][:60]}"',
                # One specific heading is responsible here (unlike no_h1/multiple_h1,
                # which describe the whole page) — real outerHTML lets Auto-Fix
                # locate and patch this exact element.
                "html": h.get("outerHTML", ""),
            })
        prev_level = h["level"]

    # ── Analyze landmark regions ──────────────────────────────────────────────
    visible_landmarks = [l for l in landmarks if l.get("visible", True)]
    landmark_issues = []

    roles_present = {l["role"] for l in visible_landmarks}
    if "main" not in roles_present:
        landmark_issues.append({
            "type": "no_main",
            "severity": "error",
            "message": "Page has no <main> landmark",
            "detail": "Every page should have a <main> landmark to identify the primary content area.",
        })

    nav_count = sum(1 for l in visible_landmarks if l["role"] == "navigation")
    unlabelled_navs = [l for l in visible_landmarks if l["role"] == "navigation" and not l.get("label") and not l.get("labelledby")]
    if nav_count > 1 and len(unlabelled_navs) > 1:
        landmark_issues.append({
            "type": "unlabelled_navs",
            "severity": "warning",
            "message": f"{nav_count} navigation landmarks found but none are labelled",
            "detail": "When a page has multiple <nav> elements, each should have a unique aria-label.",
        })

    # ── Build checks ──────────────────────────────────────────────────────────
    all_issues = heading_issues + landmark_issues
    error_issues = [i for i in all_issues if i.get("severity") == "error"]
    passed = len(error_issues) == 0 and not errors

    checks = [
        {
            "id": "heading-hierarchy",
            "label": "Heading hierarchy is logical",
            "passed": len([i for i in heading_issues if i.get("severity") == "error"]) == 0,
            "details": f"{len(visible_headings)} heading(s) found, {len(heading_issues)} issue(s)" if visible_headings else "No headings found",
        },
        {
            "id": "landmark-regions",
            "label": "Key landmark regions present",
            "passed": "main" in roles_present,
            "details": f"{len(set(l['role'] for l in visible_landmarks))} unique landmark type(s) detected",
        },
    ]

    return {
        "url": url,
        "module": "page-structure",
        "ok": not bool(errors),
        "passed": passed,
        "title": page_title,
        "checks": checks,
        "failedChecks": [c for c in checks if not c["passed"]],
        "headings": visible_headings[:100],
        "headingIssues": heading_issues,
        "landmarks": visible_landmarks[:50],
        "landmarkIssues": landmark_issues,
        "errors": errors,
        "summary": (
            "Page structure checks passed."
            if passed
            else f"Found {len(all_issues)} structural issue(s)."
        ),
    }


def run_forms_accessibility_test(url: str, assisted: bool = False) -> dict:
    """
    Audit form accessibility: labels, required fields, autocomplete, fieldset/legend.
    Uses Playwright to extract the live DOM state.
    """
    url = (url or "").strip()
    if not url:
        raise ValueError("URL is required")

    fields = []
    form_groups = {}
    page_title = ""
    errors = []

    try:
        with _page_for(url, assisted, {"width": 1366, "height": 768}) as page:
            page_title = page.title() or ""

            fields = page.evaluate("""() => {
                const AUTOCOMPLETE_MAP = {
                    name: 'name', email: 'email', tel: 'tel', phone: 'tel',
                    fname: 'given-name', firstname: 'given-name',
                    lname: 'family-name', lastname: 'family-name',
                    address: 'street-address', city: 'address-level2',
                    zip: 'postal-code', postcode: 'postal-code',
                    country: 'country', dob: 'bday', birthday: 'bday',
                    username: 'username', password: 'current-password',
                    newpassword: 'new-password', cardnumber: 'cc-number',
                };

                function guessToken(el) {
                    const key = ((el.id || '') + ' ' + (el.name || '') + ' ' +
                                 Array.from(el.classList).join(' ')).toLowerCase()
                                 .replace(/[-_\\s]/g, '');
                    for (const [pat, token] of Object.entries(AUTOCOMPLETE_MAP)) {
                        if (key.includes(pat)) return token;
                    }
                    return null;
                }

                const inputs = Array.from(document.querySelectorAll(
                    'input:not([type="hidden"]):not([type="submit"]):not([type="button"])' +
                    ':not([type="reset"]):not([type="image"]),select,textarea'
                ));

                return inputs.map(el => {
                    const id = el.id || '';
                    const type = el.getAttribute('type') || el.tagName.toLowerCase();
                    const name = el.name || '';
                    const visible = !!(el.offsetParent !== null || el.offsetWidth > 0 || el.offsetHeight > 0);

                    let labelText = '';
                    let labelMethod = 'none';

                    if (el.getAttribute('aria-label')) {
                        labelText = el.getAttribute('aria-label').trim();
                        labelMethod = 'aria-label';
                    } else if (el.getAttribute('aria-labelledby')) {
                        const ref = document.getElementById(el.getAttribute('aria-labelledby'));
                        labelText = ref ? (ref.innerText || ref.textContent || '').trim() : '';
                        labelMethod = 'aria-labelledby';
                    } else if (id) {
                        const lbl = document.querySelector('label[for="' + CSS.escape(id) + '"]');
                        if (lbl) {
                            labelText = (lbl.innerText || lbl.textContent || '').trim();
                            labelMethod = 'label-for';
                        }
                    }
                    if (!labelText) {
                        const wrap = el.closest('label');
                        if (wrap) {
                            labelText = (wrap.innerText || wrap.textContent || '').trim();
                            labelMethod = 'wrapping-label';
                        }
                    }
                    if (!labelText && el.getAttribute('title')) {
                        labelText = el.getAttribute('title').trim();
                        labelMethod = 'title';
                    }
                    if (!labelText && el.getAttribute('placeholder')) {
                        labelText = el.getAttribute('placeholder').trim();
                        labelMethod = 'placeholder-only';
                    }

                    const hasLabel = labelMethod !== 'none' && labelMethod !== 'placeholder-only';
                    const hasPlaceholderOnly = labelMethod === 'placeholder-only';

                    const required = el.required || el.getAttribute('aria-required') === 'true';
                    const autocompleteVal = el.getAttribute('autocomplete') || '';
                    const hasAutocomplete = !!autocompleteVal && autocompleteVal !== 'off';
                    const suggestedToken = guessToken(el);
                    const needsAutocomplete = !!suggestedToken && !hasAutocomplete;

                    let selector = id ? '#' + id : (name ? '[name="' + name + '"]' : el.tagName.toLowerCase());
                    if (!id && !name && type) selector += '[type="' + type + '"]';

                    return {
                        id, type, name, visible,
                        labelText: labelText.slice(0, 100),
                        hasLabel, labelMethod, hasPlaceholderOnly,
                        hasRequired: !!required,
                        hasAutocomplete, autocompleteValue: autocompleteVal,
                        suggestedAutocomplete: suggestedToken,
                        needsAutocomplete,
                        inFieldset: !!el.closest('fieldset'),
                        selector,
                        outerHTML: el.outerHTML || '',
                    };
                });
            }""")

            form_groups = page.evaluate("""() => {
                const radio = {}, checkbox = {};
                document.querySelectorAll('input[type="radio"],input[type="checkbox"]').forEach(el => {
                    const n = el.name || '';
                    if (!n) return;
                    const bucket = el.type === 'radio' ? radio : checkbox;
                    if (!bucket[n]) bucket[n] = { name: n, type: el.type, count: 0, inFieldset: false };
                    bucket[n].count++;
                    if (el.closest('fieldset')) bucket[n].inFieldset = true;
                });

                const groups = [...Object.values(radio), ...Object.values(checkbox)]
                    .filter(g => g.count > 1)
                    .map(g => ({ ...g, hasMissingFieldset: !g.inFieldset }));

                const fieldsets = Array.from(document.querySelectorAll('fieldset')).map(fs => {
                    const legend = fs.querySelector('legend');
                    return {
                        hasLegend: !!legend,
                        legendText: legend ? (legend.innerText || legend.textContent || '').trim().slice(0, 80) : '',
                        outerHTML: fs.outerHTML || '',
                    };
                });

                return { groups, fieldsets };
            }""")
    except Exception as exc:
        errors.append(str(exc))

    visible_fields = [f for f in fields if f.get("visible", True)]

    unlabelled = [f for f in visible_fields if not f["hasLabel"] and not f["hasPlaceholderOnly"]]
    placeholder_only = [f for f in visible_fields if f.get("hasPlaceholderOnly")]
    needs_autocomplete = [f for f in visible_fields if f.get("needsAutocomplete")]

    groups = form_groups.get("groups", []) if isinstance(form_groups, dict) else []
    fieldsets = form_groups.get("fieldsets", []) if isinstance(form_groups, dict) else []
    missing_fieldset_groups = [g for g in groups if g.get("hasMissingFieldset")]
    fieldsets_no_legend = [fs for fs in fieldsets if not fs["hasLegend"]]

    checks = [
        {
            "id": "label_coverage",
            "label": "All interactive inputs have labels",
            "passed": len(unlabelled) == 0,
            "details": (
                f"{len(visible_fields) - len(unlabelled)} of {len(visible_fields)} inputs are labelled"
                if visible_fields else "No form inputs found"
            ),
            "wcag": "1.3.1",
        },
        {
            "id": "no_placeholder_only",
            "label": "No input relies solely on placeholder as label",
            "passed": len(placeholder_only) == 0,
            "details": (
                f"{len(placeholder_only)} input(s) use placeholder as their only label"
                if placeholder_only else "No placeholder-only inputs found"
            ),
            "wcag": "1.3.1",
        },
        {
            "id": "autocomplete",
            "label": "Personal data fields have autocomplete attributes",
            "passed": len(needs_autocomplete) == 0,
            "details": (
                f"{len(needs_autocomplete)} field(s) likely need an autocomplete attribute"
                if needs_autocomplete else "Autocomplete attributes look good"
            ),
            "wcag": "1.3.5",
        },
        {
            "id": "fieldset_groups",
            "label": "Radio/checkbox groups wrapped in fieldset",
            "passed": len(missing_fieldset_groups) == 0,
            "details": (
                f"{len(missing_fieldset_groups)} group(s) missing <fieldset>"
                if missing_fieldset_groups else "All radio/checkbox groups use <fieldset>"
            ),
            "wcag": "1.3.1",
        },
        {
            "id": "fieldset_legend",
            "label": "All fieldsets have a legend",
            "passed": len(fieldsets_no_legend) == 0,
            "details": (
                f"{len(fieldsets_no_legend)} <fieldset>(s) missing <legend>"
                if fieldsets_no_legend else "All fieldsets have legends"
            ),
            "wcag": "1.3.1",
        },
    ]

    # Each issue below is tied to one specific input/fieldset element, so its
    # real outerHTML rides along for Auto-Fix to locate and patch it — except
    # missing_fieldset, which describes several existing inputs needing a new
    # *wrapping* element, not one existing element to patch; no single outerHTML
    # applies there, so it's left out (Auto-Fix has nothing to anchor a match to).
    issues = []
    for f in unlabelled:
        issues.append({
            "type": "missing_label",
            "severity": "error",
            "message": "Input missing label",
            "detail": f"{f['selector']} (type: {f['type']}) has no associated label",
            "wcag": "1.3.1",
            "selector": f["selector"],
            "html": f.get("outerHTML", ""),
        })
    for f in placeholder_only:
        issues.append({
            "type": "placeholder_only",
            "severity": "warning",
            "message": "Placeholder used as only label",
            "detail": f"{f['selector']} uses \"{f['labelText']}\" as its only label — placeholder disappears on input",
            "wcag": "1.3.1",
            "selector": f["selector"],
            "html": f.get("outerHTML", ""),
        })
    for f in needs_autocomplete:
        issues.append({
            "type": "missing_autocomplete",
            "severity": "warning",
            "message": "Missing autocomplete attribute",
            "detail": f"{f['selector']} (label: \"{f.get('labelText', '')}\") should have autocomplete=\"{f['suggestedAutocomplete']}\"",
            "wcag": "1.3.5",
            "selector": f["selector"],
            "html": f.get("outerHTML", ""),
        })
    for g in missing_fieldset_groups:
        issues.append({
            "type": "missing_fieldset",
            "severity": "error",
            "message": f"{g['type'].capitalize()} group missing fieldset",
            "detail": f"Group name=\"{g['name']}\" has {g['count']} {g['type']} inputs with no wrapping <fieldset>",
            "wcag": "1.3.1",
            "selector": f"[name=\"{g['name']}\"]",
        })
    for fs in fieldsets_no_legend:
        issues.append({
            "type": "missing_legend",
            "severity": "warning",
            "message": "Fieldset missing legend",
            "detail": "A <fieldset> element has no <legend> to describe the group",
            "wcag": "1.3.1",
            "selector": "fieldset",
            "html": fs.get("outerHTML", ""),
        })

    passed_count = sum(1 for c in checks if c["passed"])
    score = round((passed_count / len(checks)) * 100) if checks else 100
    error_issues = [i for i in issues if i["severity"] == "error"]

    return {
        "passed": len(error_issues) == 0 and not errors,
        "title": page_title,
        "score": score,
        "totalFields": len(visible_fields),
        "labelledFields": len(visible_fields) - len(unlabelled) - len(placeholder_only),
        "unlabelledFields": len(unlabelled),
        "placeholderOnlyFields": len(placeholder_only),
        "needsAutocompleteFields": len(needs_autocomplete),
        "totalGroups": len(groups),
        "missingFieldsetGroups": len(missing_fieldset_groups),
        "checks": checks,
        "fields": visible_fields,
        "issues": issues,
        "errors": errors,
    }


# ─── Screen reader readiness ──────────────────────────────────────────────────
# Reads the browser's own accessibility tree (what NVDA/JAWS/VoiceOver are fed),
# not the DOM, so names come from Chrome's real accessible-name computation.

_SR_CONTROL_ROLES = {
    "button", "link", "textbox", "searchbox", "combobox", "checkbox", "radio", "switch",
    "slider", "spinbutton", "menuitem", "menuitemcheckbox", "menuitemradio", "tab",
    "listbox", "option", "treeitem",
}
_SR_IMAGE_ROLES = {"image", "img"}
_SR_LIST_ROLES = _SR_CONTROL_ROLES | _SR_IMAGE_ROLES | {
    "heading", "main", "navigation", "banner", "contentinfo", "complementary",
    "region", "form", "search", "dialog", "alertdialog",
}
_SR_VAGUE_NAMES = {
    "click here", "here", "click", "read more", "more", "learn more", "more info",
    "details", "continue", "continue reading", "link", "button", "this", "go",
}
_SR_PLACEHOLDER_ALT = re.compile(
    r"\.(png|jpe?g|gif|svg|webp|avif|bmp)\b"
    r"|^(img|image|photo|picture|pic|graphic|icon|logo|banner|untitled|placeholder)[\s_-]*\d*$"
    r"|^(img|dsc|screenshot)[\s_-]?\d+",
    re.I,
)


def _sr_reading_list(cdp) -> list[dict]:
    """The accessibility tree in reading order, keeping the roles a screen
    reader user navigates by. Each item: {role, name, level?, backendId}."""
    nodes = cdp.send("Accessibility.getFullAXTree").get("nodes", [])
    by_id = {n["nodeId"]: n for n in nodes}
    out, stack = [], nodes[:1]
    while stack and len(out) < 400:
        n = stack.pop()
        role = (n.get("role") or {}).get("value", "")
        if not n.get("ignored") and role in _SR_LIST_ROLES:
            item = {"role": role, "name": str((n.get("name") or {}).get("value") or "").strip()[:160],
                    "backendId": n.get("backendDOMNodeId")}
            for p in n.get("properties", []):
                if p.get("name") == "level":
                    item["level"] = (p.get("value") or {}).get("value")
            out.append(item)
        stack.extend(by_id[c] for c in reversed(n.get("childIds", [])) if c in by_id)
    return out


def _sr_name_issues(items: list[dict], html_of) -> list[dict]:
    """Name problems in a reading list. html_of(item) -> outerHTML is called only
    for flagged items. Identical problems (same markup, or the same vague name)
    collapse into one issue with a count."""
    groups: dict = {}

    def add(key, issue):
        if key in groups:
            groups[key]["count"] += 1
        else:
            groups[key] = {**issue, "count": 1}

    for it in items:
        role, name = it["role"], it["name"]
        norm = re.sub(r"[^\w\s]", "", name).strip().lower()
        if role in _SR_CONTROL_ROLES and not name:
            html = html_of(it)
            add(("unnamed_control", role, html), {
                "type": "unnamed_control", "role": role, "severity": "error", "wcag": "4.1.2", "html": html,
                "message": f"A {role} has no name, so a screen reader only says “{role}”",
                "detail": "Give it visible text, an aria-label, or a <label>.",
            })
        elif role in _SR_IMAGE_ROLES and not name:
            html = html_of(it)
            add(("unnamed_image", html), {
                "type": "unnamed_image", "severity": "error", "wcag": "1.1.1", "html": html,
                "message": "An image has no description",
                "detail": "Screen readers may read out the file name. Add alt text, or alt=\"\" if the image is decorative.",
            })
        elif role in _SR_IMAGE_ROLES and _SR_PLACEHOLDER_ALT.search(name):
            html = html_of(it)
            add(("placeholder_alt", html, name), {
                "type": "placeholder_alt", "severity": "warning", "wcag": "1.1.1", "html": html,
                "message": f"Image is described as “{name}”",
                "detail": "That is a file name or placeholder, not a description. Say what the image shows.",
            })
        elif role in ("link", "button") and norm in _SR_VAGUE_NAMES:
            add(("vague", role, norm), {
                "type": "vague_name", "severity": "warning", "wcag": "2.4.4", "html": html_of(it),
                "message": f"{role.capitalize()} named “{name}” doesn't say "
                           + ("where it goes" if role == "link" else "what it does"),
                "detail": "Screen reader users often jump through a list of links and buttons, where this name means nothing. Make it specific, e.g. “Read more about pricing”.",
            })
    issues = []
    for g in list(groups.values())[:60]:
        if g["count"] > 1:
            g["detail"] = f"{g['count']} on this page. {g['detail']}"
        issues.append(g)
    return issues


_SR_VISIBLE_JS = "el => { const s = getComputedStyle(el); return el.getClientRects().length > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'; }"
_SR_DIALOG_SEL = 'dialog[open],[role="dialog"],[role="alertdialog"],[aria-modal="true"],.modal.show'


def _sr_open_dialog(page) -> bool:
    """Mark the newest visible dialog (not one open before the test) as data-az-sr-open."""
    return page.evaluate(f"""() => {{
      const vis = {_SR_VISIBLE_JS};
      const open = Array.from(document.querySelectorAll('{_SR_DIALOG_SEL}'))
        .filter(el => vis(el) && !el.hasAttribute('data-az-sr-pre'));
      if (!open.length) return false;
      open[open.length - 1].setAttribute('data-az-sr-open', '');
      return true;
    }}""")


def _sr_dialog_checks(page, max_dialogs: int = 5) -> tuple[list[dict], list[dict]]:
    """Open each dialog the page declares a button for (aria-haspopup="dialog",
    aria-controls → a dialog, Bootstrap data-toggle="modal", command="show-modal")
    the way a keyboard user would, and check what a screen reader user gets:
    focus moves in, it is modal and named, Tab stays inside, Escape closes, and
    focus comes back. Returns (dialogs, issues)."""
    page.evaluate(f"""() => {{
      const vis = {_SR_VISIBLE_JS};
      document.querySelectorAll('{_SR_DIALOG_SEL}').forEach(el => {{ if (vis(el)) el.setAttribute('data-az-sr-pre', ''); }});
    }}""")
    triggers = page.evaluate(f"""(max) => {{
      const vis = {_SR_VISIBLE_JS};
      const opens = el => {{
        if (el.getAttribute('aria-haspopup') === 'dialog') return true;
        if ([el.getAttribute('data-bs-toggle'), el.getAttribute('data-toggle')].includes('modal')) return true;
        if (el.getAttribute('command') === 'show-modal') return true;
        const t = document.getElementById(el.getAttribute('aria-controls') || '');
        return !!t && (t.tagName === 'DIALOG' || /dialog/.test(t.getAttribute('role') || ''));
      }};
      return Array.from(document.querySelectorAll('button,[role="button"],[data-bs-toggle="modal"],[data-toggle="modal"]'))
        .filter(el => !el.disabled && vis(el) && opens(el)).slice(0, max).map((el, i) => {{
          const tag = el.outerHTML;  // before marking it, so Auto-Fix sees the page's own markup
          el.setAttribute('data-az-sr-trigger', String(i));
          return {{ i, name: (el.getAttribute('aria-label') || el.innerText || '').trim().slice(0, 80) || 'Unnamed button',
                    html: tag.slice(0, 2000) }};
        }});
    }}""", max_dialogs)

    dialogs, issues = [], []
    for t in triggers:
        trig_sel = '[data-az-sr-trigger="%d"]' % t["i"]
        trig = page.locator(trig_sel)
        label = t["name"]
        try:
            trig.focus(timeout=2000)
            page.keyboard.press("Enter")
            page.wait_for_timeout(600)
            opened = _sr_open_dialog(page)
            if not opened:
                trig.click(timeout=2000)
                page.wait_for_timeout(600)
                if _sr_open_dialog(page):
                    issues.append({
                        "type": "dialog_mouse_only", "severity": "error", "wcag": "2.1.1", "html": t["html"],
                        "message": f"“{label}” opens its dialog only with a mouse",
                        "detail": "Pressing Enter on it does nothing. Use a real <button>, or handle Enter and Space.",
                    })
                    opened = True
            if not opened:
                continue
            try:
                page.wait_for_function("() => document.querySelector('[data-az-sr-open]')?.contains(document.activeElement)", timeout=1000)
            except Exception:
                pass
            info = page.evaluate("""() => {
              const d = document.querySelector('[data-az-sr-open]');
              const name = (d.getAttribute('aria-label') || (d.getAttribute('aria-labelledby') || '').split(/\\s+/)
                .map(id => document.getElementById(id)?.textContent || '').join(' ')).trim();
              let modal = d.getAttribute('aria-modal') === 'true';
              try { modal = modal || d.matches(':modal'); } catch (e) {}
              const tag = d.outerHTML.replace(/ data-az-sr-(open|pre)=""/g, '');
              return { name, modal, focusIn: d.contains(document.activeElement), html: tag.slice(0, tag.indexOf('>') + 1),
                       focusables: d.querySelectorAll('a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])').length };
            }""")
            escaped = False
            for _ in range(min(info["focusables"] + 2, 25)):
                page.keyboard.press("Tab")
                page.wait_for_timeout(60)
                # Escaped = focus landed on page content outside the dialog. <body> means
                # it went to the browser's own UI (native modal <dialog> does that) — fine.
                if page.evaluate("""() => { const d = document.querySelector('[data-az-sr-open]'), a = document.activeElement;
                                     return !!d && !!a && a !== document.body && !d.contains(a); }"""):
                    escaped = True
                    break
            page.keyboard.press("Escape")
            page.wait_for_timeout(500)
            closed = page.evaluate(f"""() => {{
              const d = document.querySelector('[data-az-sr-open]');
              return !d || !d.isConnected || !({_SR_VISIBLE_JS})(d) || (d.tagName === 'DIALOG' && !d.open)
                || (d.classList.contains('modal') && !d.classList.contains('show'));
            }}""")
            returned = closed and page.evaluate(
                "(sel) => { const t = document.querySelector(sel); return !!t && t.contains(document.activeElement); }", trig_sel)

            d = {"trigger": label, "name": info["name"], "focusMoved": info["focusIn"], "modal": info["modal"],
                 "focusKept": not escaped, "escapeCloses": closed, "focusReturned": returned}
            dialogs.append(d)
            html = info["html"]
            if not info["focusIn"]:
                issues.append({"type": "dialog_no_focus", "severity": "error", "wcag": "2.4.3", "html": html,
                               "message": f"Focus stays behind when the “{label}” dialog opens",
                               "detail": "A screen reader user won't know it opened. Move focus into it, e.g. to its first field or Close button."})
            if not info["modal"]:
                issues.append({"type": "dialog_not_modal", "severity": "warning", "wcag": "4.1.2", "html": html,
                               "message": f"The “{label}” dialog isn't marked as modal",
                               "detail": "Add aria-modal=\"true\" (or open a <dialog> with showModal()) so screen readers don't read the page behind it."})
            if not info["name"]:
                issues.append({"type": "dialog_no_name", "severity": "warning", "wcag": "4.1.2", "html": html,
                               "message": f"The “{label}” dialog has no name",
                               "detail": "Point aria-labelledby at its heading so it's announced, e.g. “Sign in, dialog”."})
            if escaped:
                issues.append({"type": "dialog_focus_escapes", "severity": "error", "wcag": "2.4.3", "html": html,
                               "message": f"Tab moves out of the “{label}” dialog into the page behind it",
                               "detail": "Keep Tab and Shift+Tab inside the dialog while it is open."})
            if not closed:
                issues.append({"type": "dialog_no_escape", "severity": "warning", "html": html,
                               "message": f"Escape doesn't close the “{label}” dialog",
                               "detail": "Keyboard and screen reader users expect Escape to close a dialog."})
            elif not returned:
                issues.append({"type": "dialog_focus_lost", "severity": "warning", "wcag": "2.4.3", "html": t["html"],
                               "message": f"Focus is lost after closing the “{label}” dialog",
                               "detail": "Return focus to the button that opened it, so the user continues where they were."})
            if not closed:
                close = page.locator('[data-az-sr-open]').locator(
                    '[aria-label*="close" i], [data-bs-dismiss], [data-dismiss], button:has-text("Close"), button:has-text("×")').first
                try:
                    close.click(timeout=1500)
                    page.wait_for_timeout(400)
                except Exception:
                    break  # dialog stuck open — later triggers sit behind it
        except Exception as exc:
            logging.info("[screen-reader] dialog test for %r skipped: %s", label, exc)
        finally:
            page.evaluate("() => document.querySelectorAll('[data-az-sr-open]').forEach(e => e.removeAttribute('data-az-sr-open'))")
    return dialogs, issues


def run_screen_reader_test(url: str, assisted: bool = False) -> dict:
    """Screen reader readiness: what a screen reader reads out (from the
    browser's accessibility tree), names that are missing or meaningless, and a
    live keyboard test of every dialog the page declares."""
    url = (url or "").strip()
    if not url:
        raise ValueError("URL is required")

    page_title, items, name_issues, dialogs, dialog_issues, errors = "", [], [], [], [], []
    try:
        with _page_for(url, assisted, {"width": 1366, "height": 768}) as page:
            page_title = page.title() or ""
            cdp = page.context.new_cdp_session(page)
            try:
                cdp.send("DOM.getDocument", {"depth": 0})

                def html_of(it):
                    try:
                        return cdp.send("DOM.getOuterHTML", {"backendNodeId": it["backendId"]}).get("outerHTML", "")[:2000]
                    except Exception:
                        return ""

                items = _sr_reading_list(cdp)
                name_issues = _sr_name_issues(items, html_of)
            finally:
                cdp.detach()
            dialogs, dialog_issues = _sr_dialog_checks(page)
    except Exception as exc:
        errors.append(str(exc))

    issues = name_issues + dialog_issues
    types = {i["type"] for i in issues}
    n_controls = sum(1 for i in items if i["role"] in _SR_CONTROL_ROLES)
    n_images = sum(1 for i in items if i["role"] in _SR_IMAGE_ROLES)
    checks = [
        {"id": "controls-named", "label": "Every control has a name a screen reader can say",
         "passed": "unnamed_control" not in types, "details": f"{n_controls} links, buttons and fields checked"},
        {"id": "images-described", "label": "Images have real descriptions",
         "passed": not types & {"unnamed_image", "placeholder_alt"}, "details": f"{n_images} image(s) checked"},
        {"id": "names-meaningful", "label": "Link and button names make sense on their own",
         "passed": "vague_name" not in types, "details": "Checked for names like “click here” and “read more”"},
        {"id": "dialogs", "label": "Dialogs take focus, keep it, and give it back",
         "passed": not dialog_issues,
         "details": f"{len(dialogs)} dialog(s) opened and tested" if dialogs else "No buttons on this page declare that they open a dialog"},
    ]
    if errors and not items:
        checks = []  # page never loaded: no checks rather than a row of false passes (UI then shows the error)
    errors_n = sum(1 for i in issues if i["severity"] == "error")
    passed = errors_n == 0 and not errors
    return {
        "url": url,
        "module": "screen-reader",
        "ok": not errors,
        "passed": passed,
        "title": page_title,
        "checks": checks,
        "failedChecks": [c for c in checks if not c["passed"]],
        "issues": issues,
        "readingList": [{k: v for k, v in i.items() if k != "backendId"} for i in items[:300]],
        "dialogs": dialogs,
        "errors": errors,
        "summary": errors[0] if errors and not items
                   else "Screen reader checks passed." if passed and not issues
                   else f"Found {len(issues)} screen reader issue(s), {errors_n} blocking.",
    }


# Keyboard after the DOM-only modules: it presses Tab, which moves focus and
# focus styles. Screen reader last: it opens and closes dialogs.
_MODULE_ORDER = ("page-structure", "forms", "color-contrast", "keyboard", "screen-reader")


def run_modules_on_page(page, url: str, modules=_MODULE_ORDER, assisted: bool = False) -> dict:
    """Run Assistive Testing modules on a page that is already loaded (the
    crawl's own page, or the one run_assistive_modules loads). Returns
    {module: result}; a module that raises gets {"ok": False, "errors": [reason]}."""
    runners = {
        "keyboard": run_keyboard_assisted_test,
        "color-contrast": run_color_contrast_assisted_test,
        "page-structure": run_page_structure_assisted_test,
        "forms": run_forms_accessibility_test,
        "screen-reader": run_screen_reader_test,
    }
    results = {}
    _shared.page = page
    try:
        for m in [m for m in _MODULE_ORDER if m in set(modules)]:
            try:
                results[m] = runners[m](url, assisted)
            except Exception as exc:
                results[m] = {"url": url, "module": m, "ok": False, "passed": False, "checks": [], "errors": [str(exc)]}
    finally:
        _shared.page = None
    return results


# Find the flagged element (its selector first, since identical copies share
# the same outerHTML; then the exact outerHTML), outline it red like the page
# scan's screenshots do, and keep its old style to restore. 'instant': sites
# with scroll-behavior: smooth would otherwise be screenshotted mid-scroll.
_SHOT_MARK_JS = """([html, sel]) => {
  let el = null;
  if (sel) { try { el = document.querySelector(sel); } catch (e) {} }
  const tag = (html.match(/^<([a-zA-Z][\\w-]*)/) || [])[1];
  if (!el && tag) el = [...document.getElementsByTagName(tag)].find(e => e.outerHTML === html) || null;
  if (!el || !el.getClientRects().length) return false;
  window.__azShot = [el, el.getAttribute('style')];
  el.scrollIntoView({block: 'center', behavior: 'instant'});
  el.style.setProperty('outline', '5px solid #dc2626');
  el.style.setProperty('outline-offset', '3px');
  el.style.setProperty('box-shadow', '0 0 0 6px rgba(220, 38, 38, 0.6)');
  if (getComputedStyle(el).position === 'static') el.style.setProperty('position', 'relative');
  el.style.setProperty('z-index', '999999');
  return true;
}"""
_SHOT_UNMARK_JS = """() => {
  if (!window.__azShot) return;
  const [el, s] = window.__azShot;
  if (s === null) el.removeAttribute('style'); else el.setAttribute('style', s);
  window.__azShot = null;
}"""


def attach_issue_screenshots(page, results: dict, limit: int = 10) -> None:
    """Give flagged assistive issues the same highlighted screenshot a page-scan
    violation has (errors first, at most `limit`). Not used by crawls: ~150 KB each."""
    from scripts.run_ada_check_python import SCREENSHOT_JPEG_QUALITY
    found = [i for r in results.values()
             for key in ("issues", "headingIssues", "landmarkIssues", "groupedTargets")
             for i in (r.get(key) or [])
             if i.get("html") or i.get("selector") or i.get("target")]
    found.sort(key=lambda i: i.get("severity", "error") != "error")
    taken = 0
    for issue in found:
        if taken >= limit:
            break
        try:
            if not page.evaluate(_SHOT_MARK_JS, [issue.get("html") or "", issue.get("selector") or issue.get("target") or ""]):
                continue
            shot = page.screenshot(type="jpeg", quality=SCREENSHOT_JPEG_QUALITY, timeout=2000)
            issue["screenshot"] = base64.b64encode(shot).decode("ascii")
            issue["screenshotType"] = "image/jpeg"
            taken += 1
        except Exception as exc:
            if "Timeout" in type(exc).__name__:
                break  # one hung screenshot means the rest will too
        finally:
            try:
                page.evaluate(_SHOT_UNMARK_JS)
            except Exception:
                pass


def run_assistive_modules(url: str, modules: list[str], assisted: bool = False) -> dict:
    """Run several Assistive Testing modules on ONE browser and ONE page load,
    instead of each module opening its own browser and loading the site again
    (4 modules = 4 loads, 24-45 s measured 2026-10-22). Returns {module: result}.
    Page-load failures (e.g. blocked by bot protection) raise, as a single module does."""
    url = (url or "").strip()
    if not url:
        raise ValueError("URL is required")

    def run(assisted):
        # Contrast needs the page scan's viewport and settle time; the DOM-based
        # modules are not viewport-sensitive enough to need their own load.
        with _page_for(url, assisted, {"width": 1920, "height": 1080}, settle_ms=3000) as page:
            results = run_modules_on_page(page, url, modules, assisted)
            attach_issue_screenshots(page, results)
            return results

    from scripts.run_ada_check_python import audit_running
    with audit_running():
        return run(assisted)

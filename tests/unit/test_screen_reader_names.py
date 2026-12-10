"""Naming rules of the Screen Reader Readiness module (no browser needed)."""
from services.url_processor import _sr_name_issues


def _issues(items):
    return _sr_name_issues(items, lambda it: it.get("html", ""))


def test_flags_unnamed_controls_and_images():
    got = _issues([
        {"role": "button", "name": "", "html": "<button><svg/></button>"},
        {"role": "image", "name": "", "html": '<img src="a.png">'},
        {"role": "button", "name": "Save"},
        {"role": "heading", "name": ""},  # headings aren't controls
    ])
    assert [(i["type"], i["severity"]) for i in got] == [("unnamed_control", "error"), ("unnamed_image", "error")]


def test_placeholder_alt_and_vague_names_are_warnings_grouped_by_name():
    got = _issues([
        {"role": "image", "name": "IMG_1234.jpg"},
        {"role": "image", "name": "logo"},
        {"role": "image", "name": "Team photo at the 2025 offsite"},
        {"role": "link", "name": "Read more", "html": "<a href=/a>Read more</a>"},
        {"role": "link", "name": "Read more →", "html": "<a href=/b>Read more →</a>"},
        {"role": "link", "name": "Read more about pricing"},
    ])
    assert [i["type"] for i in got] == ["placeholder_alt", "placeholder_alt", "vague_name"]
    vague = got[2]
    assert vague["count"] == 2 and vague["detail"].startswith("2 on this page")
    assert all(i["severity"] == "warning" for i in got)

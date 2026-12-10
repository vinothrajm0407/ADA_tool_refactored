from backend.services.auto_fix_service import _anchor_ai_patch, patch_problem, validate_patch

SRC = """<div class="cart">
    <button class="qty">+</button>
    <span>1</span>
</div>
<div class="wish">
    <button class="qty">+</button>
</div>
"""


def _apply(src, p):
    assert validate_patch(src, p["before"], p["after"])
    return src.replace(p["before"], p["after"], 1)


def test_spacing_differences_are_matched_to_the_real_line():
    p = _anchor_ai_patch("<nav>\n  <a   href='/x'>\n    <img src='a.png'>\n  </a>\n</nav>\n",
                         "<a href='/x'> <img src='a.png'>", "<a href='/x'> <img src='a.png' alt='Home'>", 2)
    assert p and "alt='Home'" in p["after"]


def test_duplicate_lines_pick_the_copy_at_the_located_line():
    fixed = _apply(SRC, _anchor_ai_patch(SRC, '<button class="qty">+</button>',
                                         '<button class="qty" aria-label="Add one">+</button>', 6))
    assert fixed.count('aria-label="Add one"') == 1
    assert fixed.index('aria-label') > fixed.index('class="wish"')  # the second button, not the first


def test_equally_close_duplicates_are_refused():
    assert _anchor_ai_patch("<b>x</b>\n<i></i>\n<b>x</b>\n", "<b>x</b>", "<b>y</b>", 2) is None


def test_reasons_are_plain():
    assert "didn't match the code" in patch_problem(SRC, "<p>nope</p>", "<p>x</p>")
    assert "more than once" in patch_problem(SRC, '<button class="qty">+</button>', "x")
    assert "no actual change" in patch_problem(SRC, "<span>1</span>", "<span>1</span>")

// "How to fix" guidance for Assistive Testing issues that have no axe rule of
// their own. Keys are the ids buildAssistiveViolation gives them
// (assistive-<module>-<issue type>), plus a few real axe ids the assistive
// checks map to but axeFixGuidance had no tips for. axeFixGuidance's getters
// fall back to this table.
export const ASSISTIVE_GUIDANCE = {
  // ── Forms ──
  'assistive-forms-placeholder_only': {
    why: 'Placeholder text disappears as soon as someone types, and many screen readers don’t read it as a label. People forget what the field was for.',
    tips: ['Add a visible <label for="…"> that stays on screen.', 'Keep the placeholder only for an example value, if at all.'],
    before: '<input type="email" placeholder="Email address">',
    after: '<label for="email">Email address</label>\n<input id="email" type="email" placeholder="name@example.com">',
    verify: ['Type in the field — its label is still visible', 'Tab to it with NVDA/VoiceOver — the label is read out', 'Re-run the Forms test — the warning is gone'],
  },
  'assistive-forms-missing_autocomplete': {
    why: 'Without autocomplete, browsers and password managers can’t fill personal details in, which is slow and error-prone for people with motor or memory difficulties.',
    tips: ['Add the autocomplete value suggested in the issue (e.g. email, given-name, tel).', 'Use the standard tokens from the HTML spec, not custom words.'],
    before: '<input id="email" type="email">',
    after: '<input id="email" type="email" autocomplete="email">',
    verify: ['Focus the field — the browser offers saved values', 'Re-run the Forms test — the warning is gone'],
  },
  'assistive-forms-missing_fieldset': {
    why: 'Radio buttons and checkboxes in a group need a shared question. Without one, a screen reader reads “Yes, radio button” with no idea what “Yes” answers.',
    tips: ['Wrap the group in a <fieldset>.', 'Put the question in a <legend> as the first child.'],
    before: '<p>Contact me by</p>\n<input type="radio" name="contact" id="c1"><label for="c1">Email</label>\n<input type="radio" name="contact" id="c2"><label for="c2">Phone</label>',
    after: '<fieldset>\n  <legend>Contact me by</legend>\n  <input type="radio" name="contact" id="c1"><label for="c1">Email</label>\n  <input type="radio" name="contact" id="c2"><label for="c2">Phone</label>\n</fieldset>',
    verify: ['Tab into the group with a screen reader — the question is read before the first option', 'Re-run the Forms test'],
  },
  'assistive-forms-missing_legend': {
    why: 'A fieldset without a legend groups the fields but never says what the group is about.',
    tips: ['Add a <legend> as the first child of the <fieldset> describing the group.'],
    before: '<fieldset>\n  <input type="checkbox" id="n"><label for="n">Newsletter</label>\n</fieldset>',
    after: '<fieldset>\n  <legend>Email preferences</legend>\n  <input type="checkbox" id="n"><label for="n">Newsletter</label>\n</fieldset>',
    verify: ['Tab into the group with a screen reader — the legend is read', 'Re-run the Forms test'],
  },

  // ── Page structure ──
  'assistive-page-structure-multiple_h1': {
    why: 'Screen reader users jump to the H1 to find what the page is about. Several H1s make it unclear which is the main topic.',
    tips: ['Keep one H1 for the page’s main title.', 'Change the other H1s to H2 (or lower), matching where they sit in the outline.'],
    before: '<h1>Acme Store</h1>\n<h1>Summer sale</h1>',
    after: '<p class="logo">Acme Store</p>\n<h1>Summer sale</h1>',
    verify: ['Open the heading list in NVDA (Insert+F7) — exactly one level 1 heading', 'Re-run the Page structure test'],
  },
  'landmark-one-main': {
    why: 'A <main> region lets screen reader and keyboard users skip the header and menu and jump straight to the content.',
    tips: ['Wrap the page’s primary content in one <main> element.', 'Don’t put the header, navigation or footer inside it.'],
    before: '<div class="content">\n  <h1>Pricing</h1>\n</div>',
    after: '<main class="content">\n  <h1>Pricing</h1>\n</main>',
    verify: ['Press D in NVDA (or use the VoiceOver rotor) — a “main” landmark is listed', 'Re-run the Page structure test'],
  },
  'page-has-heading-one': {
    why: 'The H1 tells screen reader users what the page is about and where the content starts.',
    tips: ['Add one <h1> with the page’s title at the start of the main content.', 'If the design has no visible title, a visually hidden H1 is acceptable.'],
    before: '<main>\n  <div class="title">Pricing</div>\n</main>',
    after: '<main>\n  <h1 class="title">Pricing</h1>\n</main>',
    verify: ['Press 1 in NVDA — focus jumps to the page title', 'Re-run the Page structure test'],
  },
  'landmark-unique': {
    why: 'When a page has several navigation menus, a screen reader lists them all as “navigation”. A label tells users which is which.',
    tips: ['Give every <nav> a different aria-label, e.g. “Main”, “Footer”, “Breadcrumb”.'],
    before: '<nav>…</nav>\n<nav>…</nav>',
    after: '<nav aria-label="Main">…</nav>\n<nav aria-label="Footer">…</nav>',
    verify: ['List landmarks in NVDA/VoiceOver — each navigation has its own name', 'Re-run the Page structure test'],
  },

  // ── Screen reader ──
  'assistive-screen-reader-unnamed_control': {
    why: 'A screen reader only announces the control’s type (“checkbox”, “edit”), so users can’t tell what it is for.',
    tips: ['Give it a visible <label>, or an aria-label if there is no room for text.', 'For custom widgets, point aria-labelledby at the visible text.'],
    before: '<input type="checkbox" id="terms">',
    after: '<input type="checkbox" id="terms">\n<label for="terms">I accept the terms</label>',
    verify: ['Tab to it with NVDA/VoiceOver — a name is read before the role', 'Re-run the Screen reader test'],
  },
  'assistive-screen-reader-placeholder_alt': {
    why: 'Alt text like “IMG_2041.jpg” or “image” is read out word for word and tells the user nothing.',
    tips: ['Replace the alt text with what the image shows or does.', 'If it is decorative, use alt="" so it is skipped.'],
    before: '<img src="team.jpg" alt="IMG_2041">',
    after: '<img src="team.jpg" alt="Our support team at the 2026 offsite">',
    verify: ['Move to the image with a screen reader — a real description is read', 'Re-run the Screen reader test'],
  },
  'assistive-screen-reader-vague_name': {
    why: 'Screen reader users often pull up a list of all links or buttons. “Click here” or “Read more” repeated ten times means nothing out of context.',
    tips: ['Make the visible text say where the link goes or what the button does.', 'If the design must keep the short text, add the rest with visually hidden text or aria-label that starts with the visible words.'],
    before: '<a href="/pricing">Read more</a>',
    after: '<a href="/pricing">Read more about pricing</a>',
    verify: ['Open the links list in NVDA (Insert+F7) — every name makes sense on its own', 'Re-run the Screen reader test'],
  },
  'assistive-screen-reader-dialog_mouse_only': {
    why: 'The dialog only opens with a mouse click, so keyboard and screen reader users can’t reach what is inside it.',
    tips: ['Use a real <button> to open the dialog — it works with Enter and Space for free.', 'If it must be another element, add tabindex="0", role="button" and a keydown handler for Enter and Space.'],
    before: '<div class="open-modal" onclick="openModal()">Sign up</div>',
    after: '<button type="button" class="open-modal" onclick="openModal()">Sign up</button>',
    verify: ['Tab to the trigger and press Enter — the dialog opens', 'Re-run the Screen reader test'],
  },
  'assistive-screen-reader-dialog_no_focus': {
    why: 'When a dialog opens but focus stays behind it, screen reader users don’t know it appeared and keep reading the page underneath.',
    tips: ['When the dialog opens, move focus to it (its first field, its close button, or the dialog itself with tabindex="-1").', 'Native <dialog> opened with showModal() does this automatically.'],
    before: 'modal.style.display = "block";',
    after: 'modal.showModal(); // or: modal.style.display = "block"; modal.querySelector("button").focus();',
    verify: ['Open the dialog with Enter — the screen reader starts reading the dialog', 'Re-run the Screen reader test'],
  },
  'assistive-screen-reader-dialog_not_modal': {
    why: 'Without aria-modal, screen readers let users wander into the page behind the dialog, which is hidden or blocked for sighted users.',
    tips: ['Add role="dialog" and aria-modal="true" to the dialog container.', 'Or use a native <dialog> opened with showModal().'],
    before: '<div class="modal">…</div>',
    after: '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">…</div>',
    verify: ['With the dialog open, try reading past its end with a screen reader — the page behind isn’t reached', 'Re-run the Screen reader test'],
  },
  'assistive-screen-reader-dialog_no_name': {
    why: 'A screen reader announces “dialog” with no title, so users don’t know what just opened.',
    tips: ['Point aria-labelledby at the dialog’s visible heading.', 'If there is no heading, add aria-label.'],
    before: '<div role="dialog" aria-modal="true">\n  <h2>Sign up</h2>…\n</div>',
    after: '<div role="dialog" aria-modal="true" aria-labelledby="signup-title">\n  <h2 id="signup-title">Sign up</h2>…\n</div>',
    verify: ['Open the dialog — the screen reader says its title', 'Re-run the Screen reader test'],
  },
  'assistive-screen-reader-dialog_focus_escapes': {
    why: 'Pressing Tab inside the open dialog moves focus to the page behind it, which is hidden or blocked — keyboard users get lost.',
    tips: ['Trap focus: on Tab from the last element go to the first, on Shift+Tab from the first go to the last.', 'Or use a native <dialog> with showModal(), or add the inert attribute to the rest of the page while it is open.'],
    before: '<div class="modal">…</div>\n<main>…</main>',
    after: '<dialog id="signup">…</dialog>\n<script>signup.showModal();</script>',
    verify: ['Open the dialog and press Tab repeatedly — focus never leaves it', 'Re-run the Screen reader test'],
  },
  'assistive-screen-reader-dialog_no_escape': {
    why: 'Keyboard users expect Escape to close a dialog. Without it they may have no way out.',
    tips: ['Close the dialog on the Escape key.', 'Native <dialog> opened with showModal() does this automatically.'],
    before: 'closeBtn.onclick = closeModal;',
    after: 'closeBtn.onclick = closeModal;\nmodal.addEventListener("keydown", e => { if (e.key === "Escape") closeModal(); });',
    verify: ['Open the dialog and press Escape — it closes', 'Re-run the Screen reader test'],
  },
  'assistive-screen-reader-dialog_focus_lost': {
    why: 'After the dialog closes, focus jumps to the top of the page, so keyboard and screen reader users lose their place.',
    tips: ['Remember the element that opened the dialog and focus it again when the dialog closes.', 'Native <dialog> does this automatically.'],
    before: 'function closeModal() { modal.hidden = true; }',
    after: 'let opener;\nfunction openModal() { opener = document.activeElement; modal.hidden = false; }\nfunction closeModal() { modal.hidden = true; opener?.focus(); }',
    verify: ['Open then close the dialog with the keyboard — focus is back on the button that opened it', 'Re-run the Screen reader test'],
  },

  // ── Keyboard (failed checks, no single element) ──
  'assistive-keyboard-focusable-elements-present': {
    why: 'No element on the page can receive keyboard focus, so keyboard and screen reader users can’t use any link or control.',
    tips: ['Use real <a href>, <button> and form elements instead of clickable <div>s.', 'Remove tabindex="-1" from controls that should be reachable.'],
    before: '<div class="btn" onclick="buy()">Buy now</div>',
    after: '<button type="button" class="btn" onclick="buy()">Buy now</button>',
    verify: ['Press Tab from the top of the page — focus lands on a control', 'Re-run the Keyboard test'],
  },
  'assistive-keyboard-initial-focus-reachable': {
    why: 'Pressing Tab did not move focus to anything, so a keyboard user can’t start using the page.',
    tips: ['Make sure the first interactive elements are focusable (no tabindex="-1", not hidden).', 'Check that no script steals or blurs focus on page load.'],
    before: '<a href="/" tabindex="-1">Home</a>',
    after: '<a href="/">Home</a>',
    verify: ['Load the page and press Tab once — a visible element is focused', 'Re-run the Keyboard test'],
  },
  'assistive-keyboard-tab-navigation-progresses': {
    why: 'Pressing Tab keeps landing on the same few elements, so keyboard users are stuck and can’t reach the rest of the page.',
    tips: ['Look for a keyboard trap: a widget that moves focus back to itself on blur or Tab.', 'Remove positive tabindex values (tabindex="1" and up) that force a strange order.'],
    before: '<input tabindex="1">\n<button tabindex="2">Go</button>',
    after: '<input>\n<button>Go</button>',
    verify: ['Press Tab 20 times — focus moves through the page in reading order', 'Re-run the Keyboard test'],
  },
  'assistive-keyboard-focus-indicator-visible': {
    why: 'Keyboard users can’t see which element has focus, so they don’t know where they are on the page.',
    tips: ['Remove outline: none / outline: 0 rules, or replace them with a clear :focus-visible style.', 'Make the focus style at least 2px and contrast 3:1 with the background.'],
    before: 'button:focus { outline: none; }',
    after: 'button:focus-visible { outline: 3px solid #1d4ed8; outline-offset: 2px; }',
    verify: ['Tab through the page — every focused element has a visible ring', 'Re-run the Keyboard test'],
  },
};

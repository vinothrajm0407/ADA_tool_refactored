// The remaining WCAG 2.2 success criteria (from the AccessZen design), merged into WCAG_CRITERIA in wcag.js.
export const WCAG_MORE = [
  {
    "id": "1.2.1",
    "title": "Audio-only and Video-only (Prerecorded)",
    "level": "A",
    "principle": "Perceivable",
    "issue": "Prerecorded audio-only or video-only content has no text or audio equivalent, so deaf users miss the audio and blind users miss the visuals.",
    "howToFix": [
      "For audio-only content (podcasts, recordings), publish a text transcript next to the player.",
      "For video-only content (silent animations, screen recordings), provide either a text description or an audio track describing the visuals.",
      "Link the transcript directly beside the media so it is easy to find.",
      "Make sure the transcript includes speaker names and meaningful non-speech sounds."
    ],
    "codeExamples": {
      "bad": "<audio controls src=\"interview.mp3\"></audio>",
      "good": "<audio controls src=\"interview.mp3\"></audio>\n<p><a href=\"interview-transcript.html\">Read the transcript</a></p>"
    },
    "axeRules": [
      "audio-caption"
    ]
  },
  {
    "id": "1.2.2",
    "title": "Captions (Prerecorded)",
    "level": "A",
    "principle": "Perceivable",
    "issue": "Prerecorded video with audio has no synchronized captions, so deaf and hard-of-hearing users cannot follow speech or important sounds.",
    "howToFix": [
      "Add a captions track to every prerecorded video that contains audio, using WebVTT.",
      "Include speaker identification and meaningful sound effects, not only dialogue.",
      "Mark the track with kind=\"captions\" and a srclang attribute.",
      "If you use an embedded player (YouTube, Vimeo), enable and review the captions rather than relying on auto-generated ones."
    ],
    "codeExamples": {
      "bad": "<video controls src=\"intro.mp4\"></video>",
      "good": "<video controls src=\"intro.mp4\">\n  <track kind=\"captions\" src=\"intro.en.vtt\" srclang=\"en\" label=\"English\" default>\n</video>"
    },
    "axeRules": [
      "video-caption"
    ]
  },
  {
    "id": "1.2.3",
    "title": "Audio Description or Media Alternative (Prerecorded)",
    "level": "A",
    "principle": "Perceivable",
    "issue": "Prerecorded video has important visual information that is never described, so blind users miss what is happening on screen.",
    "howToFix": [
      "Provide an audio-described version of the video, or a full text alternative covering both the visuals and the dialogue.",
      "Link to the alternative version directly beside the video.",
      "Alternatively, a text-track with kind=\"descriptions\" can supply descriptions to assistive technology.",
      "Describe actions, on-screen text, and scene changes that are not conveyed by the existing audio."
    ],
    "codeExamples": {
      "bad": "<video controls src=\"demo.mp4\"></video>",
      "good": "<video controls src=\"demo.mp4\">\n  <track kind=\"captions\" src=\"demo.en.vtt\" srclang=\"en\" label=\"English\">\n</video>\n<p><a href=\"demo-described.html\">Watch the audio-described version</a></p>"
    },
    "axeRules": []
  },
  {
    "id": "1.2.4",
    "title": "Captions (Live)",
    "level": "AA",
    "principle": "Perceivable",
    "issue": "Live video with audio, such as webinars and streams, has no real-time captions, so deaf users cannot participate as it happens.",
    "howToFix": [
      "Provide real-time captions for live streams, using a human captioner (CART) or a reviewed live captioning service.",
      "Confirm your streaming platform has captions switched on before the event starts.",
      "Make the caption control discoverable and keyboard operable.",
      "Plan for captions in the recording so the archived version meets 1.2.2."
    ],
    "axeRules": []
  },
  {
    "id": "1.2.5",
    "title": "Audio Description (Prerecorded)",
    "level": "AA",
    "principle": "Perceivable",
    "issue": "Prerecorded video does not include audio description of important visual content, so blind users cannot understand parts of it that are not spoken.",
    "howToFix": [
      "Provide an audio description track or a separate described version of every prerecorded synchronized video.",
      "Write descriptions that fit into natural pauses in the existing dialogue.",
      "Offer a clear control to switch between the standard and described versions.",
      "If the main audio already conveys all visual information, document that no description is needed."
    ],
    "codeExamples": {
      "bad": "<video controls src=\"product-tour.mp4\"></video>",
      "good": "<video controls src=\"product-tour.mp4\">\n  <track kind=\"captions\" src=\"tour.en.vtt\" srclang=\"en\" label=\"English\">\n</video>\n<p><a href=\"product-tour-described.mp4\">Audio-described version</a></p>"
    },
    "axeRules": []
  },
  {
    "id": "1.2.6",
    "title": "Sign Language (Prerecorded)",
    "level": "AAA",
    "principle": "Perceivable",
    "issue": "Prerecorded video with audio has no sign language interpretation, which excludes users whose primary language is a sign language.",
    "howToFix": [
      "Add a sign language interpreter video, either embedded in the frame or as a separate synchronized video.",
      "Offer it as a toggle so it does not obstruct the main content.",
      "Use the sign language appropriate for your audience (for example ASL or BSL)."
    ],
    "axeRules": []
  },
  {
    "id": "1.2.7",
    "title": "Extended Audio Description (Prerecorded)",
    "level": "AAA",
    "principle": "Perceivable",
    "issue": "There are not enough natural pauses in the video for adequate audio description, so blind users miss visual details.",
    "howToFix": [
      "Pause the video automatically while an extended description plays when gaps are too short.",
      "Provide the extended description as a separate version of the video or through a player that supports pausing.",
      "Ensure the user can start, pause, and stop the description playback."
    ],
    "axeRules": []
  },
  {
    "id": "1.2.8",
    "title": "Media Alternative (Prerecorded)",
    "level": "AAA",
    "principle": "Perceivable",
    "issue": "Prerecorded synchronized media and video-only content has no full text alternative, which blocks deaf-blind users who rely on braille displays.",
    "howToFix": [
      "Publish a document-style text alternative with a full transcript of the dialogue, speakers, and visual descriptions.",
      "Include descriptions of actions, scene changes, and on-screen text in the order they occur.",
      "Link the alternative directly next to the media player."
    ],
    "axeRules": []
  },
  {
    "id": "1.2.9",
    "title": "Audio-only (Live)",
    "level": "AAA",
    "principle": "Perceivable",
    "issue": "Live audio-only content, such as a radio-style stream, has no real-time text equivalent, so deaf users cannot follow it.",
    "howToFix": [
      "Provide a live text alternative, such as real-time captioning of the audio.",
      "Link to the live text stream directly beside the audio player.",
      "Publish a transcript after the broadcast for later reference."
    ],
    "axeRules": []
  },
  {
    "id": "1.3.2",
    "title": "Meaningful Sequence",
    "level": "A",
    "principle": "Perceivable",
    "issue": "The reading order in the DOM does not match the visual order, so screen reader users hear content in a confusing or misleading sequence.",
    "howToFix": [
      "Write the HTML in the same order the content should be read.",
      "Avoid CSS order, flex-direction: row-reverse, grid placement, or absolute positioning that changes meaning relative to the DOM order.",
      "Avoid positive tabindex values that change the focus order.",
      "Test by turning off CSS and reading with a screen reader or by tabbing through the page."
    ],
    "codeExamples": {
      "bad": "<!-- Visual order differs from DOM order -->\n<div class=\"steps\" style=\"display:flex; flex-direction:column\">\n  <p style=\"order:2\">Step 2: Confirm</p>\n  <p style=\"order:1\">Step 1: Enter your email</p>\n</div>",
      "good": "<!-- DOM order matches visual order -->\n<ol class=\"steps\">\n  <li>Enter your email</li>\n  <li>Confirm</li>\n</ol>"
    },
    "axeRules": []
  },
  {
    "id": "1.3.3",
    "title": "Sensory Characteristics",
    "level": "A",
    "principle": "Perceivable",
    "issue": "Instructions rely only on shape, color, size, position, or sound, so users who cannot perceive those characteristics cannot follow them.",
    "howToFix": [
      "Do not write instructions like \"click the green button\" or \"use the menu on the right\" without another identifier.",
      "Name the control by its label or text as well as any sensory description.",
      "Pair sensory cues with programmatic or textual identifiers."
    ],
    "codeExamples": {
      "bad": "<p>Press the round green button on the right to continue.</p>",
      "good": "<p>Press the \"Continue\" button to proceed.</p>\n<button type=\"button\" class=\"btn-green\">Continue</button>"
    },
    "axeRules": []
  },
  {
    "id": "1.3.4",
    "title": "Orientation",
    "level": "AA",
    "principle": "Perceivable",
    "issue": "Content is locked to portrait or landscape, which blocks users whose device is mounted in a fixed orientation.",
    "howToFix": [
      "Do not restrict the view to a single orientation with CSS or the Screen Orientation API.",
      "Avoid @media (orientation) rules that hide or rotate the whole page.",
      "Lock orientation only where it is essential, such as a piano keyboard app or a bank check deposit."
    ],
    "codeExamples": {
      "bad": "/* Forces landscape by rotating the page in portrait */\n@media (orientation: portrait) {\n  body { transform: rotate(90deg); }\n}",
      "good": "/* Layout adapts to both orientations */\n.layout { display: flex; flex-wrap: wrap; }"
    },
    "axeRules": [
      "css-orientation-lock"
    ]
  },
  {
    "id": "1.3.6",
    "title": "Identify Purpose",
    "level": "AAA",
    "principle": "Perceivable",
    "issue": "The purpose of user interface components, icons, and regions is not programmatically identifiable, so assistive tools cannot personalize or simplify the interface.",
    "howToFix": [
      "Use standard landmark roles (header, nav, main, footer) and ARIA landmarks to identify regions.",
      "Expose the purpose of controls and icons through semantic HTML or ARIA roles.",
      "Where a supporting vocabulary such as COGA personalization semantics is available, use it for the purpose of components.",
      "Keep icon meaning consistent and provide an accessible name for each icon control."
    ],
    "axeRules": []
  },
  {
    "id": "1.4.2",
    "title": "Audio Control",
    "level": "A",
    "principle": "Perceivable",
    "issue": "Audio plays automatically for more than 3 seconds with no way to pause, stop, or control its volume, which interferes with screen readers.",
    "howToFix": [
      "Do not autoplay audio. If you must, keep it under 3 seconds.",
      "Provide a visible pause or stop control, or a volume control independent of the system volume.",
      "Make the control reachable by keyboard and early in the focus order.",
      "Mute autoplaying video by default."
    ],
    "codeExamples": {
      "bad": "<audio src=\"background.mp3\" autoplay loop></audio>",
      "good": "<audio src=\"background.mp3\" controls></audio>"
    },
    "axeRules": [
      "no-autoplay-audio"
    ]
  },
  {
    "id": "1.4.4",
    "title": "Resize Text",
    "level": "AA",
    "principle": "Perceivable",
    "issue": "Text cannot be resized up to 200% without assistive technology, or content is lost or clipped when it is.",
    "howToFix": [
      "Do not disable zoom with maximum-scale or user-scalable=no in the viewport meta tag.",
      "Size text in relative units (rem, em, %), not fixed pixels.",
      "Avoid fixed-height containers that clip text when it grows.",
      "Test at 200% browser zoom and text-only zoom, confirming nothing is cut off or overlapped."
    ],
    "codeExamples": {
      "bad": "<meta name=\"viewport\" content=\"width=device-width, user-scalable=no\">\n<style>.note { font-size: 12px; height: 20px; overflow: hidden; }</style>",
      "good": "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<style>.note { font-size: 0.875rem; min-height: 1.5rem; }</style>"
    },
    "axeRules": [
      "meta-viewport"
    ]
  },
  {
    "id": "1.4.5",
    "title": "Images of Text",
    "level": "AA",
    "principle": "Perceivable",
    "issue": "Text is rendered as an image, so users cannot resize it cleanly, change colors, or adjust spacing to suit their needs.",
    "howToFix": [
      "Use real text styled with CSS instead of images of text.",
      "Use web fonts and CSS for decorative typography.",
      "Images of text are acceptable only for logos or where a specific presentation is essential.",
      "If an image of text is unavoidable, give it matching alt text."
    ],
    "codeExamples": {
      "bad": "<img src=\"sale-banner.png\" alt=\"Summer Sale 50% off\">",
      "good": "<h2 class=\"banner\">Summer Sale: 50% off</h2>"
    },
    "axeRules": []
  },
  {
    "id": "1.4.6",
    "title": "Contrast (Enhanced)",
    "level": "AAA",
    "principle": "Perceivable",
    "issue": "Text does not meet the enhanced contrast ratio, which makes it hard to read for users with low vision.",
    "howToFix": [
      "Normal text needs a contrast ratio of at least 7:1 against its background.",
      "Large text (18pt or 14pt bold and above) needs at least 4.5:1.",
      "Check text over images and gradients at its lowest-contrast point.",
      "Use a contrast checker when choosing design tokens."
    ],
    "codeExamples": {
      "bad": "/* About 4.6:1, passes AA but fails AAA */\n.text { color: #767676; background: #ffffff; }",
      "good": "/* About 7.5:1, passes AAA */\n.text { color: #595959; background: #ffffff; }"
    },
    "axeRules": [
      "color-contrast-enhanced"
    ]
  },
  {
    "id": "1.4.7",
    "title": "Low or No Background Audio",
    "level": "AAA",
    "principle": "Perceivable",
    "issue": "Speech in prerecorded audio is mixed with loud background sound, so users with hearing difficulties cannot pick out the words.",
    "howToFix": [
      "Provide speech with no background sounds, or let users turn the background audio off.",
      "Keep background sound at least 20 dB quieter than the speech.",
      "Deliver background music and effects as a separate, optional track where possible."
    ],
    "axeRules": []
  },
  {
    "id": "1.4.8",
    "title": "Visual Presentation",
    "level": "AAA",
    "principle": "Perceivable",
    "issue": "Blocks of text cannot be tuned for readability, which creates barriers for users with low vision or reading and cognitive disabilities.",
    "howToFix": [
      "Let users choose foreground and background colors.",
      "Limit line width to 80 characters or fewer, and do not justify text.",
      "Set line spacing to at least 1.5 within paragraphs and paragraph spacing to at least 1.5 times the line spacing.",
      "Make text resizable up to 200% without horizontal scrolling for a full line."
    ],
    "codeExamples": {
      "bad": ".article { text-align: justify; line-height: 1.1; width: 1200px; }",
      "good": ".article {\n  max-width: 80ch;\n  line-height: 1.5;\n  text-align: left;\n}\n.article p { margin-block: 1.5em; }"
    },
    "axeRules": []
  },
  {
    "id": "1.4.9",
    "title": "Images of Text (No Exception)",
    "level": "AAA",
    "principle": "Perceivable",
    "issue": "Text is shown as an image, with no exception for customizable presentation, so it cannot adapt to user preferences.",
    "howToFix": [
      "Use real text for all content. Only pure decoration and logotypes are exempt.",
      "Replace text-bearing graphics with HTML and CSS.",
      "Use SVG with real <text> elements when a graphic needs styled text."
    ],
    "axeRules": []
  },
  {
    "id": "1.4.10",
    "title": "Reflow",
    "level": "AA",
    "principle": "Perceivable",
    "issue": "Content requires two-dimensional scrolling at a 320 CSS pixel wide viewport (or 256 CSS pixels tall for horizontal text), which is hard for users who zoom.",
    "howToFix": [
      "Use responsive layouts so vertical-scrolling content fits a 320 CSS pixel width, equivalent to 400% zoom on a 1280 px window.",
      "Avoid fixed widths. Use max-width, flexbox wrapping, and CSS grid with auto-fit.",
      "Let long words and URLs wrap with overflow-wrap.",
      "Exceptions apply for content that needs 2D layout, such as data tables, maps, and diagrams."
    ],
    "codeExamples": {
      "bad": ".page { width: 960px; }\n.nav { display: flex; flex-wrap: nowrap; }",
      "good": ".page { max-width: 960px; width: 100%; }\n.nav { display: flex; flex-wrap: wrap; }\n.page p { overflow-wrap: anywhere; }"
    },
    "axeRules": []
  },
  {
    "id": "1.4.13",
    "title": "Content on Hover or Focus",
    "level": "AA",
    "principle": "Perceivable",
    "issue": "Content that appears on hover or focus, such as tooltips, disappears too easily or cannot be dismissed, covering other content.",
    "howToFix": [
      "Dismissible: let users close the content, typically with Escape, without moving pointer or focus.",
      "Hoverable: keep the content visible when the pointer moves over it.",
      "Persistent: keep the content visible until the trigger is removed, the user dismisses it, or it is no longer valid.",
      "Do not hide the popup on a short timer."
    ],
    "codeExamples": {
      "bad": "<!-- Tooltip vanishes when the pointer moves onto it, no Escape support -->\n<button class=\"tip\">Help</button>\n<style>.tip:hover + .bubble { display: block; }</style>",
      "good": "<div class=\"tip-wrap\">\n  <button aria-describedby=\"tip1\">Help</button>\n  <div id=\"tip1\" role=\"tooltip\" class=\"bubble\">Extra details</div>\n</div>\n<script>\n  const wrap = document.querySelector('.tip-wrap');\n  document.addEventListener('keydown', (e) => {\n    if (e.key === 'Escape') wrap.classList.add('dismissed');\n  });\n</script>"
    },
    "axeRules": []
  },
  {
    "id": "2.1.3",
    "title": "Keyboard (No Exception)",
    "level": "AAA",
    "principle": "Operable",
    "issue": "Some functionality still needs a mouse, touch, or a path-based gesture such as freehand drawing. Keyboard-only and switch users cannot complete those tasks, and unlike 2.1.1 no exceptions are allowed.",
    "howToFix": [
      "Make every function reachable and operable by keyboard alone, including drawing, dragging, and resizing features.",
      "Provide keyboard equivalents such as arrow keys, number inputs, or buttons for path-dependent interactions.",
      "Use native controls (button, a, input, select) so keyboard behavior comes built in.",
      "Test the whole flow with only Tab, Shift+Tab, Enter, Space, and arrow keys."
    ],
    "codeExamples": {
      "bad": "<div class=\"slider-handle\" onmousedown=\"startDrag(event)\"></div>",
      "good": "<input type=\"range\" min=\"0\" max=\"100\" value=\"50\" aria-label=\"Volume\">"
    },
    "axeRules": []
  },
  {
    "id": "2.1.4",
    "title": "Character Key Shortcuts",
    "level": "A",
    "principle": "Operable",
    "issue": "Single-key shortcuts (letters, numbers, punctuation) fire by accident for speech-input users and for people who mistype, triggering actions they never intended.",
    "howToFix": [
      "Let users turn off single-character shortcuts.",
      "Let users remap the shortcut to include a modifier such as Ctrl or Alt.",
      "Or make the shortcut active only while the relevant component has focus.",
      "Prefer modifier-based shortcuts by default."
    ],
    "codeExamples": {
      "bad": "document.addEventListener('keydown', (e) => {\n  if (e.key === 's') saveDocument();\n});",
      "good": "document.addEventListener('keydown', (e) => {\n  // Requires a modifier, so stray keystrokes do nothing\n  if (e.ctrlKey && e.shiftKey && e.key === 'S') saveDocument();\n});"
    },
    "axeRules": []
  },
  {
    "id": "2.2.1",
    "title": "Timing Adjustable",
    "level": "A",
    "principle": "Operable",
    "issue": "A time limit expires before some users can finish reading or completing the task. People with disabilities often need more time.",
    "howToFix": [
      "Let users turn off, adjust, or extend the time limit before it starts.",
      "Warn users at least 20 seconds before expiry and let them extend with a simple action, at least ten times.",
      "Do not use meta refresh to redirect or reload on a timer.",
      "Real-time events and limits longer than 20 hours are exempt."
    ],
    "codeExamples": {
      "bad": "<meta http-equiv=\"refresh\" content=\"30\">",
      "good": "<div role=\"alertdialog\" aria-labelledby=\"t-title\">\n  <h2 id=\"t-title\">Your session expires in 60 seconds</h2>\n  <button type=\"button\">Stay signed in</button>\n</div>"
    },
    "axeRules": [
      "meta-refresh"
    ]
  },
  {
    "id": "2.2.2",
    "title": "Pause, Stop, Hide",
    "level": "A",
    "principle": "Operable",
    "issue": "Moving, blinking, scrolling, or auto-updating content that lasts over five seconds distracts users and can make the page unreadable for people with attention or reading disorders.",
    "howToFix": [
      "Provide a visible control to pause, stop, or hide any moving or blinking content that starts automatically and lasts over five seconds.",
      "Provide a way to pause, stop, hide, or control the frequency of auto-updating content such as news tickers and live feeds.",
      "Stop carousels from auto-advancing, or pause them on hover and focus plus offer a pause button.",
      "Do not use the blink or marquee elements; honor prefers-reduced-motion."
    ],
    "codeExamples": {
      "bad": "<marquee>Breaking news: ...</marquee>",
      "good": "<div id=\"ticker\">Breaking news: ...</div>\n<button type=\"button\" aria-pressed=\"false\" id=\"pause-ticker\">Pause ticker</button>\n<style>\n  @media (prefers-reduced-motion: reduce) {\n    #ticker { animation: none; }\n  }\n</style>"
    },
    "axeRules": [
      "blink",
      "marquee"
    ]
  },
  {
    "id": "2.2.3",
    "title": "No Timing",
    "level": "AAA",
    "principle": "Operable",
    "issue": "The content or task depends on timing, so users who need more time to read, type, or respond cannot complete it.",
    "howToFix": [
      "Remove time limits from the content and its activities.",
      "Keep timing only for non-interactive synchronized media and real-time events.",
      "Save user progress so work is not lost between visits."
    ],
    "axeRules": []
  },
  {
    "id": "2.2.4",
    "title": "Interruptions",
    "level": "AAA",
    "principle": "Operable",
    "issue": "Unexpected updates, alerts, or reloads pull focus or reset the page mid-task. This is especially disorienting for people with attention or cognitive disabilities and screen reader users.",
    "howToFix": [
      "Let users postpone or suppress non-emergency interruptions such as promotional popups and content updates.",
      "Offer a setting to disable automatic notifications or refreshes.",
      "Reserve forced interruptions for emergencies involving health, safety, or property.",
      "Do not use meta refresh to reload the page."
    ],
    "axeRules": [
      "meta-refresh-no-exceptions"
    ]
  },
  {
    "id": "2.2.5",
    "title": "Re-authenticating",
    "level": "AAA",
    "principle": "Operable",
    "issue": "When a session expires, users are sent to log in again and the data they entered is lost. People who work slowly lose their work repeatedly.",
    "howToFix": [
      "Preserve entered data when a session expires, for example by saving drafts server-side or locally.",
      "After re-login, restore the user to the same page and state with their data intact.",
      "Offer a re-authentication prompt in place (such as a dialog) instead of a full redirect."
    ],
    "axeRules": []
  },
  {
    "id": "2.2.6",
    "title": "Timeouts",
    "level": "AAA",
    "principle": "Operable",
    "issue": "Users are not told about inactivity timeouts that cause data loss, so people who need more time lose their work without warning.",
    "howToFix": [
      "Warn users about the duration of inactivity that causes data loss, unless the data is preserved for over 20 hours.",
      "State the timeout up front, before the user begins the task.",
      "Preserve data across timeouts where you can so no warning is needed."
    ],
    "axeRules": []
  },
  {
    "id": "2.3.1",
    "title": "Three Flashes or Below Threshold",
    "level": "A",
    "principle": "Operable",
    "issue": "Content that flashes more than three times in any one second, above the general and red flash thresholds, can trigger seizures in people with photosensitive epilepsy.",
    "howToFix": [
      "Never flash more than three times per second unless the flash is below the general and red flash thresholds.",
      "Keep any flashing area small; the thresholds consider flashes covering more than a 341 by 256 pixel area on a 1024 by 768 screen.",
      "Avoid saturated red flashing and rapid alternating patterns.",
      "Test video and animation with a tool such as the Photosensitive Epilepsy Analysis Tool (PEAT)."
    ],
    "codeExamples": {
      "bad": "@keyframes strobe {\n  0%, 100% { background: #fff; }\n  50% { background: #000; }\n}\n.alert { animation: strobe 0.15s infinite; }",
      "good": "@keyframes fade {\n  0%, 100% { opacity: 1; }\n  50% { opacity: 0.6; }\n}\n.alert { animation: fade 2s ease-in-out infinite; }"
    },
    "axeRules": []
  },
  {
    "id": "2.3.2",
    "title": "Three Flashes",
    "level": "AAA",
    "principle": "Operable",
    "issue": "Content flashes more than three times in any one second. Unlike 2.3.1, there is no threshold exception, so any such flashing can endanger users prone to seizures.",
    "howToFix": [
      "Do not allow any content to flash more than three times in a one-second period.",
      "Replace flashing effects with fades or static state changes.",
      "Review third-party video, GIFs, and ads for rapid flashing before publishing."
    ],
    "axeRules": []
  },
  {
    "id": "2.3.3",
    "title": "Animation from Interactions",
    "level": "AAA",
    "principle": "Operable",
    "issue": "Motion animation triggered by user interaction, such as parallax scrolling, can cause dizziness, nausea, or disorientation for people with vestibular disorders.",
    "howToFix": [
      "Let users disable non-essential motion animation triggered by interaction.",
      "Respect the prefers-reduced-motion media query and remove or tone down scroll-triggered motion.",
      "Use opacity or color changes instead of large movement, zoom, or parallax.",
      "Keep animation that is essential to the function or information."
    ],
    "codeExamples": {
      "bad": ".hero { transition: transform 1s; }\n.hero:hover { transform: scale(1.5) rotate(10deg); }",
      "good": ".hero { transition: transform 1s; }\n.hero:hover { transform: scale(1.5) rotate(10deg); }\n@media (prefers-reduced-motion: reduce) {\n  .hero { transition: none; }\n  .hero:hover { transform: none; }\n}"
    },
    "axeRules": []
  },
  {
    "id": "2.4.5",
    "title": "Multiple Ways",
    "level": "AA",
    "principle": "Operable",
    "issue": "Users have only one way to find a page in a set of pages, such as menu navigation alone. Those who cannot use that method have no alternative.",
    "howToFix": [
      "Offer at least two ways to reach each page, such as main navigation plus site search.",
      "Add a sitemap, a table of contents, or links between related pages.",
      "Pages that are the result of, or a step in, a process are exempt."
    ],
    "axeRules": []
  },
  {
    "id": "2.4.8",
    "title": "Location",
    "level": "AAA",
    "principle": "Operable",
    "issue": "Users cannot tell where the current page sits within the site, so they get lost in deep structures.",
    "howToFix": [
      "Provide breadcrumbs showing the path from the home page to the current page.",
      "Highlight the current page in navigation and mark it with aria-current=\"page\".",
      "Show the current step in multi-step flows."
    ],
    "codeExamples": {
      "bad": "<nav>\n  <a href=\"/docs\">Docs</a>\n  <a href=\"/docs/api\">API</a>\n</nav>",
      "good": "<nav aria-label=\"Breadcrumb\">\n  <ol>\n    <li><a href=\"/\">Home</a></li>\n    <li><a href=\"/docs\">Docs</a></li>\n    <li><a href=\"/docs/api\" aria-current=\"page\">API</a></li>\n  </ol>\n</nav>"
    },
    "axeRules": []
  },
  {
    "id": "2.4.9",
    "title": "Link Purpose (Link Only)",
    "level": "AAA",
    "principle": "Operable",
    "issue": "Link text such as \"click here\" or \"read more\" does not make sense on its own, so users who browse a list of links cannot tell where each goes.",
    "howToFix": [
      "Write link text that describes the destination or purpose without needing surrounding context.",
      "Make links with identical text go to the same place, and give distinct destinations distinct text.",
      "If you must keep short text, extend it with visually hidden text or aria-label that includes the visible words."
    ],
    "codeExamples": {
      "bad": "<p>Our 2025 annual report is ready. <a href=\"/report.pdf\">Click here</a></p>",
      "good": "<p><a href=\"/report.pdf\">Download the 2025 annual report (PDF)</a></p>"
    },
    "axeRules": []
  },
  {
    "id": "2.4.10",
    "title": "Section Headings",
    "level": "AAA",
    "principle": "Operable",
    "issue": "Long content is not divided into sections with headings, making it hard for users to scan, orient, and navigate with assistive technology.",
    "howToFix": [
      "Break content into logical sections and give each a descriptive heading.",
      "Use real heading elements (h1 to h6) in a logical order, not styled text.",
      "Use headings for each major section of a page, including forms and long articles."
    ],
    "codeExamples": {
      "bad": "<div class=\"section-title\">Shipping</div>\n<p>...</p>",
      "good": "<h2>Shipping</h2>\n<p>...</p>"
    },
    "axeRules": []
  },
  {
    "id": "2.4.11",
    "title": "Focus Not Obscured (Minimum)",
    "level": "AA",
    "principle": "Operable",
    "issue": "When a component receives keyboard focus, sticky headers, cookie banners, or chat widgets cover it entirely, so keyboard users cannot see where they are.",
    "howToFix": [
      "Make sure a focused element is not entirely hidden by author-created content such as sticky headers, footers, or overlays.",
      "Add scroll-padding-top and scroll-padding-bottom equal to the height of fixed bars.",
      "Keep non-modal overlays dismissible, and test Tab through the page with sticky elements visible."
    ],
    "codeExamples": {
      "bad": "header { position: sticky; top: 0; height: 80px; }\n/* Focused links scroll underneath the header */",
      "good": "header { position: sticky; top: 0; height: 80px; }\nhtml { scroll-padding-top: 96px; }"
    },
    "axeRules": []
  },
  {
    "id": "2.4.12",
    "title": "Focus Not Obscured (Enhanced)",
    "level": "AAA",
    "principle": "Operable",
    "issue": "A focused component is partly covered by other page content. Even partial obscuring can hide the focus indicator or the control label.",
    "howToFix": [
      "Ensure no part of the focused component is hidden by author-created content.",
      "Reserve space for sticky elements with scroll-padding and scroll-margin.",
      "Avoid fixed overlays that sit over interactive content, or move them out of the way when focus nears them."
    ],
    "axeRules": []
  },
  {
    "id": "2.4.13",
    "title": "Focus Appearance",
    "level": "AAA",
    "principle": "Operable",
    "issue": "The keyboard focus indicator is too thin, too faint, or does not contrast with its surroundings, so keyboard users lose track of focus.",
    "howToFix": [
      "Make the focus indicator at least as large as a 2 CSS pixel thick perimeter around the unfocused component.",
      "Ensure at least 3:1 contrast between the focused and unfocused states of the indicator pixels.",
      "Use outline with outline-offset, which keeps the indicator from being clipped.",
      "Make sure the indicator is not entirely hidden by other content."
    ],
    "codeExamples": {
      "bad": "button:focus { outline: none; }",
      "good": "button:focus-visible {\n  outline: 3px solid #1a56db;\n  outline-offset: 2px;\n}"
    },
    "axeRules": []
  },
  {
    "id": "2.5.1",
    "title": "Pointer Gestures",
    "level": "A",
    "principle": "Operable",
    "issue": "Functionality requires multi-point or path-based gestures such as pinch, two-finger swipe, or drawing a path. Users with motor impairments or a single pointer device cannot perform them.",
    "howToFix": [
      "Provide a single-pointer alternative (a tap or click) for every multi-point or path-based gesture.",
      "Add visible buttons such as zoom in, zoom out, previous, and next.",
      "Gestures that are essential, such as freehand signature drawing, are exempt."
    ],
    "codeExamples": {
      "bad": "<!-- Zoom only works by pinch gesture -->\n<div id=\"map\" data-gesture=\"pinch\"></div>",
      "good": "<div id=\"map\"></div>\n<button type=\"button\" aria-label=\"Zoom in\">+</button>\n<button type=\"button\" aria-label=\"Zoom out\">-</button>"
    },
    "axeRules": []
  },
  {
    "id": "2.5.2",
    "title": "Pointer Cancellation",
    "level": "A",
    "principle": "Operable",
    "issue": "Actions fire on the down event, so users who press the wrong control by accident cannot back out before it takes effect.",
    "howToFix": [
      "Do not execute single-pointer actions on pointerdown or mousedown.",
      "Trigger on the up event (click) so users can move off the target to abort.",
      "If you must use down-events, provide an undo or a way to abort the action.",
      "Prefer native buttons and links, which already fire on click."
    ],
    "codeExamples": {
      "bad": "button.addEventListener('mousedown', deleteItem);",
      "good": "button.addEventListener('click', deleteItem);"
    },
    "axeRules": []
  },
  {
    "id": "2.5.3",
    "title": "Label in Name",
    "level": "A",
    "principle": "Operable",
    "issue": "The accessible name of a control does not include its visible label text. Speech-input users who say what they see cannot activate it, and screen reader users hear mismatched text.",
    "howToFix": [
      "Make the accessible name contain the exact visible label text, ideally at the start.",
      "Avoid aria-label values that replace or differ from the visible text.",
      "Prefer visible text content or a native label over aria-label when possible.",
      "Watch for icon-and-text buttons where the aria-label drops the visible words."
    ],
    "codeExamples": {
      "bad": "<button aria-label=\"Submit form\">Send</button>",
      "good": "<button aria-label=\"Send message\">Send</button>\n<!-- or simply -->\n<button>Send</button>"
    },
    "axeRules": [
      "label-content-name-mismatch"
    ]
  },
  {
    "id": "2.5.4",
    "title": "Motion Actuation",
    "level": "A",
    "principle": "Operable",
    "issue": "Features triggered by shaking, tilting, or moving the device cannot be used by people who cannot move the device or have it mounted, and may fire accidentally.",
    "howToFix": [
      "Provide an on-screen control that does the same thing as the motion gesture.",
      "Let users disable motion actuation so accidental movement does not trigger it.",
      "Motion that is essential to the activity, or that uses an accessibility-supported interface, is exempt."
    ],
    "codeExamples": {
      "bad": "window.addEventListener('devicemotion', (e) => {\n  if (isShake(e)) undoLastAction();\n});",
      "good": "undoButton.addEventListener('click', undoLastAction);\nwindow.addEventListener('devicemotion', (e) => {\n  if (motionEnabled && isShake(e)) undoLastAction();\n});"
    },
    "axeRules": []
  },
  {
    "id": "2.5.5",
    "title": "Target Size (Enhanced)",
    "level": "AAA",
    "principle": "Operable",
    "issue": "Interactive targets are too small to hit reliably, which hurts people with tremors, limited dexterity, or large fingers.",
    "howToFix": [
      "Make pointer targets at least 44 by 44 CSS pixels.",
      "Increase padding or min-width and min-height instead of enlarging the visible glyph.",
      "Exceptions apply for inline text links, user-agent controlled controls, equivalent larger targets, and essential sizes."
    ],
    "codeExamples": {
      "bad": ".icon-btn { width: 20px; height: 20px; }",
      "good": ".icon-btn {\n  min-width: 44px;\n  min-height: 44px;\n}"
    },
    "axeRules": []
  },
  {
    "id": "2.5.6",
    "title": "Concurrent Input Mechanisms",
    "level": "AAA",
    "principle": "Operable",
    "issue": "The page limits users to one input type, such as touch only, blocking those who switch between mouse, keyboard, touch, or voice.",
    "howToFix": [
      "Do not restrict input to a single modality on devices that support several.",
      "Avoid detecting touch and then disabling keyboard or mouse handlers.",
      "Test with keyboard, mouse, and touch on the same device, and switch between them mid-task."
    ],
    "codeExamples": {
      "bad": "if ('ontouchstart' in window) {\n  // Disables keyboard handling on touch-capable laptops\n  document.removeEventListener('keydown', onKey);\n}",
      "good": "// Support all inputs at once\nelement.addEventListener('click', activate);\nelement.addEventListener('keydown', onKey);"
    },
    "axeRules": []
  },
  {
    "id": "2.5.7",
    "title": "Dragging Movements",
    "level": "AA",
    "principle": "Operable",
    "issue": "Functionality depends on dragging, such as reordering a list or moving a slider handle. Users who cannot hold and move a pointer cannot complete it.",
    "howToFix": [
      "Provide a single-pointer alternative that does not require dragging, such as up and down buttons or click-to-place.",
      "Offer a menu or form field for the same result, for example choosing a position number.",
      "Use native controls such as input type=\"range\" where they fit.",
      "Dragging that is essential, or controlled by the user agent, is exempt."
    ],
    "codeExamples": {
      "bad": "<ul id=\"tasks\" class=\"drag-sort\">\n  <li draggable=\"true\">Task A</li>\n  <li draggable=\"true\">Task B</li>\n</ul>",
      "good": "<ul id=\"tasks\">\n  <li>Task A\n    <button type=\"button\" aria-label=\"Move Task A up\">Up</button>\n    <button type=\"button\" aria-label=\"Move Task A down\">Down</button>\n  </li>\n</ul>"
    },
    "axeRules": []
  },
  {
    "id": "2.5.8",
    "title": "Target Size (Minimum)",
    "level": "AA",
    "principle": "Operable",
    "issue": "Pointer targets are smaller than 24 by 24 CSS pixels and have no spacing around them, so users with limited dexterity hit neighbors by mistake.",
    "howToFix": [
      "Make targets at least 24 by 24 CSS pixels.",
      "If a target is smaller, space it so a 24 pixel diameter circle centered on it does not overlap another target or its circle.",
      "Inline links in text, user-agent controlled elements, and essential sizes are exempt.",
      "Use padding or min-width and min-height to grow the hit area without changing the visible icon."
    ],
    "codeExamples": {
      "bad": ".close { width: 16px; height: 16px; padding: 0; }",
      "good": ".close {\n  min-width: 24px;\n  min-height: 24px;\n  padding: 4px;\n}"
    },
    "axeRules": [
      "target-size"
    ]
  },
  {
    "id": "3.1.2",
    "title": "Language of Parts",
    "level": "AA",
    "principle": "Understandable",
    "issue": "Passages in a different language from the page are not marked up, so screen readers pronounce them with the wrong voice and rules and the text becomes unintelligible.",
    "howToFix": [
      "Add a lang attribute to any element whose content is in a language different from the page language.",
      "Use valid BCP 47 language codes such as fr, de or es-MX.",
      "Do not mark proper names, technical terms or words that have entered common use in the page language.",
      "Keep the lang value on the smallest element that contains the foreign text."
    ],
    "codeExamples": {
      "bad": "<html lang=\"en\">\n  <p>As the French say, c'est la vie.</p>\n</html>",
      "good": "<html lang=\"en\">\n  <p>As the French say, <span lang=\"fr\">c'est la vie</span>.</p>\n</html>"
    },
    "axeRules": [
      "valid-lang"
    ]
  },
  {
    "id": "3.1.3",
    "title": "Unusual Words",
    "level": "AAA",
    "principle": "Understandable",
    "issue": "Idioms, jargon and other unusual words are used without explanation, so people with cognitive or learning disabilities and non-native readers cannot work out what they mean.",
    "howToFix": [
      "Provide a glossary and link the first use of each unusual term to its definition.",
      "Use the dfn element or an inline definition where the term first appears.",
      "Prefer plain wording over idioms and figurative language, or explain them in context.",
      "Make sure definitions are reachable by keyboard and not only on mouse hover."
    ],
    "codeExamples": {
      "bad": "<p>We will leverage our synergies to move the needle.</p>",
      "good": "<p>We will combine our teams' strengths to make a measurable improvement.</p>\n<p>The <dfn id=\"def-idempotent\">idempotent</dfn> request can be safely retried.\nSee the <a href=\"/glossary#idempotent\">glossary</a>.</p>"
    },
    "axeRules": []
  },
  {
    "id": "3.1.4",
    "title": "Abbreviations",
    "level": "AAA",
    "principle": "Understandable",
    "issue": "Abbreviations and acronyms are not expanded, so users cannot find out what they stand for, which is especially hard for screen reader and cognitive-disability users.",
    "howToFix": [
      "Spell out the full form on first use, followed by the abbreviation in parentheses.",
      "Alternatively, provide a glossary or link each abbreviation to its expansion.",
      "Use the abbr element with a title as a supplement, not the only mechanism, since titles are not reliably exposed.",
      "Do not rely on tooltips alone because they are not available to keyboard or touch users."
    ],
    "codeExamples": {
      "bad": "<p>Submit your VPAT to the ADA team.</p>",
      "good": "<p>Submit your Voluntary Product Accessibility Template (<abbr title=\"Voluntary Product Accessibility Template\">VPAT</abbr>)\nto the Americans with Disabilities Act (ADA) team.</p>"
    },
    "axeRules": []
  },
  {
    "id": "3.1.5",
    "title": "Reading Level",
    "level": "AAA",
    "principle": "Understandable",
    "issue": "Content requires reading ability beyond lower secondary education level and no simpler alternative is offered, excluding many people with reading disabilities or limited literacy.",
    "howToFix": [
      "Write main content at a lower secondary reading level where possible, using short sentences and common words.",
      "If the text is more advanced, provide a summary or a plain-language version of the content.",
      "Add supplemental illustrations, diagrams or audio that convey the same information.",
      "Test readability with a tool such as Flesch-Kincaid and review with real readers."
    ],
    "axeRules": []
  },
  {
    "id": "3.1.6",
    "title": "Pronunciation",
    "level": "AAA",
    "principle": "Understandable",
    "issue": "Words whose meaning depends on pronunciation are ambiguous in context and no pronunciation help is given, so readers can misread them.",
    "howToFix": [
      "Provide the pronunciation inline, in a glossary, or via an adjacent link after the ambiguous word.",
      "Use ruby annotations for languages such as Japanese where reading aids are needed.",
      "Only annotate words where the meaning cannot be determined from context alone."
    ],
    "codeExamples": {
      "bad": "<p>The wind will wind down by evening.</p>",
      "good": "<p>The wind will wind (pronounced \"wynd\") down by evening.</p>\n<ruby>漢<rp>(</rp><rt>kan</rt><rp>)</rp></ruby>"
    },
    "axeRules": []
  },
  {
    "id": "3.2.1",
    "title": "On Focus",
    "level": "A",
    "principle": "Understandable",
    "issue": "Moving keyboard focus to a component triggers an unexpected change of context, such as navigating away or opening a new window, which disorients keyboard and screen reader users.",
    "howToFix": [
      "Never submit forms, navigate, or open windows in a focus event handler.",
      "Reserve context changes for explicit user actions such as a button click or Enter key.",
      "Do not move focus automatically to another element when a field receives focus.",
      "Test by tabbing through the page and confirm nothing changes except the focus indicator."
    ],
    "codeExamples": {
      "bad": "<input type=\"text\" onfocus=\"window.location.href='/next'\">",
      "good": "<input type=\"text\" id=\"query\">\n<button type=\"button\" onclick=\"window.location.href='/next'\">Continue</button>"
    },
    "axeRules": []
  },
  {
    "id": "3.2.2",
    "title": "On Input",
    "level": "A",
    "principle": "Understandable",
    "issue": "Changing the value of a form control causes an automatic change of context, such as a select that navigates on change, without warning the user beforehand.",
    "howToFix": [
      "Provide an explicit submit or Go button instead of acting on change events.",
      "If automatic behavior is unavoidable, tell users about it before they interact with the control.",
      "Do not auto-advance focus or auto-submit when a field reaches its maximum length.",
      "Keep dynamic updates that do not change context (such as inline validation) clearly separate from navigation."
    ],
    "codeExamples": {
      "bad": "<select onchange=\"location.href = this.value\">\n  <option value=\"/en\">English</option>\n  <option value=\"/fr\">Francais</option>\n</select>",
      "good": "<label for=\"lang\">Language</label>\n<select id=\"lang\">\n  <option value=\"/en\">English</option>\n  <option value=\"/fr\">Francais</option>\n</select>\n<button type=\"button\" onclick=\"location.href = document.getElementById('lang').value\">Go</button>"
    },
    "axeRules": []
  },
  {
    "id": "3.2.3",
    "title": "Consistent Navigation",
    "level": "AA",
    "principle": "Understandable",
    "issue": "Navigation menus that repeat across pages appear in a different order from page to page, forcing users to relearn where things are.",
    "howToFix": [
      "Render repeated navigation from a shared component or template so the order is identical on every page.",
      "Keep link order the same; adding or removing items is allowed, but do not reorder the ones that remain.",
      "Apply the same rule to repeated sidebars, footers and secondary menus within a set of pages.",
      "Review responsive layouts so collapsed menus keep the same relative order."
    ],
    "axeRules": []
  },
  {
    "id": "3.2.4",
    "title": "Consistent Identification",
    "level": "AA",
    "principle": "Understandable",
    "issue": "Components with the same function are labeled or presented differently across pages, so users cannot reliably recognise them.",
    "howToFix": [
      "Use the same accessible name and text alternative for components that perform the same function everywhere.",
      "Reuse a single component for repeated controls such as search, print or close buttons.",
      "Use the same icon with the same alt text or label for the same function.",
      "Keep naming consistent in translated versions of the site."
    ],
    "codeExamples": {
      "bad": "<!-- Page A -->\n<button aria-label=\"Search\"><svg aria-hidden=\"true\">...</svg></button>\n<!-- Page B -->\n<button aria-label=\"Find\"><svg aria-hidden=\"true\">...</svg></button>",
      "good": "<!-- Every page -->\n<button aria-label=\"Search\"><svg aria-hidden=\"true\">...</svg></button>"
    },
    "axeRules": []
  },
  {
    "id": "3.2.5",
    "title": "Change on Request",
    "level": "AAA",
    "principle": "Understandable",
    "issue": "Changes of context such as pop-ups, redirects or automatic refreshes happen without the user asking for them, interrupting people who rely on assistive technology or need more time.",
    "howToFix": [
      "Trigger context changes only from an explicit user action, or offer a setting to turn them off.",
      "Avoid automatic redirects and timed page refreshes, including meta refresh.",
      "Do not open new windows or pop-ups without the user requesting them.",
      "Warn users before a link opens a new window or tab."
    ],
    "codeExamples": {
      "bad": "<meta http-equiv=\"refresh\" content=\"10; url=/next\">",
      "good": "<a href=\"/next\">Continue to the next page</a>"
    },
    "axeRules": [
      "meta-refresh-no-exceptions"
    ]
  },
  {
    "id": "3.2.6",
    "title": "Consistent Help",
    "level": "A",
    "principle": "Understandable",
    "issue": "Help mechanisms such as contact details, a help link or a chat widget appear in different places on different pages, making them hard to find when users are stuck.",
    "howToFix": [
      "If a page set offers human contact, a self-help option, a contact mechanism or a fully automated contact option, put it in the same relative order on every page.",
      "Place it in a shared header, footer or layout component so position is not decided per page.",
      "Keep its position relative to other page content consistent, even if the content around it changes.",
      "Check that responsive layouts preserve the same relative order."
    ],
    "codeExamples": {
      "bad": "<!-- Page A: help at the end of the footer -->\n<footer><nav>...</nav><a href=\"/help\">Help</a></footer>\n<!-- Page B: help at the start of the footer -->\n<footer><a href=\"/help\">Help</a><nav>...</nav></footer>",
      "good": "<!-- Shared layout used by every page -->\n<footer>\n  <nav>...</nav>\n  <a href=\"/help\">Help</a>\n</footer>"
    },
    "axeRules": []
  },
  {
    "id": "3.3.3",
    "title": "Error Suggestion",
    "level": "AA",
    "principle": "Understandable",
    "issue": "When an input error is detected and a correction is known, the message only says something is wrong without telling the user how to fix it.",
    "howToFix": [
      "Tell users what is wrong and what a valid value looks like, for example the expected format.",
      "Associate the message with the field using aria-describedby and mark the field with aria-invalid.",
      "Offer a concrete suggestion or the list of allowed values when known.",
      "Skip the suggestion only when it would compromise security or the purpose of the content."
    ],
    "codeExamples": {
      "bad": "<input id=\"date\" aria-invalid=\"true\">\n<p>Invalid input.</p>",
      "good": "<label for=\"date\">Date of birth</label>\n<input id=\"date\" aria-invalid=\"true\" aria-describedby=\"date-err\">\n<p id=\"date-err\">Enter the date as DD/MM/YYYY, for example 07/03/1990.</p>"
    },
    "axeRules": []
  },
  {
    "id": "3.3.4",
    "title": "Error Prevention (Legal, Financial, Data)",
    "level": "AA",
    "principle": "Understandable",
    "issue": "Pages that create legal or financial commitments, change or delete user data, or submit test responses allow irreversible submission with no chance to catch mistakes.",
    "howToFix": [
      "Make submissions reversible, or allow users to cancel within a reasonable time.",
      "Check entered data for errors and give the user a chance to correct it before final submission.",
      "Provide a review and confirm step that summarises the data before it is committed.",
      "Apply this to purchases, contracts, account or data deletion and exam submissions."
    ],
    "codeExamples": {
      "bad": "<button type=\"submit\">Pay now</button>",
      "good": "<h2>Review your order</h2>\n<dl>...</dl>\n<button type=\"button\">Edit order</button>\n<button type=\"submit\">Confirm and pay</button>"
    },
    "axeRules": []
  },
  {
    "id": "3.3.5",
    "title": "Help",
    "level": "AAA",
    "principle": "Understandable",
    "issue": "Forms and interactive tasks offer no context-sensitive help, so users who do not understand a field or process cannot complete it.",
    "howToFix": [
      "Provide help text next to fields that are not self-explanatory and link it with aria-describedby.",
      "Offer instructions, examples or a help link scoped to the current step.",
      "Make help available without losing entered data, for example in a disclosure or a new tab.",
      "Keep help text concise and written in plain language."
    ],
    "codeExamples": {
      "bad": "<label for=\"tin\">TIN</label>\n<input id=\"tin\">",
      "good": "<label for=\"tin\">Tax identification number (TIN)</label>\n<input id=\"tin\" aria-describedby=\"tin-help\">\n<p id=\"tin-help\">Nine digits, found on your tax letter. <a href=\"/help/tin\">Where do I find this?</a></p>"
    },
    "axeRules": []
  },
  {
    "id": "3.3.6",
    "title": "Error Prevention (All)",
    "level": "AAA",
    "principle": "Understandable",
    "issue": "Any form that submits user information lets users submit without a chance to review, correct or undo, so mistakes become permanent.",
    "howToFix": [
      "Allow submissions to be reversed, or validate the data and let users correct errors before finalising.",
      "Provide a confirmation step that lets users review and change the information before it is submitted.",
      "Apply the same safeguards to every form that submits user data, not only legal or financial ones.",
      "Show a clear summary of what will be sent."
    ],
    "axeRules": []
  },
  {
    "id": "3.3.7",
    "title": "Redundant Entry",
    "level": "A",
    "principle": "Understandable",
    "issue": "Users are asked to enter the same information again in the same multi-step process, which is hard for people with memory, motor or cognitive disabilities.",
    "howToFix": [
      "Auto-populate information the user has already provided earlier in the same process.",
      "Or let users select it from the previously entered values, for example with a \"same as billing address\" option.",
      "Exceptions apply when re-entry is essential, for security (such as confirming a new password), or when earlier data is no longer valid.",
      "Store process data in session state so it survives step navigation."
    ],
    "codeExamples": {
      "bad": "<h2>Shipping address</h2>\n<input name=\"street\">\n<h2>Billing address</h2>\n<input name=\"street\">",
      "good": "<h2>Billing address</h2>\n<label><input type=\"checkbox\" name=\"same\" checked> Same as shipping address</label>\n<input name=\"street\" autocomplete=\"billing street-address\">"
    },
    "axeRules": []
  },
  {
    "id": "3.3.8",
    "title": "Accessible Authentication (Minimum)",
    "level": "AA",
    "principle": "Understandable",
    "issue": "Logging in requires a cognitive function test, such as remembering a password, transcribing characters or solving a puzzle, with no alternative or assistance, which blocks many people with cognitive disabilities.",
    "howToFix": [
      "Allow password managers and paste in credential fields; do not block autofill or paste.",
      "Provide at least one authentication method that avoids a cognitive function test, such as email links, passkeys or an authenticator app.",
      "Use correct autocomplete values such as username and current-password so tools can fill them.",
      "Avoid CAPTCHAs that rely on puzzles or character recognition without an accessible alternative."
    ],
    "codeExamples": {
      "bad": "<input type=\"password\" name=\"pw\" onpaste=\"return false\" autocomplete=\"off\">",
      "good": "<label for=\"user\">Email</label>\n<input id=\"user\" type=\"email\" autocomplete=\"username\">\n<label for=\"pw\">Password</label>\n<input id=\"pw\" type=\"password\" autocomplete=\"current-password\">"
    },
    "axeRules": []
  },
  {
    "id": "3.3.9",
    "title": "Accessible Authentication (Enhanced)",
    "level": "AAA",
    "principle": "Understandable",
    "issue": "Authentication requires a cognitive function test, including recognising objects or personal content, with no alternative or assistance, so some users cannot sign in.",
    "howToFix": [
      "Offer an authentication method that needs no cognitive function test, such as passkeys, a magic link or a hardware key.",
      "Allow paste and password managers in all credential fields.",
      "Do not use image or personal-content recognition challenges as the only route to sign in.",
      "Unlike 3.3.8, the exceptions for object recognition and personal content do not apply here."
    ],
    "codeExamples": {
      "bad": "<p>Select all images that contain traffic lights.</p>",
      "good": "<button type=\"button\">Sign in with a passkey</button>\n<button type=\"button\">Email me a sign-in link</button>"
    },
    "axeRules": []
  }
];

---
'@meowdown/core': patch
---

Fix moving, selecting, and deleting by word next to a wikilink, image, or file link: each one now counts as a single word in every browser, and the caret no longer gets stuck before it in Chromium. Word motion in a paragraph that holds one of these stops at the end of each word going right and at the start going left on every platform.

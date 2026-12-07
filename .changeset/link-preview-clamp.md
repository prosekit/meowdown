---
'@meowdown/react': patch
---

Fix link preview descriptions leaking an extra clipped line into bottom padding, widen them to full card width, and clamp to three lines with standard `line-clamp` and `-webkit-line-clamp` fallback.

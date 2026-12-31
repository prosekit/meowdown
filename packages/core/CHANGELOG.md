# @meowdown/core

## 0.88.0

### Minor Changes

- [#856](https://github.com/prosekit/meowdown/pull/856) [`32ccb7a`](https://github.com/prosekit/meowdown/commit/32ccb7a8f183fc05110d319297b69908fce67420) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Code blocks are now highlighted with [`@pierre/highlights`](https://www.npmjs.com/package/@pierre/highlights).

### Patch Changes

- [#860](https://github.com/prosekit/meowdown/pull/860) [`6c8a6db`](https://github.com/prosekit/meowdown/commit/6c8a6db4d7a0c8638e2e655ca70dbe5709b7e809) Thanks [@ocavue](https://github.com/ocavue)! - The link popover and the wikilink hover card now close when the window loses focus, for example when the user switches to another app or clicks a link that opens a browser.

## 0.87.1

### Patch Changes

- [#849](https://github.com/prosekit/meowdown/pull/849) [`bea1bba`](https://github.com/prosekit/meowdown/commit/bea1bbaf3b7f9bd7fe2a23c0770ed258dbc57ee8) Thanks [@ocavuebot](https://github.com/ocavuebot)! - In a code block, `Tab` inserts a tab or indents the selected lines, and `Shift-Tab` removes one level of indentation.

- [#841](https://github.com/prosekit/meowdown/pull/841) [`c133acb`](https://github.com/prosekit/meowdown/commit/c133acbda7332d25f551fe59653978983c8d02d6) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Restyle inline marks for every edit in a multi-step change, including edits that a later step moves.

- [#844](https://github.com/prosekit/meowdown/pull/844) [`0640bb5`](https://github.com/prosekit/meowdown/commit/0640bb53d17c693af4bfe6b49a7c8fc1134d216f) Thanks [@ocavuebot](https://github.com/ocavuebot)! - `Tab` and `Shift-Tab` no longer move focus out of the editor when they cannot indent or dedent.

- [#850](https://github.com/prosekit/meowdown/pull/850) [`a9071e1`](https://github.com/prosekit/meowdown/commit/a9071e17b49bd6a6747bea330e4f218adc554fa5) Thanks [@ocavuebot](https://github.com/ocavuebot)! - In a table, `Tab` moves to the next cell and `Shift-Tab` moves to the previous cell.

## 0.87.0

### Minor Changes

- [#825](https://github.com/prosekit/meowdown/pull/825) [`31c2651`](https://github.com/prosekit/meowdown/commit/31c26513352d7fb1e2fb8222ef51aad899aa0510) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Copy single-block text selections without block markers (keeping `<pre><code>` HTML for code blocks), unify foreign HTML paste with plain-text Markdown paste, and flatten pasted blocks to soft line breaks inside table cells.

### Patch Changes

- [#821](https://github.com/prosekit/meowdown/pull/821) [`c9674d3`](https://github.com/prosekit/meowdown/commit/c9674d3c65c47c239757751a3811906e51879ed1) Thanks [@ocavue](https://github.com/ocavue)! - Reposition the virtual caret when the editor's border box, parent container, or window resizes.

- [#822](https://github.com/prosekit/meowdown/pull/822) [`1ff2b84`](https://github.com/prosekit/meowdown/commit/1ff2b84fd1ddb3832502fcc2822a9b8d87e4d2d1) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Hide the whitespace around a link destination and its title in hide and focus mode.

- [#823](https://github.com/prosekit/meowdown/pull/823) [`b7980ce`](https://github.com/prosekit/meowdown/commit/b7980ce2dc454741233a0215d01f1ca531cab2b5) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Drop the title of a pasted HTML link when it repeats the link text, ignoring case and surrounding whitespace.

- [#838](https://github.com/prosekit/meowdown/pull/838) [`171e4df`](https://github.com/prosekit/meowdown/commit/171e4df2e7a450113fd5640d006ce3c5a2f8aa28) Thanks [@ocavuebot](https://github.com/ocavuebot)! - The selection button appears after the pointer is released and hides when the editor loses focus. The selection menu supports Home and End, and scrolls to the highlighted row.

- [#820](https://github.com/prosekit/meowdown/pull/820) [`57d683c`](https://github.com/prosekit/meowdown/commit/57d683cc9a74e3ac44434950eff464f6006b6eba) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Add `serializeClipboardSlice` to serialize a slice to clipboard text and HTML without an editor view.

## 0.86.0

### Minor Changes

- [#802](https://github.com/prosekit/meowdown/pull/802) [`8a6cd7d`](https://github.com/prosekit/meowdown/commit/8a6cd7db2464dfd7c1640fc7a8216533f0b54663) Thanks [@ocavue](https://github.com/ocavue)! - Animate the virtual caret with a smoother spring motion, and replace the `--meowdown-caret-glide` CSS variable with the `caretGlide` editor config option.

### Patch Changes

- [#807](https://github.com/prosekit/meowdown/pull/807) [`791e57e`](https://github.com/prosekit/meowdown/commit/791e57e0a056621736ec326d297befc79e8ceef7) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Fix moving, selecting, and deleting by word next to a wikilink, image, or file link: each one now counts as a single word in every browser, and the caret no longer gets stuck before it in Chromium. Word motion in a paragraph that holds one of these stops at the end of each word going right and at the start going left on every platform.

## 0.85.2

### Patch Changes

- [#796](https://github.com/prosekit/meowdown/pull/796) [`f389f03`](https://github.com/prosekit/meowdown/commit/f389f03eb2a9fd960aaadfacfd16d1d090e6389d) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Fixed Safari ending an IME composition early and leaving its text selected.

- [#798](https://github.com/prosekit/meowdown/pull/798) [`a6fd50f`](https://github.com/prosekit/meowdown/commit/a6fd50fd64b6c267e56b1bcbf95eaaa37b52f033) Thanks [@ocavue](https://github.com/ocavue)! - Fix IME composition after soft line breaks and with pre-existing stored marks or uneditable elements before marked text.

- [#794](https://github.com/prosekit/meowdown/pull/794) [`b72bc90`](https://github.com/prosekit/meowdown/commit/b72bc90b650c01fe71b044044ac151e7785ae447) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Fix a wikilink, image, or file at the start of a paragraph disappearing while an IME composition is active before it.

## 0.85.1

### Patch Changes

- [#792](https://github.com/prosekit/meowdown/pull/792) [`00a3d4d`](https://github.com/prosekit/meowdown/commit/00a3d4deae99cabdcd9f4fe58c81574f3bb447c6) Thanks [@ocavuebot](https://github.com/ocavuebot)! - The virtual caret now moves with a `transform` transition, so its glide stays smooth while the main thread is busy.

## 0.85.0

### Minor Changes

- [#782](https://github.com/prosekit/meowdown/pull/782) [`fa2560f`](https://github.com/prosekit/meowdown/commit/fa2560f3023a1bca471493ba975ac1b3b0ba248b) Thanks [@ocavuebot](https://github.com/ocavuebot)! - `defineWikilinkHoverHandler` no longer takes `openDelay` and `closeDelay` arguments. It always uses the default delays.

## 0.84.0

### Minor Changes

- [#771](https://github.com/prosekit/meowdown/pull/771) [`238c594`](https://github.com/prosekit/meowdown/commit/238c594c5f3c0ac26bbc2c788f038452ee0a3000) Thanks [@ocavue](https://github.com/ocavue)! - Ship the editor's Lucide icons as `.meowdown-icon .meowdown-icon-{name}` classes in `@meowdown/core/style.css`. `@meowdown/react` draws its icons with them and no longer depends on `lucide-react`.

- [#771](https://github.com/prosekit/meowdown/pull/771) [`238c594`](https://github.com/prosekit/meowdown/commit/238c594c5f3c0ac26bbc2c788f038452ee0a3000) Thanks [@ocavue](https://github.com/ocavue)! - Add a menu to images, X post cards, and YouTube cards. Click the menu button, or press `Mod-/` with one selected. X post and YouTube cards offer "Convert to link", images offer "Copy image link", cards offer "Copy link", and all of them offer "Delete". The code block menu also gets "Delete".

### Patch Changes

- Updated dependencies [[`238c594`](https://github.com/prosekit/meowdown/commit/238c594c5f3c0ac26bbc2c788f038452ee0a3000)]:
  - @meowdown/embed@0.3.3

## 0.83.3

### Patch Changes

- [#770](https://github.com/prosekit/meowdown/pull/770) [`15cb9da`](https://github.com/prosekit/meowdown/commit/15cb9dae282199468f1e37b47df462dfbebc07a1) Thanks [@ocavue](https://github.com/ocavue)! - Add a code block menu with "Change language" and "Copy code" actions. Press `Mod-/` with the caret in a code block to open it from the keyboard.
- Updated dependencies [[`687b944`](https://github.com/prosekit/meowdown/commit/687b944e7dede96fb9ecaf59014a03b29da3ee46)]:
  - @meowdown/embed@0.3.2

## 0.83.2

### Patch Changes

- [#763](https://github.com/prosekit/meowdown/pull/763) [`53dd86d`](https://github.com/prosekit/meowdown/commit/53dd86d196864c8007538e60861ff65e5863e62e) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Dim checked task items with colors instead of `opacity`, so their text no longer changes brightness while an iOS scroller moves.

## 0.83.1

### Patch Changes

- [#759](https://github.com/prosekit/meowdown/pull/759) [`5ea33e3`](https://github.com/prosekit/meowdown/commit/5ea33e372ec7bce683cb2c9314c38756bffa5c1a) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Report an error thrown by an image, file, math, or wikilink mark view with `reportError`. The mark then renders as plain source text instead of breaking the editor.

- [#760](https://github.com/prosekit/meowdown/pull/760) [`0759a8b`](https://github.com/prosekit/meowdown/commit/0759a8b76647787bae562ca7f2c805a64637e29a) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Report an error thrown by an editor plugin's `appendTransaction` or `decorations`, or by an `onDocChange` or pending replacement handler, with `reportError` instead of failing the transaction or the view update.

## 0.83.0

### Minor Changes

- [#720](https://github.com/prosekit/meowdown/pull/720) [`e63ad78`](https://github.com/prosekit/meowdown/commit/e63ad788c52cadb0ee0ba9dd629587adf6665bc2) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Keep a block that starts right under the YAML frontmatter on that line.

- [#736](https://github.com/prosekit/meowdown/pull/736) [`826bc6a`](https://github.com/prosekit/meowdown/commit/826bc6a538f137271d2005ce83a72bb7a4cf7d4f) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Rework block spacing.

### Patch Changes

- [#743](https://github.com/prosekit/meowdown/pull/743) [`75c58e0`](https://github.com/prosekit/meowdown/commit/75c58e083a0bffb929c3ce97024b2b8a162d689d) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Hide the native caret while a node is selected.

- [#744](https://github.com/prosekit/meowdown/pull/744) [`5430959`](https://github.com/prosekit/meowdown/commit/5430959467c567f940e72eb90dcd289185c9a5c6) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Fix table selection borders.
- Updated dependencies [[`e63ad78`](https://github.com/prosekit/meowdown/commit/e63ad788c52cadb0ee0ba9dd629587adf6665bc2)]:
  - @meowdown/markdown@0.78.0

## 0.82.0

### Minor Changes

- [#729](https://github.com/prosekit/meowdown/pull/729) [`e7a1843`](https://github.com/prosekit/meowdown/commit/e7a1843ad7722a4dedc6b6d3c69526c3b9a6eccf) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Add `MarkdownEditor` props for more HTML attributes on the editor root.

## 0.81.3

### Patch Changes

- [#725](https://github.com/prosekit/meowdown/pull/725) [`630cd4e`](https://github.com/prosekit/meowdown/commit/630cd4ec512033adf8e755af225dec617dc3064e) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Parse pasted HTML with the browser's `DOMParser`, which removes `parse5` from the bundle.

## 0.81.2

### Patch Changes

- [#702](https://github.com/prosekit/meowdown/pull/702) [`9ba79c9`](https://github.com/prosekit/meowdown/commit/9ba79c99e177c1cda9d478abc8114456e6323aab) Thanks [@ocavue](https://github.com/ocavue)! - Update virtual caret margin.

- [#704](https://github.com/prosekit/meowdown/pull/704) [`e1e0e2f`](https://github.com/prosekit/meowdown/commit/e1e0e2fc38bff102ff4b5eb0bb23a6846a258e66) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Keep menus next to the selection while the editor scrolls.

- [#700](https://github.com/prosekit/meowdown/pull/700) [`318b69f`](https://github.com/prosekit/meowdown/commit/318b69fac1c664e5771070a4c81e30f349771589) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Avoid regex lookbehind literals so the editor loads on Safari before 16.4.

## 0.81.1

### Patch Changes

- [#695](https://github.com/prosekit/meowdown/pull/695) [`ab56a0b`](https://github.com/prosekit/meowdown/commit/ab56a0be47d711e61ea9a4b1e1ae600affec5d61) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Number the items of an ordered list in sequence when writing Markdown, so `1.`, `1.`, `1.` becomes `1.`, `2.`, `3.`. Only the first item of a list now carries `order`, its start number.
- Updated dependencies [[`ab56a0b`](https://github.com/prosekit/meowdown/commit/ab56a0be47d711e61ea9a4b1e1ae600affec5d61)]:
  - @meowdown/markdown@0.77.0

## 0.81.0

### Minor Changes

- [#690](https://github.com/prosekit/meowdown/pull/690) [`3b1fbb5`](https://github.com/prosekit/meowdown/commit/3b1fbb5ce224f0280e6aa4f19acaddf08034d338) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Remove the `checkRoundTrip` re-export. Import it from `@meowdown/markdown`.

### Patch Changes

- [#688](https://github.com/prosekit/meowdown/pull/688) [`3673523`](https://github.com/prosekit/meowdown/commit/3673523c6ce760b46c2de5ae0871c4a5806e1bf0) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Optional properties in public types now accept an explicit `undefined`, so they work under [`exactOptionalPropertyTypes`](https://www.typescriptlang.org/tsconfig/#exactOptionalPropertyTypes).
- Updated dependencies [[`3673523`](https://github.com/prosekit/meowdown/commit/3673523c6ce760b46c2de5ae0871c4a5806e1bf0)]:
  - @meowdown/markdown@0.76.1

## 0.80.0

### Minor Changes

- [#685](https://github.com/prosekit/meowdown/pull/685) [`810377a`](https://github.com/prosekit/meowdown/commit/810377a97a5f7eb43de0c10463e700e94d8337a9) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Single-paragraph editing is now the `singleParagraph` editor config option: block input rules and enter rules stay quiet while it is set, so typed `# `, `> `, `- ` and fences stay literal while the `[[` and `#` menus and substitutions keep working. `defineSingleParagraph` is no longer exported from `@meowdown/core`; `MarkdownEditor`'s `singleParagraph` prop sets the option.

## 0.79.0

### Minor Changes

- [#682](https://github.com/prosekit/meowdown/pull/682) [`b099aae`](https://github.com/prosekit/meowdown/commit/b099aaecacd1580b8548d1f28bdfc9e97dc7e1fe) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Add the `backspaceDeletesEmptyFirstBlock` option. When it is on, Backspace in an empty paragraph that is the document's first block deletes that paragraph and keeps the block after it unchanged.

### Patch Changes

- [#684](https://github.com/prosekit/meowdown/pull/684) [`a4fc5c6`](https://github.com/prosekit/meowdown/commit/a4fc5c6c28e407736873cd2132f518b0c4f493c4) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Tab on the first item of a list no longer writes `+ [ ] + [ ] text` because list commands now run in prosemirror-flat-list's strict mode.

## 0.78.4

### Patch Changes

- [#654](https://github.com/prosekit/meowdown/pull/654) [`d5378c4`](https://github.com/prosekit/meowdown/commit/d5378c4ad647079244f4f00b8d47b257f1a11cf2) Thanks [@mariomile](https://github.com/mariomile)! - Place the caret immediately after pointer clicks while preserving keyboard caret animations.

## 0.78.3

### Patch Changes

- Updated dependencies [[`1202aa5`](https://github.com/prosekit/meowdown/commit/1202aa5c41c02e77f55f386b795810fe9f25f609), [`7eb8d75`](https://github.com/prosekit/meowdown/commit/7eb8d75e0b9bf2c05a4c8ddb93eadcb24a8e95fc)]:
  - @meowdown/markdown@0.76.0

## 0.78.2

### Patch Changes

- [#665](https://github.com/prosekit/meowdown/pull/665) [`f76eb39`](https://github.com/prosekit/meowdown/commit/f76eb39322269478447d9b9d37c4288774424376) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Dragging a block into an editor in another window or tab now moves it instead of copying it.
- Updated dependencies [[`0c695e7`](https://github.com/prosekit/meowdown/commit/0c695e7c45f776f924e406fa945a95516e833f1d)]:
  - @meowdown/markdown@0.75.0

## 0.78.1

### Patch Changes

- [#659](https://github.com/prosekit/meowdown/pull/659) [`775e240`](https://github.com/prosekit/meowdown/commit/775e2406c1000bff334b22fae25b9b156beaecc0) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Move `checkRoundTrip` to `@meowdown/markdown`. `@meowdown/core` still re-exports it.
- Updated dependencies [[`516f2d0`](https://github.com/prosekit/meowdown/commit/516f2d0ed22c26d5d686fc66bf8e3be39cd92221), [`775e240`](https://github.com/prosekit/meowdown/commit/775e2406c1000bff334b22fae25b9b156beaecc0)]:
  - @meowdown/markdown@0.74.0

## 0.78.0

### Minor Changes

- [#651](https://github.com/prosekit/meowdown/pull/651) [`fd16964`](https://github.com/prosekit/meowdown/commit/fd1696493f33c9c1826208fd63af09d0b89a3b88) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Add single-paragraph editing and inline Markdown previews with reference context.

### Patch Changes

- Updated dependencies [[`851fc06`](https://github.com/prosekit/meowdown/commit/851fc06f061061f8649142876a498f7de822300e)]:
  - @meowdown/markdown@0.73.0

## 0.77.0

### Minor Changes

- [#642](https://github.com/prosekit/meowdown/pull/642) [`00fbbcd`](https://github.com/prosekit/meowdown/commit/00fbbcd7d4cc04fd466b0233690e644da6e95da5) Thanks [@ocavuebot](https://github.com/ocavuebot)! - The document start and end shortcuts move from `Meta-ArrowUp` / `Meta-ArrowDown` (and their Shift variants) to `Mod-ArrowUp` / `Mod-ArrowDown`, so they are ⌘ on macOS and Ctrl on Windows and Linux.

## 0.76.0

### Minor Changes

- [#639](https://github.com/prosekit/meowdown/pull/639) [`6a30723`](https://github.com/prosekit/meowdown/commit/6a307230c944ad57af6ccad3ea3e73b21f512116) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Heading shortcuts move from `Mod-1`–`Mod-6` to `Mod-Alt-1`–`Mod-Alt-6`, so apps can bind `Mod-1`–`Mod-9` to their own commands.

## 0.75.2

### Patch Changes

- [#637](https://github.com/prosekit/meowdown/pull/637) [`577e704`](https://github.com/prosekit/meowdown/commit/577e7046686a34b4bf3e3244dd72310e2364218f) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Table columns now size to their content, so a column with long text gets more width and wide tables are much shorter.
- Updated dependencies [[`7cee54a`](https://github.com/prosekit/meowdown/commit/7cee54a55320323d73ab6a73239f35a0118736d3)]:
  - @meowdown/embed@0.3.1

## 0.75.1

### Patch Changes

- Updated dependencies [[`7081039`](https://github.com/prosekit/meowdown/commit/708103975ce99b0b8980a9f96ef1d281dbd2e4e0)]:
  - @meowdown/embed@0.3.0

## 0.75.0

### Minor Changes

- [#628](https://github.com/prosekit/meowdown/pull/628) [`b09d2b2`](https://github.com/prosekit/meowdown/commit/b09d2b28495e00dc4a05e2eeda4927dddbf09cf0) Thanks [@ocavuebot](https://github.com/ocavuebot)! - `resolveImageUrl` may return a `Promise<string | undefined>`. The image appears once it resolves; while it is pending, an image with a persisted `width` and `height` reserves a box of that size so the resolved image does not shift the layout. This applies to the editor and to `MarkdownView`.

## 0.74.2

### Patch Changes

- [#616](https://github.com/prosekit/meowdown/pull/616) [`ac3268d`](https://github.com/prosekit/meowdown/commit/ac3268d4999637fe67d91cd3b37757ac960755ec) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Clicking below the last block now puts the caret on an existing empty line at the bottom, such as an empty bullet, instead of adding a paragraph after it.

- [#617](https://github.com/prosekit/meowdown/pull/617) [`6fefe3d`](https://github.com/prosekit/meowdown/commit/6fefe3d867971c824d4844f795bdeddf9dd4564e) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Keep the link preview closed after the link editor or preview is dismissed, until the pointer leaves the link.

- [#613](https://github.com/prosekit/meowdown/pull/613) [`84d0577`](https://github.com/prosekit/meowdown/commit/84d05779109e9dce9bc15ac2c1a8b2f4c1386415) Thanks [@ocavuebot](https://github.com/ocavuebot)! - Keep a click or tap at the edge of hidden syntax outside the syntax, even when the browser reads the selection late.

## 0.74.1

### Patch Changes

- [#606](https://github.com/prosekit/meowdown/pull/606) [`e6b58eb`](https://github.com/prosekit/meowdown/commit/e6b58eb348b8c90e3b7bd02550717681f5e1f171) Thanks [@ocavue](https://github.com/ocavue)! - Fix a YouTube card collapsing in `MarkdownView` when the image has no persisted width.

## 0.74.0

### Minor Changes

- [#602](https://github.com/prosekit/meowdown/pull/602) [`c6fadae`](https://github.com/prosekit/meowdown/commit/c6fadaea4f982241f4e5e8201a442c1b6f4cffb3) Thanks [@ocavue](https://github.com/ocavue)! - Add `onYouTubeVideoClick`: the YouTube card dispatches a cancelable `meowdown-embed-youtube-click` event when its poster is clicked.

### Patch Changes

- Updated dependencies [[`1182619`](https://github.com/prosekit/meowdown/commit/11826190926d4ffc9bfeb9fd9e90d572b75ad483), [`c6fadae`](https://github.com/prosekit/meowdown/commit/c6fadaea4f982241f4e5e8201a442c1b6f4cffb3)]:
  - @meowdown/embed@0.2.0

## 0.73.0

### Minor Changes

- [#594](https://github.com/prosekit/meowdown/pull/594) [`83c4b36`](https://github.com/prosekit/meowdown/commit/83c4b360850c1c657255d6b496967ceb994a5308) Thanks [@ocavue](https://github.com/ocavue)! - Add `LightboxRoot`, `LightboxImage`, `LightboxVideo`, and `useLightbox` (requires React 19.3), and pass the clicked `<img>` to `onImageClick` as `element`.

- [#591](https://github.com/prosekit/meowdown/pull/591) [`b4611e4`](https://github.com/prosekit/meowdown/commit/b4611e4262306632573ed9c809049e2aca17a782) Thanks [@ocavue](https://github.com/ocavue)! - Add `onXPostMediaClick` for photos and videos in X post cards; card videos now start from a poster button.

### Patch Changes

- [#590](https://github.com/prosekit/meowdown/pull/590) [`42a1c14`](https://github.com/prosekit/meowdown/commit/42a1c14676a85b5765525e9356a700161abfccb9) Thanks [@ocavue](https://github.com/ocavue)! - Render X post and YouTube video cards with `@meowdown/embed`: the elements are now `<meowdown-embed-x>` and `<meowdown-embed-youtube>`, themed by `--meowdown-embed-*` variables.

- [#588](https://github.com/prosekit/meowdown/pull/588) [`3d36899`](https://github.com/prosekit/meowdown/commit/3d368999ad0226b69be230591accc65c5072b62f) Thanks [@ocavue](https://github.com/ocavue)! - Update `@post-embed/elements` to 0.6.0: X post cards are smaller and shrink with a narrow editor.
- Updated dependencies [[`1593f7c`](https://github.com/prosekit/meowdown/commit/1593f7c0e4f0d05dbbe43d7d5355169a02a30825), [`55f8809`](https://github.com/prosekit/meowdown/commit/55f880995b4d2076ba7ef64a1280f3455db98547), [`b4611e4`](https://github.com/prosekit/meowdown/commit/b4611e4262306632573ed9c809049e2aca17a782)]:
  - @meowdown/embed@0.1.0

## 0.72.1

### Patch Changes

- [#586](https://github.com/prosekit/meowdown/pull/586) [`007dc5c`](https://github.com/prosekit/meowdown/commit/007dc5c73bd16a59ed51de0a6664bffcb46b215c) Thanks [@ocavue](https://github.com/ocavue)! - Clicking below the last block now adds a paragraph there when that block is not a paragraph.

- [#585](https://github.com/prosekit/meowdown/pull/585) [`35d1807`](https://github.com/prosekit/meowdown/commit/35d1807e89e68a623b896e0b6ffea50633020136) Thanks [@ocavue](https://github.com/ocavue)! - `Mod-Enter` and `Shift-Enter` at the end of a code block now move the caret to a paragraph below it.

## 0.72.0

### Minor Changes

- [#578](https://github.com/prosekit/meowdown/pull/578) [`f4b8bce`](https://github.com/prosekit/meowdown/commit/f4b8bcee3616b3a96c168e61546f09047f08d9c6) Thanks [@ocavue](https://github.com/ocavue)! - Move `matchPostEmbed`, `parseXPostId`, and `PostEmbedKind` from `@meowdown/core` to `@meowdown/markdown` as `matchEmbed`, `parseXPostId`, and `EmbedKind`.

### Patch Changes

- Updated dependencies [[`f4b8bce`](https://github.com/prosekit/meowdown/commit/f4b8bcee3616b3a96c168e61546f09047f08d9c6)]:
  - @meowdown/markdown@0.72.0

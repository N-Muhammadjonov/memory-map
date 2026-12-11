# Memory Map v55

- The graph selects the frontmost visible sphere where spheres overlap.
- In-note images start at a size that fits the editor. Resize from any corner and rotate with the lower-left control. Hover to show the controls on desktop. Tap once to show them on touchscreens. Double-click or double-tap to enter the image editor.
- A note saves the image's display size and rotation. The attachment still contains the original image.
- The image editor uses the same undo and redo icons as the note editor.
- The note editor keeps the typing cursor visible, including at list boundaries. The formatting toolbar remembers the note selection after a metadata field takes focus.
- Rich-text paste preserves supported fonts, sizes, text colors, highlights and paragraph styles.
- The offline spelling checker uses [Spylls](https://github.com/zverok/spylls), [SCOWL English dictionaries](https://github.com/wooorm/dictionaries/tree/main/dictionaries/en-GB), and the [Uzbek Hunspell dictionary](https://github.com/u2b3k/uz-hunspell). Latin-script English and Uzbek can share a note. The checker leaves capitalized name candidates and acronyms alone.

## Source build

Run `python scripts/prepare_spelling.py` before testing or packaging. It verifies the upstream dictionary files and includes their licenses and source references with the packaged data. Use `python scripts/check_v55_release_source.py` to check the release source inventory.

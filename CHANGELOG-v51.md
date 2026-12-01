# Memory Map V51 - workspace improvements

- Fixed the sidebar header/search/footer and separated the middle scrolling region.
- Responsive toolbars retain all controls in compact menus; narrow windows use mutually exclusive overlay panels. Active note tabs group the title and close control, and the note path has a separate row.
- Menu outside-click and Escape dismissal; lightweight dialog backdrop dismissal without discarding editing forms.
- Local offline English spelling in the rich editor (CMUdict), with red underlines that never change stored Markdown. Platform dictionaries still handle the title and source input when available. Proper names and specialised vocabulary may be flagged.
- Visible drag preview, external directory import with nested paths, and confirmed atomic folder-to-Trash operation. Files in the current note can be moved to Trash directly and restored.
- Added 20 templates (28 total) and 30 covers (40 total), with searchable galleries. Existing cover values remain valid.
- Desktop executable, application metadata and Android version set to 51. Release packaging includes the spelling dictionary.


Release verification requires two consecutive successful full platform CI rounds on the exact pull request revision before merging. Native builds, browser regression tests and the release package manifest are checked by CI.

# Changelog

## 1.0.0 - 2026-12-02

Initial release.

- Timeline symbol (`typeName: timeline`) for AVEVA PI Vision 2026, built on the `TimeSeries` data shape.
- State colours defined in the symbol's own format pane: equals rules and numeric range rules, first match wins.
- Bad data colour, "other values" colour, configurable list of system/bad state names, opt-in treatment of questionable values.
- Step-hold timeline: last value before the range carries in; leading gap shown as bad data (optional back-fill).
- Time axis with adaptive ticks, optional gridlines, legend and in-block labels, local or UTC time.
- Cursor and tooltip (hover, click to pin), drag/wheel zoom, shift-drag pan, reset button. Zoom is local to the symbol.
- Standard `FormatOptions` names for background, text, border.
- Unit tests (core logic and DOM via jsdom), ES5 syntax check, standalone browser harness.

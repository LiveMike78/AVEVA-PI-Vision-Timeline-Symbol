# Changelog

## 1.1.0 - 2026-12-03

- New **Colour mode** setting: *Bands* (the existing state and range rules) or *Gradient*.
- Gradient mode: low and high colour, manually set lower and upper limits, values outside the limits take the end colours.
- Gradient blending: smooth by default (colour is blended between samples, including at the left edge using the
  value interpolated between the carried-in event and the next), or step hold.
- Legend shows a colour bar with the limits in gradient mode; tooltip shows the interpolated value at the cursor.
- Non-numeric values use the "Other values" colour, and bad data, "No data" gaps and back-fill work as in bands mode.
- Unchanged by design: zoom and cursor stay local to the symbol (the framework does not allow time range control).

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

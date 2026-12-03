# PI Vision Timeline Symbol

A custom state-timeline symbol for **AVEVA PI Vision** (built for PI Vision 2026 using the supported
[extensibility framework](https://github.com/AVEVA/AVEVA-Samples-PI-System/tree/main/docs/PI-Vision-Extensibility-Docs)).

Time runs along the x-axis and the value's state is shown as solid blocks of colour. Define a colour for
each state in the symbol's format pane (for example `True` = green, `False` = red) and the symbol draws a
bar-chart-like band across the display's time range, green when the value was true and red when it was
false. Bad data is shown in a colour you choose.

![Example timelines](docs/images/examples.png)

*Rendered by the real symbol code in a test harness (`scripts/render-examples.js`), not a PI Vision screenshot.*

## Features

- One data item per symbol (PI point or AF attribute); the code is organised around a lane list so stacked
  lanes can be added later.
- Two colour modes, chosen in the symbol's own format pane:
  - **Bands:** **equals** (digital/string/boolean) and **numeric range** rules, first match wins.
  - **Gradient:** pick a low and a high colour and set the lower and upper limits; each value is coloured
    between the two (for example blue for cold to red for hot), optionally blended smoothly between samples.
  - Both modes have colours for bad data and for values that cannot be coloured.
- Step-hold semantics: the last value before the start of the range sets the first block, and each state
  holds until the next event.
- Time axis with adaptive ticks, optional gridlines, legend, labels inside blocks; local or UTC time.
- Cursor with tooltip (state, value, start, end, duration), click to pin.
- Zoom (drag, mouse wheel), shift-drag to pan, reset button. Zoom is local to the symbol.
- Follows the display's time range and refresh. Vanilla JavaScript + SVG, no libraries, no network calls.

## Requirements

- AVEVA PI Vision 2026 (the symbol uses only documented extensibility APIs, so it is expected to work on
  PI Vision 2019 and later, but only 2026 is the target).
- Access to the PI Vision server's installation folder.

## Install

Copy the files from `src/ext` into the PI Vision installation:

| From | To |
| --- | --- |
| `src/ext/sym-timeline.js`, `sym-timeline-template.html`, `sym-timeline-config.html`, `sym-timeline.css` | `<PI Vision>\Scripts\app\editor\symbols\ext\` |
| `src/ext/icons/sym-timeline.png` | `<PI Vision>\Scripts\app\editor\symbols\ext\icons\` |

Or run `scripts\Install-Timeline.ps1` (supports `-PIVisionPath`, `-WhatIf` and `-Uninstall`). Then reload PI
Vision in the browser (Ctrl+F5). The symbol appears in the symbol selector as **Timeline**.

No `CspCustomPolicy` change is needed: the symbol makes no requests to other origins.

## Quick start

1. Open a display, find a PI point or AF attribute in the Search pane and drag it onto the display.
2. Choose the **Timeline** symbol.
3. Right-click the symbol in layout mode and choose **Format Timeline**.
4. Choose a **Colour mode**. For *Bands*, define your states (value or range, colour, label). For *Gradient*, pick the
   low and high colours and set the two limits. Then set the bad-data colour.

See the [user guide](docs/USER-GUIDE.md) for all options.

## Limits of the framework

The extensibility framework does not allow symbols to change the display's time range or interact with other
symbols. So zoom and the cursor work **inside the symbol only**: zoom never moves the time bar and the
cursor does not sync with trends. Gradient limits are set by hand in the format pane; the symbol does not read
AF or PI point ranges or AF limit traits, because that would need PI Web API access that the supported
framework does not provide for this symbol. Zooming only goes as deep as the data PI Vision already fetched for the
display's time range.

## Status

The state logic and rendering are covered by automated tests, but the symbol has not yet been run inside
a live PI Vision 2026 server. A few behaviours depend on the exact data payload PI Vision sends (see
[Assumptions to verify](docs/DEVELOPMENT.md#assumptions-to-verify-on-a-live-server)). Turn on **Log the raw
data payload to the browser console** in the format pane to capture it.

## Repository layout

```
src/ext/            files that get copied into PI Vision (js, template, config pane, css, icons/)
docs/               USER-GUIDE.md, DEVELOPMENT.md, images/
scripts/            Install-Timeline.ps1, render-examples.js
test/               unit tests, DOM tests, ES5 check, harness.html (browser test page)
assets/             icon source (SVG)
```

## Development and tests

```
npm install
npm test            # ES5 syntax check + core logic tests + DOM tests (jsdom)
```

Open `test/harness.html` in a browser to try the real symbol code with mock data, including resizing and every option.
See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Licence

[MIT](LICENSE)

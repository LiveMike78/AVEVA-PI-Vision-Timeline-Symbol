# Development notes

## Files

| File | Role (extensibility layer) |
| --- | --- |
| `src/ext/sym-timeline.js` | Implementation: definition, registration, `init`, data/config/resize callbacks |
| `src/ext/sym-timeline-template.html` | Presentation: one root `div` that the script fills with an SVG |
| `src/ext/sym-timeline-config.html` | Configuration: the **Format Timeline** pane (AngularJS bindings on `config` and `def.configure`) |
| `src/ext/sym-timeline.css` | Styles, all under `sym-timeline-*` class names |
| `src/ext/icons/sym-timeline.png` | Symbol selector icon (512 x 512, source in `assets/`) |

File names follow the guide's `sym-<typeName>` convention, so no `templateUrl` or `configTemplateUrl` is set.

## Conformance with the extensibility guide

- IIFE taking `window.PIVisualization`; `PV.deriveVisualizationFromBase`; `PV.symbolCatalog.register`.
- `datasourceBehavior` Single, `DataShape: 'TimeSeries'`, `FormatType: null` (invariant numbers, ISO 8601 times).
- Config property names start with an upper-case letter; format properties are in `FormatOptions` using standard
  names (`BackgroundColor`, `TextColor`, `TextSize`, `LineColor`, `LineWidth`).
- Callbacks: `onDataUpdate`, `onConfigChange`, `onResize`, `onDestroy`.
- Menu entry via the `configOptions(context, clickedElement, monitorOptions, layoutOptions)` pattern.
- ES5 only (`npm test` runs an ES5 parse), because extensibility JavaScript always goes through the PI Vision minifier.
- No third-party libraries, no requests to other origins, so the PI Vision CSP needs no changes.
- Does not copy or reuse PI Vision code, and the icon is visually distinct from the native symbols (guideline 2 and 3).
- No time range manipulation and no cross-symbol interaction (guideline 1.1).

## Data flow

```
onDataUpdate(data)
  item = data.Data[0]            Label, Path, IsGood, Values[{Time, Value, Questionable?, IsGood?}]
  range = data/item StartTime+EndTime if present, else first..last event time
  events = prepareEvents(values)           parse time, classify (rule / bad / unmapped), sort
  segments = buildSegments(events, range)  carry-in, step hold, merge repeats
  render()                                 SVG blocks, axis, legend, overlay
onConfigChange -> recompute from stored raw values -> render
onResize       -> render
```

Everything that decides colours and blocks is a pure function exposed as `definition.core` for tests.

### Colour modes

`readSettings` reads `ColorMode` (`rules` or `gradient`). In gradient mode `classify` produces `gradient` events carrying
the numeric value instead of matching rules, and `buildSegments` produces blocks with start and end values (`v0`, `v1`) and
colours (`c0`, `c1`). With `GradientSmooth` on, `v0`/`v1` interpolate linearly between an event and the next one, using the
carried-in event's own timestamp so the left edge gets the interpolated value; `render()` draws such blocks with an SVG
`linearGradient` in user-space coordinates spanning the block. The gradient limits are plain config values set in the
format pane. No PI Web API calls are made, so the symbol stays within the documented data shapes and needs no gateway.
Everything else lives inside `init`, so each symbol instance has its own state. The tooltip element is
attached to `document.body` so the symbol bounds never clip it, and removed in `onDestroy`.

### Lane-ready structure

The pure engine takes one value list and settings and returns segments. Multiple tags would need
`datasourceBehavior: Multiple`, one engine call per `data.Data[i]`, and a per-lane vertical layout in
`render()`. The format pane would need per-lane or shared rules. None of that is built yet.

## Assumptions to verify on a live server

The guide documents the `TimeSeries` shape only briefly, and this symbol has not yet been run inside a live
PI Vision 2026 server. Please check these, using **Log the raw data payload** in the format pane:

1. **Range in the payload.** The guide lists only `Time` and `Value` per event for `TimeSeries`. The code uses
   `StartTime`/`EndTime` on the payload or item if they exist and parse; otherwise it uses the first and last event
   times. If the last block ends early or the first block starts late, the payload has no range.
2. **Start-of-range value.** Whether the first block can use a carried-in value depends on what the chosen
   query mode returns at the range edges. Plot values is expected to include boundary values.
3. **`DataQueryMode` and `Intervals`.** The guide points to `PIVisualization.enumerations.js` for the values.
   The symbol feature-detects `PV.Extensibility.Enums.DataQueryMode`; if it is missing the selector is hidden
   and the server default (archived events) applies. `Intervals` is set as a config property as listed in the guide.
4. **Per-event quality.** The guide documents `IsGood` for the data item and the status flags (`Questionable`,
   `Substituted`, `Annotated`) per event. The code also honours a per-event `IsGood === false` and digital state
   objects `{ Name, Value, IsSystem }` if they appear; neither is documented.
5. **`noExpandSelector`.** Set to `.sym-timeline-noexpand` (the guide says "CSS class name"). The double-click handler
   also stops propagation as a second line of defence. If the popup trend still opens, try the value without
   the leading dot.
6. **Layout mode.** Pointer handlers are always attached. If dragging in layout mode conflicts with moving
   the symbol, turn off *Enable zoom* while editing.

## Debugging in PI Vision

From the guide: set `<compilation debug="true" ...>` in PI Vision's `web.config` to disable bundling, and add
`DisableExtensibilityJSMinification` = `true` to `appSettings` to turn off the minifier while debugging.
Put both back for production.

## Tests

```
npm install
npm test
```

- `test/es5-check.js` - parses the symbol as ES5.
- `test/core.test.js` - state engine (carry-in, ranges, bad data, merging, ticks, formatting), run against a stand-in `PIVisualization`.
- `test/gradient.test.js` - gradient colour mapping, interpolation, classification and rendering (core and jsdom).
- `test/dom.test.js` - the real symbol in jsdom: rendering, config changes, legend/gridlines/labels, hover, pin, drag zoom, wheel, reset, debug log, malformed payloads, destroy.
- `test/harness.html` - open in a browser for interactive testing with mock data and resizing.
- `scripts/render-examples.js` - regenerates `docs/images/examples.svg`.

The tests do not run inside PI Vision. jsdom has no layout engine, so sizes fall back to the configured
`Width`/`Height`; pixel-level appearance should be checked in a real browser (harness) and in PI Vision.

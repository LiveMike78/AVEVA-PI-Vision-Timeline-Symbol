# Timeline symbol - user guide

## 1. What the symbol shows

A single horizontal band that covers the display's current time range. The band is made of solid colour
blocks. Each block is one period during which the value was in one state, coloured according to the rules
you define. The x-axis shows time.

## 2. Adding the symbol

1. Open or create a display.
2. Search for a PI point or AF attribute and drag it onto the display.
3. Choose **Timeline** from the symbol selector.
4. Resize it. The bar fills the symbol, so the symbol's height sets the bar height. Make it taller or shorter
   as needed; the axis and legend (if shown) take their space from the bottom.

The symbol follows the display's time range and refresh, like a trend.

## 3. Defining state colours

Right-click the symbol in layout mode and choose **Format Timeline**.

### State rules

Each rule has a colour, a type, a label, and either a value or a range.

| Type | Matches | Notes |
| --- | --- | --- |
| **Equals** | A value or state name | Case-insensitive. Digital state names (`Active`, `Running`), `True`/`False`, strings, and numbers (`1` matches `1.0`) all work. |
| **Numeric range** | Numbers from *From* (inclusive) up to *To* (exclusive) | Leave a bound empty for open-ended, e.g. blank *From* and *To* = 40 means "below 40". |

- Rules are checked **top to bottom and the first match wins**. Use the arrows to reorder.
- The **label** is used in the legend, in block labels and in the tooltip. If it is empty, the value (or the range text) is used.
- Type state names exactly as PI Vision shows them for the tag. For a boolean example, add
  `True` = green and `False` = red. For a digital tag with states `Active`/`Inactive`, use those names.

### Bad data and other values

| Setting | Meaning |
| --- | --- |
| **Bad data** colour and label | Used for events with bad quality, system states (see *Bad states*), empty values, periods with no data, and a tag that returns an error. |
| **Other values** colour and label | Used for good values that none of your rules match. |
| **Bad states** | Comma-separated state names treated as bad data, e.g. `Bad Input, I/O Timeout, Shutdown`. Your own rules take priority: if you add a rule for `Shutdown`, it gets your colour instead. |
| **Treat questionable values as bad data** | Off by default. When on, values flagged questionable use the bad-data colour. |

### How each event gets its colour

1. Event has bad quality (error) -> bad data colour.
2. Questionable flag and the option above is on -> bad data colour.
3. Empty value -> bad data colour.
4. First rule that matches -> that rule's colour.
5. A system state or a name in *Bad states* -> bad data colour.
6. Anything else -> *Other values* colour.

### How time is turned into blocks

- Each event's colour holds **until the next event** (step hold), which is the right behaviour for states.
- The block at the left edge uses the **last value at or before the start of the time range**.
- The last block runs to the end of the time range.
- If no earlier value is available, the gap at the start is drawn in the bad-data colour (labelled "No data").
  Turn on **Extend the first value back to the start of the range** to paint that gap with the first
  event's colour instead.
- If the tag has no events at all, the whole bar is bad-data coloured.

## 4. Display options

| Option | Default | Effect |
| --- | --- | --- |
| Show time axis | on | Time labels under the bar. |
| Show gridlines | off | Vertical lines at each tick across the bar. |
| Show legend | off | Swatch and label for each rule and for bad data. Other values appear only when present. |
| Show labels inside blocks | off | Label text centred in blocks wide enough to hold it. |
| Show cursor and tooltip | on | Cursor line and tooltip while hovering. |
| Enable zoom | on | Drag, wheel and pan (see below). |
| Time zone | Browser local | Axis and tooltip times in the browser's local time or in UTC. |

**Format** options: text size, text colour, background, border colour and border width. Text and border
colours default to the PI Vision theme.

The axis uses the browser's local time or UTC. It does not follow a time zone override set with a PI
Vision URL parameter or server setting.

## 5. Interacting with the symbol

| Action | Result |
| --- | --- |
| Hover | Cursor line and tooltip: tag, state, value, start, end, duration, cursor time. |
| Click | Pins the cursor at that time. Click again to unpin. |
| Drag across the bar | Zoom to the selected period. |
| Mouse wheel | Zoom in/out around the pointer. |
| Shift + drag (when zoomed) | Pan. |
| Reset zoom button or double-click | Back to the full time range. |

Zoom and pan are **local to the symbol** and are not saved. PI Vision's framework does not allow a
symbol to change the display time range or to sync a cursor with other symbols. Zooming is limited to the
data PI Vision has already retrieved for the display's time range. To look at a different period, change
the time range with PI Vision's time bar.

Touch screens support tap (pin) and drag (zoom); there is no wheel.

## 6. Data options

| Option | Effect |
| --- | --- |
| **Query mode** | How PI Vision retrieves the data. *Plot values* (default) is designed for plotting and should include the values at the range edges, which gives the carried-in start state. *Archived events* returns recorded events and is exact for state data, but may not include the value from before the start. *Markers* returns archived events up to a server limit, then falls back to plot values. |
| **Plot intervals** | Number of intervals for plot values. Raise it if short state changes appear to be missing on busy tags. |
| **Log the raw data payload** | Writes the first three data updates to the browser console (F12). Use it when something looks wrong. |

## 7. Troubleshooting

| Symptom | Likely cause and fix |
| --- | --- |
| Symbol is not in the selector | Files not in `...\symbols\ext`, wrong file names, or browser cache. Reload with Ctrl+F5. See the PI Vision guide about debug mode and bundling. |
| Whole bar is grey ("No data") | The tag returned no events, or an error. Check the tag and your permissions; open the console log option. |
| Left edge is grey but data exists later | The data has no value from before the range start. Try query mode *Plot values*, or enable *Extend the first value back*. |
| Last block ends early | The payload has no range end and the last event time is used instead. Capture the payload with the console option and see DEVELOPMENT.md. |
| A state shows as "Other" | The rule text does not match the state name PI Vision returns. Check spelling or use the tooltip *Value* line. |
| Short pulses are missing | Increase *Plot intervals* or use *Archived events*. |
| Times look an hour out | Switch *Time zone* between local and UTC to match your display. |
| Double-click opens the popup trend | Report it with your PI Vision version; the symbol asks PI Vision not to expand on double-click. |

/*
 * sym-timeline.js
 *
 * State Timeline symbol for AVEVA PI Vision.
 * Shows a single data item as a horizontal band of solid colour blocks across the
 * display's time range. Colours come from rules defined in the symbol's own
 * format pane (equals / numeric range), with a colour for bad data.
 *
 * Written against the PI Vision Extensibility Guide:
 *  - IIFE taking window.PIVisualization, PV.deriveVisualizationFromBase, PV.symbolCatalog.register
 *  - TimeSeries data shape, FormatType null (invariant numbers, ISO 8601 times)
 *  - Standard FormatOptions names (BackgroundColor, TextColor, TextSize, LineColor, LineWidth)
 *  - ES5 syntax only, so the PI Vision JavaScript minifier cannot trip over it
 *  - No third-party libraries, no network access (works with the PI Vision CSP)
 *
 * Licence: MIT
 */
(function (PV) {
    'use strict';

    var SVG_NS = 'http://www.w3.org/2000/svg';
    var DAY = 86400000;
    var MIN_VIEW_SPAN = 1000;
    var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var TICK_STEPS = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 15000, 30000,
        60000, 120000, 300000, 600000, 900000, 1800000, 3600000, 7200000, 10800000,
        21600000, 43200000, DAY, 2 * DAY, 7 * DAY, 14 * DAY, 30 * DAY, 91 * DAY, 365 * DAY];
    var DEFAULT_BAD_STATES = 'Bad Input,Bad Quality,I/O Timeout,Calc Failed,Shutdown,Configure,Pt Created,No Data,Error,Scan Off';
    var instanceCounter = 0;
    var RULE_PALETTE = ['#2e9e44', '#d03b3b', '#e0a030', '#3b82d0', '#9b59b6', '#16a5a5', '#c0709a', '#8a8a8a'];

    // ------------------------------------------------------------------
    // Small helpers
    // ------------------------------------------------------------------

    function isNil(v) {
        return v === undefined || v === null;
    }

    function opt(cfg, name, fallback) {
        return cfg && !isNil(cfg[name]) ? cfg[name] : fallback;
    }

    function fmtOpt(cfg, name, fallback) {
        var f = cfg && cfg.FormatOptions;
        return f && !isNil(f[name]) ? f[name] : fallback;
    }

    function pad(n, len) {
        var s = String(n);
        while (s.length < len) {
            s = '0' + s;
        }
        return s;
    }

    function clamp(v, lo, hi) {
        return Math.max(lo, Math.min(hi, v));
    }

    function toNumber(v) {
        if (typeof v === 'number') {
            return isFinite(v) ? v : null;
        }
        if (typeof v === 'string' && v.replace(/\s+/g, '') !== '') {
            var n = Number(v);
            return isFinite(n) ? n : null;
        }
        return null;
    }

    function numOr(v, d) {
        var n = toNumber(v);
        return n === null ? d : n;
    }

    function norm(v) {
        return String(isNil(v) ? '' : v).replace(/^\s+|\s+$/g, '').toLowerCase();
    }

    function parseTime(v) {
        if (isNil(v)) {
            return null;
        }
        if (typeof v === 'number') {
            return isFinite(v) ? v : null;
        }
        var t = Date.parse(v);
        return isNaN(t) ? null : t;
    }

    // ------------------------------------------------------------------
    // Time formatting
    // ------------------------------------------------------------------

    function timeParts(t, utc) {
        var d = new Date(t);
        if (utc) {
            return {
                y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(),
                h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds(), ms: d.getUTCMilliseconds()
            };
        }
        return {
            y: d.getFullYear(), mo: d.getMonth(), d: d.getDate(),
            h: d.getHours(), mi: d.getMinutes(), s: d.getSeconds(), ms: d.getMilliseconds()
        };
    }

    function fmtDateTime(t, utc) {
        var p = timeParts(t, utc);
        return pad(p.d, 2) + ' ' + MONTHS[p.mo] + ' ' + p.y + ' ' +
            pad(p.h, 2) + ':' + pad(p.mi, 2) + ':' + pad(p.s, 2) + (utc ? ' UTC' : '');
    }

    function fmtDuration(ms) {
        if (ms < 1000) {
            return Math.round(ms) + ' ms';
        }
        var s = Math.floor(ms / 1000);
        var d = Math.floor(s / 86400);
        s -= d * 86400;
        var h = Math.floor(s / 3600);
        s -= h * 3600;
        var m = Math.floor(s / 60);
        s -= m * 60;
        var parts = [];
        if (d) { parts.push(d + 'd'); }
        if (h) { parts.push(h + 'h'); }
        if (m) { parts.push(m + 'm'); }
        if (s || !parts.length) { parts.push(s + 's'); }
        return parts.join(' ');
    }

    function tickLabel(t, step, utc, span) {
        var p = timeParts(t, utc);
        var clock = pad(p.h, 2) + ':' + pad(p.mi, 2);
        if (step < 1000) {
            return clock + ':' + pad(p.s, 2) + '.' + pad(p.ms, 3);
        }
        if (step < 60000) {
            return clock + ':' + pad(p.s, 2);
        }
        if (step < DAY) {
            if (p.h === 0 && p.mi === 0 && p.s === 0) {
                return p.d + ' ' + MONTHS[p.mo];
            }
            return clock;
        }
        return p.d + ' ' + MONTHS[p.mo] + (span > 300 * DAY ? ' ' + p.y : '');
    }

    function niceTicks(start, end, maxTicks, utc) {
        var span = end - start;
        var step = TICK_STEPS[TICK_STEPS.length - 1];
        var i;
        for (i = 0; i < TICK_STEPS.length; i++) {
            if (span / TICK_STEPS[i] <= maxTicks - 1) {
                step = TICK_STEPS[i];
                break;
            }
        }
        var ticks = [];
        var t;
        var guard = 0;
        if (step < DAY) {
            var offset = utc ? 0 : -new Date(start).getTimezoneOffset() * 60000;
            t = Math.ceil((start + offset) / step) * step - offset;
            while (t <= end && guard < 500) {
                ticks.push(t);
                t += step;
                guard++;
            }
        } else {
            var days = Math.round(step / DAY);
            var d0 = new Date(start);
            var dt = utc ?
                new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate())) :
                new Date(d0.getFullYear(), d0.getMonth(), d0.getDate());
            while (guard < 500) {
                t = dt.getTime();
                if (t > end) {
                    break;
                }
                if (t >= start) {
                    ticks.push(t);
                }
                if (utc) {
                    dt.setUTCDate(dt.getUTCDate() + days);
                } else {
                    dt.setDate(dt.getDate() + days);
                }
                guard++;
            }
        }
        return { step: step, ticks: ticks };
    }

    // ------------------------------------------------------------------
    // Colour helpers
    // ------------------------------------------------------------------

    function parseColor(c) {
        if (!c) {
            return null;
        }
        c = String(c).replace(/^\s+|\s+$/g, '');
        var m = /^#([0-9a-f]{3})$/i.exec(c);
        if (m) {
            return {
                r: parseInt(m[1].charAt(0) + m[1].charAt(0), 16),
                g: parseInt(m[1].charAt(1) + m[1].charAt(1), 16),
                b: parseInt(m[1].charAt(2) + m[1].charAt(2), 16)
            };
        }
        m = /^#([0-9a-f]{6})$/i.exec(c);
        if (m) {
            return {
                r: parseInt(m[1].substr(0, 2), 16),
                g: parseInt(m[1].substr(2, 2), 16),
                b: parseInt(m[1].substr(4, 2), 16)
            };
        }
        m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(c);
        if (m) {
            return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) };
        }
        return null;
    }

    function contrastText(c) {
        var p = parseColor(c);
        if (!p) {
            return '#ffffff';
        }
        return (0.299 * p.r + 0.587 * p.g + 0.114 * p.b) > 150 ? '#111111' : '#ffffff';
    }

    // ------------------------------------------------------------------
    // State engine (pure functions; exposed for testing as definition.core)
    // ------------------------------------------------------------------

    function readSettings(cfg) {
        var rules = [];
        var src = cfg && Array.isArray(cfg.Rules) ? cfg.Rules : [];
        var i;
        for (i = 0; i < src.length; i++) {
            if (src[i]) {
                rules.push(src[i]);
            }
        }
        var names = {};
        var list = String(opt(cfg, 'BadStateNames', DEFAULT_BAD_STATES)).split(',');
        for (i = 0; i < list.length; i++) {
            var n = norm(list[i]);
            if (n) {
                names[n] = true;
            }
        }
        return {
            rules: rules,
            badNames: names,
            badColor: opt(cfg, 'BadColor', '#7f7f7f'),
            badLabel: opt(cfg, 'BadLabel', 'Bad data'),
            noDataLabel: 'No data',
            unmappedColor: opt(cfg, 'UnmappedColor', '#4f6d8f'),
            unmappedLabel: opt(cfg, 'UnmappedLabel', 'Other'),
            questionableAsBad: !!opt(cfg, 'QuestionableAsBad', false),
            backfill: !!opt(cfg, 'BackfillFirstValue', false),
            colorMode: opt(cfg, 'ColorMode', 'rules') === 'gradient' ? 'gradient' : 'rules',
            gradLow: opt(cfg, 'GradientLowColor', '#2f6fdb'),
            gradHigh: opt(cfg, 'GradientHighColor', '#e0332b'),
            gradMin: numOr(opt(cfg, 'GradientMin', 0), 0),
            gradMax: numOr(opt(cfg, 'GradientMax', 100), 100),
            gradSmooth: !!opt(cfg, 'GradientSmooth', true)
        };
    }

    // Digital states can arrive as a plain value or as { Name, Value, IsSystem }.
    function describeValue(v) {
        if (isNil(v)) {
            return { text: '', num: null, isSystem: false, empty: true };
        }
        if (typeof v === 'object') {
            var text = !isNil(v.Name) ? String(v.Name) : (!isNil(v.Value) ? String(v.Value) : '');
            return { text: text, num: toNumber(v.Value), isSystem: v.IsSystem === true, empty: text === '' };
        }
        var s = String(v);
        return { text: s, num: toNumber(v), isSystem: false, empty: s === '' };
    }

    function ruleMatches(rule, d) {
        if (rule.Type === 'range') {
            if (d.num === null) {
                return false;
            }
            var min = toNumber(rule.Min);
            var max = toNumber(rule.Max);
            if (min !== null && d.num < min) {
                return false;
            }
            if (max !== null && d.num >= max) {
                return false;
            }
            return true;
        }
        if (norm(rule.Value) !== '' && norm(rule.Value) === norm(d.text)) {
            return true;
        }
        var rn = toNumber(rule.Value);
        return rn !== null && d.num !== null && rn === d.num;
    }

    // Precedence: bad quality flag, user rules (first match wins), system/bad state names, unmapped.
    function classify(ev, st) {
        var d = describeValue(ev.Value);
        if (ev.IsGood === false || (st.questionableAsBad && ev.Questionable)) {
            return { kind: 'bad', rule: -1, text: d.text };
        }
        if (d.empty) {
            return { kind: 'bad', rule: -1, text: '' };
        }
        if (st.colorMode === 'gradient') {
            if (d.isSystem || st.badNames[norm(d.text)]) {
                return { kind: 'bad', rule: -1, text: d.text };
            }
            if (d.num !== null) {
                return { kind: 'gradient', rule: -1, text: d.text, num: d.num };
            }
            return { kind: 'unmapped', rule: -1, text: d.text };
        }
        var i;
        for (i = 0; i < st.rules.length; i++) {
            if (ruleMatches(st.rules[i], d)) {
                return { kind: 'rule', rule: i, text: d.text };
            }
        }
        if (d.isSystem || st.badNames[norm(d.text)]) {
            return { kind: 'bad', rule: -1, text: d.text };
        }
        return { kind: 'unmapped', rule: -1, text: d.text };
    }

    function rangeText(r) {
        var a = toNumber(r.Min);
        var b = toNumber(r.Max);
        if (a !== null && b !== null) {
            return a + ' \u2013 ' + b;
        }
        if (a !== null) {
            return '\u2265 ' + a;
        }
        if (b !== null) {
            return '< ' + b;
        }
        return 'Any number';
    }

    function ruleLabel(r) {
        if (r.Label) {
            return String(r.Label);
        }
        if (r.Type === 'range') {
            return rangeText(r);
        }
        return isNil(r.Value) ? '' : String(r.Value);
    }

    function prepareEvents(values, st) {
        var out = [];
        var i;
        for (i = 0; i < values.length; i++) {
            var v = values[i];
            if (!v) {
                continue;
            }
            var t = parseTime(v.Time);
            if (t === null) {
                continue;
            }
            out.push({ t: t, cls: classify(v, st) });
        }
        out.sort(function (a, b) { return a.t - b.t; });
        return out;
    }

    function toHex(n) {
        var h = Math.round(clamp(n, 0, 255)).toString(16);
        return h.length < 2 ? '0' + h : h;
    }

    // Two-colour gradient: low colour at GradientMin, high colour at GradientMax, clamped outside.
    function gradientColor(st, v) {
        var lo = parseColor(st.gradLow);
        var hi = parseColor(st.gradHigh);
        if (!lo || !hi) {
            return st.gradLow || '#808080';
        }
        var f = st.gradMax > st.gradMin ? clamp((v - st.gradMin) / (st.gradMax - st.gradMin), 0, 1) : 0;
        return '#' + toHex(lo.r + (hi.r - lo.r) * f) + toHex(lo.g + (hi.g - lo.g) * f) + toHex(lo.b + (hi.b - lo.b) * f);
    }

    function fmtNum(v) {
        if (typeof v !== 'number' || !isFinite(v)) {
            return '';
        }
        return String(parseFloat(v.toPrecision(6)));
    }

    function segmentValueAt(seg, t) {
        if (seg.v0 === seg.v1 || seg.end <= seg.start) {
            return seg.v0;
        }
        return seg.v0 + (seg.v1 - seg.v0) * clamp((t - seg.start) / (seg.end - seg.start), 0, 1);
    }

    function makeSegment(start, end, cls, st, v0, v1) {
        var seg = { start: start, end: end, kind: cls.kind, rule: cls.rule, text: cls.text };
        if (cls.kind === 'rule') {
            seg.color = st.rules[cls.rule].Color;
            seg.label = ruleLabel(st.rules[cls.rule]);
        } else if (cls.kind === 'gradient') {
            seg.v0 = v0;
            seg.v1 = v1;
            seg.c0 = gradientColor(st, v0);
            seg.c1 = gradientColor(st, v1);
            seg.color = seg.c0;
            seg.label = cls.text;
        } else if (cls.kind === 'bad') {
            seg.color = st.badColor;
            seg.label = st.badLabel;
        } else if (cls.kind === 'nodata') {
            seg.color = st.badColor;
            seg.label = st.noDataLabel;
        } else {
            seg.color = st.unmappedColor;
            seg.label = st.unmappedLabel;
        }
        return seg;
    }

    // Step-hold timeline: each event's state holds until the next event.
    // The state at rangeStart is the last event at or before it (carry-in).
    // In gradient mode with blending on, the value is interpolated between events instead
    // (including at rangeStart, between the carried-in event and the next one).
    function buildSegments(events, rangeStart, rangeEnd, st, itemBad) {
        var segs = [];
        var smooth = st.colorMode === 'gradient' && st.gradSmooth;

        function push(start, end, cls, v0, v1) {
            if (end <= start) {
                return;
            }
            var prev = segs.length ? segs[segs.length - 1] : null;
            if (prev && prev.end === start && prev.kind === cls.kind && prev.rule === cls.rule && prev.text === cls.text &&
                (cls.kind !== 'gradient' || (prev.v0 === prev.v1 && v0 === v1 && prev.v0 === v0))) {
                prev.end = end;
                return;
            }
            segs.push(makeSegment(start, end, cls, st, v0, v1));
        }

        var carry = null;
        var inRange = [];
        var i;
        for (i = 0; i < events.length; i++) {
            if (events[i].t <= rangeStart) {
                carry = events[i];
            } else if (events[i].t < rangeEnd) {
                inRange.push(events[i]);
            }
        }
        var firstT = inRange.length ? inRange[0].t : rangeEnd;
        var lead = carry;
        if (!lead && inRange.length && st.backfill) {
            lead = inRange[0];
        }
        var chain = [];
        if (lead) {
            chain.push({ t: rangeStart, srcT: lead.t, cls: lead.cls });
        } else if (firstT > rangeStart) {
            push(rangeStart, firstT, { kind: itemBad ? 'bad' : 'nodata', rule: -1, text: '' });
        }
        for (i = 0; i < inRange.length; i++) {
            chain.push({ t: inRange[i].t, srcT: inRange[i].t, cls: inRange[i].cls });
        }
        for (i = 0; i < chain.length; i++) {
            var c = chain[i];
            var next = i + 1 < chain.length ? chain[i + 1] : null;
            var end = next ? next.t : rangeEnd;
            if (c.cls.kind === 'gradient') {
                var v0 = c.cls.num;
                var v1 = c.cls.num;
                if (smooth && next && next.cls.kind === 'gradient' && next.srcT > c.srcT) {
                    var span = next.srcT - c.srcT;
                    v0 = c.cls.num + (next.cls.num - c.cls.num) * ((c.t - c.srcT) / span);
                    v1 = next.cls.num;
                }
                push(c.t, end, c.cls, v0, v1);
            } else {
                push(c.t, end, c.cls);
            }
        }
        return segs;
    }

    function pick(a, b, name) {
        if (a && !isNil(a[name])) {
            return a[name];
        }
        if (b && !isNil(b[name])) {
            return b[name];
        }
        return null;
    }

    // Prefer an explicit range from the payload; otherwise fall back to the event span.
    function findRange(data, item, events) {
        var s = parseTime(pick(data, item, 'StartTime'));
        var e = parseTime(pick(data, item, 'EndTime'));
        if (s !== null && e !== null && e > s) {
            return { start: s, end: e, source: 'payload' };
        }
        if (events.length) {
            s = events[0].t;
            e = events[events.length - 1].t;
            if (e <= s) {
                e = s + 1000;
            }
            return { start: s, end: e, source: 'events' };
        }
        e = new Date().getTime();
        return { start: e - 3600000, end: e, source: 'none' };
    }

    var core = {
        readSettings: readSettings,
        describeValue: describeValue,
        ruleMatches: ruleMatches,
        classify: classify,
        prepareEvents: prepareEvents,
        buildSegments: buildSegments,
        findRange: findRange,
        niceTicks: niceTicks,
        tickLabel: tickLabel,
        fmtDuration: fmtDuration,
        fmtDateTime: fmtDateTime,
        ruleLabel: ruleLabel,
        contrastText: contrastText,
        parseTime: parseTime,
        gradientColor: gradientColor,
        segmentValueAt: segmentValueAt,
        fmtNum: fmtNum
    };

    // ------------------------------------------------------------------
    // Registration data taken from PI Vision's enumerations where present
    // ------------------------------------------------------------------

    var enums = (PV.Extensibility && PV.Extensibility.Enums) || {};
    var behaviors = enums.DatasourceBehaviors || { Single: 1 };
    var modeEnum = enums.DataQueryMode || null;
    var queryModes = [];
    if (modeEnum) {
        if (!isNil(modeEnum.ModePlotValues)) {
            queryModes.push({ label: 'Plot values (recommended)', value: modeEnum.ModePlotValues });
        }
        if (!isNil(modeEnum.ModeEvents)) {
            queryModes.push({ label: 'Archived events', value: modeEnum.ModeEvents });
        }
        if (!isNil(modeEnum.ModeMarkers)) {
            queryModes.push({ label: 'Markers (archived, capped by server)', value: modeEnum.ModeMarkers });
        }
    }

    function symbolVis() { }
    PV.deriveVisualizationFromBase(symbolVis);

    // ------------------------------------------------------------------
    // Symbol instance
    // ------------------------------------------------------------------

    symbolVis.prototype.init = function (scope, elem) {
        var host = elem && elem[0] ? elem[0] : elem;
        var root = null;
        if (host && host.classList && host.classList.contains('sym-timeline-root')) {
            root = host;
        } else if (host && host.querySelector) {
            root = host.querySelector('.sym-timeline-root');
        }
        if (!root) {
            root = document.createElement('div');
            root.className = 'sym-timeline-root';
            host.appendChild(root);
        }

        var st = {
            reqW: 0, reqH: 0,
            label: '',
            values: [],
            item: null,
            range: null,
            itemBad: false,
            segments: [],
            dataStart: 0, dataEnd: 1,
            view: null,
            pinned: false, pinnedTime: null,
            hover: null,
            logCount: 0
        };
        var uid = 'symtl' + (++instanceCounter);
        var layout = { w: 0, h: 0, x0: 0, x1: 0, top: 0, bottom: 0, vs: 0, ve: 1 };
        var drag = null;
        var currentConfig = null;
        var svg = document.createElementNS(SVG_NS, 'svg');
        var cursorLine = null;
        var selRect = null;

        svg.setAttribute('class', 'sym-timeline-svg');
        root.appendChild(svg);

        var tip = document.createElement('div');
        tip.className = 'sym-timeline-tooltip';
        document.body.appendChild(tip);

        var resetBtn = document.createElement('div');
        resetBtn.className = 'sym-timeline-reset';
        resetBtn.appendChild(document.createTextNode('Reset zoom'));
        root.appendChild(resetBtn);

        // ---- config ----
        function cfg() {
            return currentConfig || scope.config || {};
        }

        function utcMode() {
            return opt(cfg(), 'TimeZone', 'local') === 'utc';
        }

        // ---- data ----
        function recompute() {
            var settings = readSettings(cfg());
            var events = prepareEvents(st.values, settings);
            // an explicit range from the payload wins; the event-span fallback depends on the events
            var range = st.range || findRange(null, null, events);
            st.dataStart = range.start;
            st.dataEnd = range.end;
            st.rangeSource = range.source;
            st.segments = buildSegments(events, range.start, range.end, settings, st.itemBad);
            if (st.view && (st.view.end <= st.dataStart || st.view.start >= st.dataEnd)) {
                st.view = null;
            }
        }

        function dataUpdate(data) {
            if (!data) {
                return;
            }
            var item = Array.isArray(data.Data) ? data.Data[0] : data;
            if (!item) {
                return;
            }
            if (!isNil(item.Label)) {
                st.label = item.Label;
            }
            st.itemBad = item.IsGood === false;
            st.values = Array.isArray(item.Values) ? item.Values : (Array.isArray(data.Values) ? data.Values : []);
            var s = parseTime(pick(data, item, 'StartTime'));
            var e = parseTime(pick(data, item, 'EndTime'));
            st.range = (s !== null && e !== null && e > s) ? { start: s, end: e, source: 'payload' } : null;
            debugLog(data, item);
            recompute();
            render();
        }

        function debugLog(data, item) {
            if (!opt(cfg(), 'DebugLog', false) || st.logCount >= 3 || !window.console) {
                return;
            }
            st.logCount++;
            var v = st.values;
            window.console.log('[sym-timeline] update #' + st.logCount, {
                dataKeys: Object.keys(data),
                itemKeys: Object.keys(item),
                startTime: pick(data, item, 'StartTime'),
                endTime: pick(data, item, 'EndTime'),
                isGood: item.IsGood,
                eventCount: v.length,
                firstEvents: v.slice(0, 3),
                lastEvents: v.slice(-3),
                config: { DataQueryMode: cfg().DataQueryMode, Intervals: cfg().Intervals }
            });
        }

        // ---- view / zoom ----
        function effectiveView() {
            var full = Math.max(1, st.dataEnd - st.dataStart);
            if (!st.view) {
                return { start: st.dataStart, end: st.dataEnd };
            }
            var span = Math.min(st.view.end - st.view.start, full);
            var start = clamp(st.view.start, st.dataStart, st.dataEnd - span);
            return { start: start, end: start + span };
        }

        function setView(a, b) {
            var full = st.dataEnd - st.dataStart;
            if (b - a >= full * 0.999) {
                st.view = null;
            } else {
                st.view = { start: Math.max(a, st.dataStart), end: Math.min(b, st.dataEnd) };
            }
            render();
        }

        function xOf(t) {
            return layout.x0 + (t - layout.vs) / (layout.ve - layout.vs) * (layout.x1 - layout.x0);
        }

        function timeAtX(x) {
            return layout.vs + (x - layout.x0) / (layout.x1 - layout.x0) * (layout.ve - layout.vs);
        }

        // ---- rendering ----
        function measure() {
            var w = root.clientWidth;
            var h = root.clientHeight;
            if (!w || !h) {
                var c = scope.config || {};
                w = st.reqW || c.Width || 480;
                h = st.reqH || c.Height || 70;
            }
            return { w: Math.max(20, Math.round(w)), h: Math.max(10, Math.round(h)) };
        }

        function el(name, attrs, parent) {
            var e = document.createElementNS(SVG_NS, name);
            var k;
            for (k in attrs) {
                if (attrs.hasOwnProperty(k)) {
                    e.setAttribute(k, attrs[k]);
                }
            }
            if (parent) {
                parent.appendChild(e);
            }
            return e;
        }

        function text(str, attrs, parent) {
            var t = el('text', attrs, parent);
            t.appendChild(document.createTextNode(str));
            return t;
        }

        function layoutLegend(settings, fs, maxW, hasOther) {
            var entries = [];
            var i;
            if (settings.colorMode === 'gradient') {
                var minT = fmtNum(settings.gradMin);
                var maxT = fmtNum(settings.gradMax);
                entries.push({
                    gradient: true, minText: minT, maxText: maxT, barW: 90,
                    fixedW: (minT.length + maxT.length) * fs * 0.6 + 90 + 12 + 14
                });
            } else {
                for (i = 0; i < settings.rules.length; i++) {
                    entries.push({ color: settings.rules[i].Color, label: ruleLabel(settings.rules[i]) });
                }
            }
            entries.push({ color: settings.badColor, label: settings.badLabel });
            if (hasOther) {
                entries.push({ color: settings.unmappedColor, label: settings.unmappedLabel });
            }
            var rows = 1;
            var x = 0;
            for (i = 0; i < entries.length; i++) {
                var w = entries[i].gradient ? entries[i].fixedW : fs + 4 + String(entries[i].label).length * fs * 0.6 + 14;
                if (x > 0 && x + w > maxW) {
                    rows++;
                    x = 0;
                }
                entries[i].x = x;
                entries[i].row = rows - 1;
                x += w;
            }
            return { rows: rows, entries: entries };
        }

        function render() {
            var c = cfg();
            var dims = measure();
            var W = dims.w;
            var H = dims.h;
            while (svg.firstChild) {
                svg.removeChild(svg.firstChild);
            }
            svg.setAttribute('width', W);
            svg.setAttribute('height', H);
            svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);

            var fs = clamp(Number(fmtOpt(c, 'TextSize', 12)) || 12, 6, 48);
            var bg = fmtOpt(c, 'BackgroundColor', 'rgba(0,0,0,0)');
            var textColor = fmtOpt(c, 'TextColor', null);
            var lineColor = fmtOpt(c, 'LineColor', null);
            var lineWidth = Number(fmtOpt(c, 'LineWidth', 1));
            var showAxis = !!opt(c, 'ShowAxis', true);
            var showGrid = !!opt(c, 'ShowGridlines', false);
            var showLegend = !!opt(c, 'ShowLegend', false);
            var showLabels = !!opt(c, 'ShowBlockLabels', false);
            var utc = utcMode();
            var settings = readSettings(c);

            root.style.color = textColor ? textColor : '';
            root.style.cursor = opt(c, 'EnableZoom', true) ? 'crosshair' : 'default';

            var hasOther = false;
            var i;
            for (i = 0; i < st.segments.length; i++) {
                if (st.segments[i].kind === 'unmapped') {
                    hasOther = true;
                    break;
                }
            }

            var padX = 6;
            var padTop = 2;
            var axisH = showAxis ? Math.round(fs + 10) : 0;
            var legend = showLegend ? layoutLegend(settings, fs, W - 2 * padX, hasOther) : { rows: 0, entries: [] };
            var rowH = fs + 6;
            var legendH = legend.rows ? legend.rows * rowH + 4 : 0;
            var barTop = padTop;
            var barH = Math.max(4, H - padTop - axisH - legendH - 2);
            var barBottom = barTop + barH;
            var view = effectiveView();

            layout.w = W; layout.h = H;
            layout.x0 = padX; layout.x1 = Math.max(padX + 1, W - padX);
            layout.top = barTop; layout.bottom = barBottom;
            layout.vs = view.start; layout.ve = Math.max(view.end, view.start + 1);

            el('rect', { x: 0, y: 0, width: W, height: H, fill: bg }, svg);

            var defs = el('defs', {}, svg);

            // blocks
            var blocks = el('g', { 'shape-rendering': 'crispEdges' }, svg);
            var labelsG = el('g', { 'font-size': fs }, svg);
            for (i = 0; i < st.segments.length; i++) {
                var sg = st.segments[i];
                if (sg.end <= layout.vs || sg.start >= layout.ve) {
                    continue;
                }
                var xa = xOf(Math.max(sg.start, layout.vs));
                var xb = xOf(Math.min(sg.end, layout.ve));
                var fill = sg.color;
                if (sg.kind === 'gradient' && sg.c0 !== sg.c1) {
                    var gid = uid + '-s' + i;
                    var lg = el('linearGradient', {
                        id: gid, gradientUnits: 'userSpaceOnUse', x1: xOf(sg.start), x2: xOf(sg.end), y1: 0, y2: 0
                    }, defs);
                    el('stop', { offset: 0, 'stop-color': sg.c0 }, lg);
                    el('stop', { offset: 1, 'stop-color': sg.c1 }, lg);
                    fill = 'url(#' + gid + ')';
                }
                el('rect', { x: xa, y: barTop, width: Math.max(xb - xa, 0.5), height: barH, fill: fill }, blocks);
                if (showLabels && sg.label && sg.c0 === sg.c1) {
                    var tw = String(sg.label).length * fs * 0.6 + 8;
                    if (xb - xa > tw && barH >= fs + 2) {
                        text(String(sg.label), {
                            x: (xa + xb) / 2, y: barTop + barH / 2 + fs * 0.35,
                            'text-anchor': 'middle', fill: contrastText(sg.color)
                        }, labelsG);
                    }
                }
            }

            // gridlines + axis
            if (showAxis || showGrid) {
                var plotW = layout.x1 - layout.x0;
                var perTick = fs * 6 + 18;
                var maxTicks = Math.max(2, Math.floor(plotW / perTick));
                var nt = niceTicks(layout.vs, layout.ve, maxTicks, utc);
                var span = layout.ve - layout.vs;
                var axisG = el('g', { 'font-size': fs, fill: 'currentColor' }, svg);
                var j;
                for (j = 0; j < nt.ticks.length; j++) {
                    var tx = xOf(nt.ticks[j]);
                    if (showGrid) {
                        el('line', {
                            x1: tx, x2: tx, y1: barTop, y2: barBottom,
                            stroke: lineColor || 'currentColor', 'stroke-opacity': 0.35, 'stroke-width': 1,
                            'shape-rendering': 'crispEdges'
                        }, svg);
                    }
                    if (showAxis) {
                        var lbl = tickLabel(nt.ticks[j], nt.step, utc, span);
                        var estW = lbl.length * fs * 0.6;
                        var anchor = 'middle';
                        if (tx - estW / 2 < 0) {
                            anchor = 'start';
                        } else if (tx + estW / 2 > W) {
                            anchor = 'end';
                        }
                        el('line', {
                            x1: tx, x2: tx, y1: barBottom, y2: barBottom + 4,
                            stroke: lineColor || 'currentColor', 'stroke-opacity': 0.8, 'stroke-width': 1,
                            'shape-rendering': 'crispEdges'
                        }, svg);
                        text(lbl, { x: tx, y: barBottom + 4 + fs, 'text-anchor': anchor }, axisG);
                    }
                }
            }

            // border
            if (lineWidth > 0) {
                el('rect', {
                    x: layout.x0, y: barTop, width: layout.x1 - layout.x0, height: barH, fill: 'none',
                    stroke: lineColor || 'currentColor', 'stroke-opacity': lineColor ? 1 : 0.6,
                    'stroke-width': lineWidth, 'shape-rendering': 'crispEdges'
                }, svg);
            }

            // legend
            if (legend.rows) {
                var legG = el('g', { 'font-size': fs, fill: 'currentColor' }, svg);
                var ly = barBottom + axisH + 4;
                for (i = 0; i < legend.entries.length; i++) {
                    var en = legend.entries[i];
                    var ey = ly + en.row * rowH;
                    if (en.gradient) {
                        var lgid = uid + '-leg';
                        var lgr = el('linearGradient', { id: lgid, x1: 0, x2: 1, y1: 0, y2: 0 }, defs);
                        el('stop', { offset: 0, 'stop-color': gradientColor(settings, settings.gradMin) }, lgr);
                        el('stop', { offset: 1, 'stop-color': gradientColor(settings, settings.gradMax) }, lgr);
                        var mw = en.minText.length * fs * 0.6;
                        text(en.minText, { x: padX + en.x, y: ey + fs }, legG);
                        el('rect', { x: padX + en.x + mw + 6, y: ey + 1, width: en.barW, height: fs, fill: 'url(#' + lgid + ')' }, legG);
                        text(en.maxText, { x: padX + en.x + mw + 6 + en.barW + 6, y: ey + fs }, legG);
                    } else {
                        el('rect', { x: padX + en.x, y: ey + 1, width: fs, height: fs, fill: en.color }, legG);
                        text(String(en.label), { x: padX + en.x + fs + 4, y: ey + fs }, legG);
                    }
                }
            }

            // overlay (cursor + zoom selection)
            cursorLine = el('line', {
                x1: 0, x2: 0, y1: barTop, y2: barBottom, stroke: 'currentColor', 'stroke-width': 1,
                'shape-rendering': 'crispEdges', display: 'none', 'pointer-events': 'none'
            }, svg);
            selRect = el('rect', {
                x: 0, y: barTop, width: 0, height: barH, fill: 'currentColor', 'fill-opacity': 0.2,
                stroke: 'currentColor', 'stroke-width': 1, display: 'none', 'pointer-events': 'none'
            }, svg);

            resetBtn.style.display = st.view ? 'block' : 'none';

            if (st.pinned && st.pinnedTime !== null && opt(c, 'ShowTooltip', true)) {
                if (st.pinnedTime >= layout.vs && st.pinnedTime <= layout.ve) {
                    showCursor(st.pinnedTime, null);
                } else {
                    hideCursor();
                }
            } else if (st.hover && !drag && opt(c, 'ShowTooltip', true) &&
                st.hover.t >= layout.vs && st.hover.t <= layout.ve) {
                showCursor(st.hover.t, { y: st.hover.y });
            } else {
                hideCursor();
            }
        }

        // ---- cursor / tooltip ----
        function segmentAt(t) {
            var i;
            for (i = 0; i < st.segments.length; i++) {
                if (t >= st.segments[i].start && t < st.segments[i].end) {
                    return st.segments[i];
                }
            }
            return st.segments.length ? st.segments[st.segments.length - 1] : null;
        }

        function addTipLine(label, value, swatch, bold) {
            var d = document.createElement('div');
            d.className = 'sym-timeline-tooltip-line';
            if (swatch) {
                var sw = document.createElement('span');
                sw.className = 'sym-timeline-swatch';
                sw.style.backgroundColor = swatch;
                d.appendChild(sw);
            }
            if (label) {
                var l = document.createElement('span');
                l.className = 'sym-timeline-tooltip-label';
                l.appendChild(document.createTextNode(label));
                d.appendChild(l);
            }
            var v = document.createElement(bold ? 'strong' : 'span');
            v.appendChild(document.createTextNode(value));
            d.appendChild(v);
            tip.appendChild(d);
        }

        function fillTip(seg, t) {
            var utc = utcMode();
            while (tip.firstChild) {
                tip.removeChild(tip.firstChild);
            }
            if (st.label) {
                addTipLine('', String(st.label), null, true);
            }
            if (seg) {
                if (seg.kind === 'gradient') {
                    var gv = segmentValueAt(seg, t);
                    addTipLine('', fmtNum(gv), gradientColor(readSettings(cfg()), gv), true);
                } else {
                    addTipLine('', seg.label, seg.color, true);
                }
                if (seg.kind !== 'nodata' && seg.kind !== 'gradient' && seg.text !== '' && seg.text !== seg.label) {
                    addTipLine('Value: ', seg.text, null, false);
                }
                addTipLine('From: ', fmtDateTime(seg.start, utc), null, false);
                addTipLine('To: ', fmtDateTime(seg.end, utc), null, false);
                addTipLine('Duration: ', fmtDuration(seg.end - seg.start), null, false);
            }
            addTipLine(st.pinned ? 'Cursor (pinned): ' : 'Cursor: ', fmtDateTime(t, utc), null, false);
        }

        function hideCursor() {
            if (cursorLine) {
                cursorLine.setAttribute('display', 'none');
            }
            tip.style.display = 'none';
        }

        // pointer: optional { y } in svg units, used to place the tooltip next to the mouse
        function showCursor(t, pointer) {
            if (!opt(cfg(), 'ShowTooltip', true) || !cursorLine) {
                return;
            }
            var x = xOf(t);
            cursorLine.setAttribute('x1', x);
            cursorLine.setAttribute('x2', x);
            cursorLine.setAttribute('display', 'inline');
            cursorLine.setAttribute('stroke-dasharray', st.pinned ? '4,2' : '');
            fillTip(segmentAt(t), t);
            tip.style.display = 'block';
            var r = svg.getBoundingClientRect();
            var k = r.width ? r.width / layout.w : 1;
            var cx = r.left + x * k;
            var cy = r.top + (pointer ? pointer.y : (layout.top + layout.bottom) / 2) * k;
            var tw = tip.offsetWidth;
            var th = tip.offsetHeight;
            var left = cx + 14;
            if (left + tw > window.innerWidth - 4) {
                left = cx - tw - 14;
            }
            var top = cy + 16;
            if (top + th > window.innerHeight - 4) {
                top = cy - th - 10;
            }
            tip.style.left = Math.max(2, left) + 'px';
            tip.style.top = Math.max(2, top) + 'px';
        }

        // ---- pointer interaction ----
        function pointerPos(e) {
            var r = svg.getBoundingClientRect();
            var sx = r.width ? layout.w / r.width : 1;
            var sy = r.height ? layout.h / r.height : 1;
            return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
        }

        function inPlot(p) {
            return p.x >= layout.x0 && p.x <= layout.x1 && p.y >= layout.top && p.y <= layout.bottom;
        }

        function onDown(e) {
            if (e.button !== undefined && e.button !== 0) {
                return;
            }
            var p = pointerPos(e);
            if (!inPlot(p)) {
                return;
            }
            var zoomOn = !!opt(cfg(), 'EnableZoom', true);
            var mode = 'click';
            if (zoomOn) {
                mode = (e.shiftKey && st.view) ? 'pan' : 'zoom';
            }
            drag = { mode: mode, x0: p.x, moved: false, view0: effectiveView(), id: e.pointerId };
            if (svg.setPointerCapture && e.pointerId !== undefined) {
                try { svg.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            }
        }

        function onMove(e) {
            var p = pointerPos(e);
            if (drag) {
                var dx = p.x - drag.x0;
                if (Math.abs(dx) > 4) {
                    drag.moved = true;
                }
                if (drag.mode === 'zoom' && drag.moved && selRect) {
                    var xa = clamp(Math.min(drag.x0, p.x), layout.x0, layout.x1);
                    var xb = clamp(Math.max(drag.x0, p.x), layout.x0, layout.x1);
                    selRect.setAttribute('x', xa);
                    selRect.setAttribute('width', xb - xa);
                    selRect.setAttribute('display', 'inline');
                    tip.style.display = 'none';
                    cursorLine.setAttribute('display', 'none');
                } else if (drag.mode === 'pan' && drag.moved) {
                    var span = drag.view0.end - drag.view0.start;
                    var shift = -dx / (layout.x1 - layout.x0) * span;
                    var s = clamp(drag.view0.start + shift, st.dataStart, st.dataEnd - span);
                    st.view = { start: s, end: s + span };
                    render();
                }
                return;
            }
            if (st.pinned) {
                return;
            }
            if (inPlot(p)) {
                st.hover = { t: timeAtX(p.x), y: p.y };
                showCursor(st.hover.t, p);
            } else {
                st.hover = null;
                hideCursor();
            }
        }

        function endDrag(e, cancelled) {
            if (!drag) {
                return;
            }
            var d = drag;
            drag = null;
            if (svg.releasePointerCapture && d.id !== undefined) {
                try { svg.releasePointerCapture(d.id); } catch (err) { /* ignore */ }
            }
            if (selRect) {
                selRect.setAttribute('display', 'none');
            }
            if (cancelled) {
                return;
            }
            var p = pointerPos(e);
            if (d.mode === 'zoom' && d.moved) {
                var a = timeAtX(clamp(Math.min(d.x0, p.x), layout.x0, layout.x1));
                var b = timeAtX(clamp(Math.max(d.x0, p.x), layout.x0, layout.x1));
                if (b - a >= MIN_VIEW_SPAN) {
                    setView(a, b);
                }
            } else if (!d.moved && opt(cfg(), 'ShowTooltip', true)) {
                if (st.pinned) {
                    st.pinned = false;
                    showCursor(timeAtX(p.x), p);
                } else {
                    st.pinned = true;
                    st.pinnedTime = timeAtX(d.x0);
                    showCursor(st.pinnedTime, p);
                }
            }
        }

        function onUp(e) { endDrag(e, false); }
        function onCancel(e) { endDrag(e, true); }

        function onLeave() {
            st.hover = null;
            if (!drag && !st.pinned) {
                hideCursor();
            }
        }

        function onWheel(e) {
            if (!opt(cfg(), 'EnableZoom', true)) {
                return;
            }
            var p = pointerPos(e);
            if (!inPlot(p)) {
                return;
            }
            if (e.preventDefault) {
                e.preventDefault();
            }
            var v = effectiveView();
            var full = st.dataEnd - st.dataStart;
            var span = v.end - v.start;
            var factor = e.deltaY < 0 ? 0.8 : 1.25;
            var newSpan = clamp(span * factor, Math.min(MIN_VIEW_SPAN, full), full);
            var anchor = timeAtX(p.x);
            var frac = (anchor - v.start) / span;
            var start = anchor - frac * newSpan;
            start = clamp(start, st.dataStart, st.dataEnd - newSpan);
            setView(start, start + newSpan);
        }

        function resetZoom() {
            st.view = null;
            render();
        }

        function onDbl(e) {
            // keep PI Vision from opening its popup trend, and use double-click to reset zoom
            if (e.stopPropagation) {
                e.stopPropagation();
            }
            if (st.view) {
                resetZoom();
            }
        }

        function onResetClick(e) {
            if (e.stopPropagation) {
                e.stopPropagation();
            }
            resetZoom();
        }

        function swallow(e) {
            if (e.stopPropagation) {
                e.stopPropagation();
            }
        }

        svg.addEventListener('pointerdown', onDown);
        svg.addEventListener('pointermove', onMove);
        svg.addEventListener('pointerup', onUp);
        svg.addEventListener('pointercancel', onCancel);
        svg.addEventListener('pointerleave', onLeave);
        svg.addEventListener('wheel', onWheel, { passive: false });
        svg.addEventListener('dblclick', onDbl);
        resetBtn.addEventListener('click', onResetClick);
        resetBtn.addEventListener('pointerdown', swallow);
        resetBtn.addEventListener('dblclick', swallow);

        // ---- PI Vision callbacks ----
        function configChange(newConfig, oldConfig) {
            if (newConfig) {
                currentConfig = newConfig;
            }
            var same = false;
            if (newConfig && oldConfig) {
                same = (typeof angular !== 'undefined' && angular.equals) ?
                    angular.equals(newConfig, oldConfig) : false;
            }
            if (!same) {
                recompute();
                render();
            }
        }

        function resize(width, height) {
            st.reqW = width;
            st.reqH = height;
            render();
        }

        this.onDataUpdate = dataUpdate;
        this.onConfigChange = configChange;
        this.onResize = resize;
        this.onDestroy = function () {
            svg.removeEventListener('pointerdown', onDown);
            svg.removeEventListener('pointermove', onMove);
            svg.removeEventListener('pointerup', onUp);
            svg.removeEventListener('pointercancel', onCancel);
            svg.removeEventListener('pointerleave', onLeave);
            svg.removeEventListener('wheel', onWheel);
            svg.removeEventListener('dblclick', onDbl);
            resetBtn.removeEventListener('click', onResetClick);
            resetBtn.removeEventListener('pointerdown', swallow);
            resetBtn.removeEventListener('dblclick', swallow);
            if (tip.parentNode) {
                tip.parentNode.removeChild(tip);
            }
        };

        render();
    };

    // ------------------------------------------------------------------
    // Definition and registration
    // ------------------------------------------------------------------

    function addRule(config) {
        if (!Array.isArray(config.Rules)) {
            config.Rules = [];
        }
        config.Rules.push({
            Type: 'equals', Value: '', Min: null, Max: null, Label: '',
            Color: RULE_PALETTE[config.Rules.length % RULE_PALETTE.length]
        });
    }

    function removeRule(config, index) {
        if (Array.isArray(config.Rules)) {
            config.Rules.splice(index, 1);
        }
    }

    function moveRule(config, index, delta) {
        var to = index + delta;
        if (!Array.isArray(config.Rules) || to < 0 || to >= config.Rules.length) {
            return;
        }
        var item = config.Rules.splice(index, 1)[0];
        config.Rules.splice(to, 0, item);
    }

    var definition = {
        typeName: 'timeline',
        displayName: 'Timeline',
        datasourceBehavior: behaviors.Single,
        iconUrl: 'scripts/app/editor/symbols/ext/icons/sym-timeline.png',
        visObjectType: symbolVis,
        noExpandSelector: '.sym-timeline-noexpand',
        getDefaultConfig: function () {
            var config = {
                DataShape: 'TimeSeries',
                Height: 70,
                Width: 480,
                FormatType: null,
                Intervals: 1000,
                ColorMode: 'rules',
                GradientLowColor: '#2f6fdb',
                GradientHighColor: '#e0332b',
                GradientMin: 0,
                GradientMax: 100,
                GradientSmooth: true,
                Rules: [
                    { Type: 'equals', Value: 'True', Min: null, Max: null, Color: '#2e9e44', Label: 'True' },
                    { Type: 'equals', Value: 'False', Min: null, Max: null, Color: '#d03b3b', Label: 'False' }
                ],
                BadColor: '#7f7f7f',
                BadLabel: 'Bad data',
                UnmappedColor: '#4f6d8f',
                UnmappedLabel: 'Other',
                BadStateNames: DEFAULT_BAD_STATES,
                QuestionableAsBad: false,
                BackfillFirstValue: false,
                ShowAxis: true,
                ShowGridlines: false,
                ShowLegend: false,
                ShowBlockLabels: false,
                ShowTooltip: true,
                EnableZoom: true,
                TimeZone: 'local',
                DebugLog: false,
                FormatOptions: {
                    BackgroundColor: 'rgba(0,0,0,0)',
                    TextColor: null,
                    TextSize: 12,
                    LineColor: null,
                    LineWidth: 1
                }
            };
            if (modeEnum && !isNil(modeEnum.ModePlotValues)) {
                config.DataQueryMode = modeEnum.ModePlotValues;
            }
            return config;
        },
        loadConfig: function () {
            return true;
        },
        configTitle: 'Format Timeline',
        configOptions: function (context, clickedElement, monitorOptions, layoutOptions) {
            layoutOptions.push({ title: 'Format Timeline', mode: 'formatTimeline' });
        },
        configure: {
            title: 'Format Timeline',
            rulesHeading: 'State colours',
            rulesHint: 'Rules are checked top to bottom; the first match wins.',
            queryModes: queryModes,
            addRule: addRule,
            removeRule: removeRule,
            moveRule: moveRule
        },
        core: core
    };

    PV.symbolCatalog.register(definition);
})(window.PIVisualization);

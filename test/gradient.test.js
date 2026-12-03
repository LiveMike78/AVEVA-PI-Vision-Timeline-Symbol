'use strict';
// Gradient colour mode: colour mapping, interpolation, classification, and rendering.
var assert = require('assert');
var JSDOM = require('jsdom').JSDOM;
var load = require('./load');

var dom = new JSDOM('<!doctype html><body><div id="host"><div class="sym-timeline-root"></div></div></body>', { pretendToBeVisual: true, runScripts: 'outside-only' });
var win = dom.window;
var captured = {};
win.PIVisualization = load.makePV(captured);
win.eval(load.source());
var def = captured.def;
var core = def.core;

var passed = 0;
function test(name, fn) {
    try { fn(); passed++; console.log('ok - ' + name); }
    catch (e) { console.error('FAIL - ' + name + '\n  ' + (e.stack || e.message)); process.exitCode = 1; }
}
function plain(x) { return JSON.parse(JSON.stringify(x)); }

var T0 = Date.UTC(2026, 0, 1, 0, 0, 0);
function iso(min) { return new Date(T0 + min * 60000).toISOString(); }
function ev(min, value, extra) {
    var o = { Time: iso(min), Value: value };
    var k;
    for (k in extra) { o[k] = extra[k]; }
    return o;
}
function gcfg(extra) {
    var cfg = def.getDefaultConfig();
    cfg.ColorMode = 'gradient';
    cfg.GradientLowColor = '#0000ff';
    cfg.GradientHighColor = '#ff0000';
    cfg.GradientMin = 0;
    cfg.GradientMax = 100;
    var k;
    for (k in extra) { cfg[k] = extra[k]; }
    return core.readSettings(cfg);
}
function build(values, a, b, st, itemBad) {
    var events = core.prepareEvents(values, st);
    return core.buildSegments(events, T0 + a * 60000, T0 + b * 60000, st, itemBad);
}

test('default config is bands mode with sensible gradient defaults', function () {
    var cfg = def.getDefaultConfig();
    assert.strictEqual(cfg.ColorMode, 'rules');
    assert.strictEqual(cfg.GradientMin, 0);
    assert.strictEqual(cfg.GradientMax, 100);
    assert.strictEqual(cfg.GradientSmooth, true);
    assert.strictEqual(core.readSettings(cfg).colorMode, 'rules');
});

test('gradient colour: ends, midpoint, clamping, degenerate limits', function () {
    var st = gcfg({});
    assert.strictEqual(core.gradientColor(st, 0), '#0000ff');
    assert.strictEqual(core.gradientColor(st, 100), '#ff0000');
    assert.strictEqual(core.gradientColor(st, 50), '#800080');
    assert.strictEqual(core.gradientColor(st, -40), '#0000ff');
    assert.strictEqual(core.gradientColor(st, 250), '#ff0000');
    var flat = gcfg({ GradientMin: 10, GradientMax: 10 });
    assert.strictEqual(core.gradientColor(flat, 50), '#0000ff');
});

test('negative and decimal limits work', function () {
    var st = gcfg({ GradientMin: -20, GradientMax: 20, GradientLowColor: '#000000', GradientHighColor: '#ffffff' });
    assert.strictEqual(core.gradientColor(st, 0), '#808080');
    var st2 = gcfg({ GradientMin: 0.5, GradientMax: 1.5, GradientLowColor: '#000000', GradientHighColor: '#ffffff' });
    assert.strictEqual(core.gradientColor(st2, 1), '#808080');
});

test('classification in gradient mode', function () {
    var st = gcfg({});
    var segs = build([ev(0, '25'), ev(10, 'Bad Input'), ev(20, 'Banana'), ev(30, 40, { IsGood: false }), ev(40, '')], 0, 50, st);
    assert.deepStrictEqual(plain(segs.map(function (s) { return s.kind; })), ['gradient', 'bad', 'unmapped', 'bad', 'bad']);
});

test('gradient mode ignores bands rules', function () {
    var st = gcfg({ Rules: [{ Type: 'range', Min: 0, Max: 100, Color: '#abcdef' }] });
    var segs = build([ev(0, 10)], 0, 10, st);
    assert.strictEqual(segs[0].kind, 'gradient');
    assert.notStrictEqual(segs[0].color, '#abcdef');
});

test('smooth: value is interpolated between events, including at the range start', function () {
    var st = gcfg({ GradientSmooth: true });
    var segs = build([ev(-30, 0), ev(30, 100)], 0, 60, st);
    assert.strictEqual(segs.length, 2);
    assert.strictEqual(segs[0].v0, 50);
    assert.strictEqual(segs[0].v1, 100);
    assert.strictEqual(segs[0].c0, '#800080');
    assert.strictEqual(segs[0].c1, '#ff0000');
    assert.strictEqual(segs[1].v0, 100);
    assert.strictEqual(segs[1].v1, 100);
});

test('smooth: in-range events blend into the next event; last value holds to the end', function () {
    var st = gcfg({});
    var segs = build([ev(0, 0), ev(20, 100), ev(40, 0)], 0, 60, st);
    assert.deepStrictEqual(plain(segs.map(function (s) { return [s.v0, s.v1]; })), [[0, 100], [100, 0], [0, 0]]);
});

test('step mode holds each value until the next event', function () {
    var st = gcfg({ GradientSmooth: false });
    var segs = build([ev(-30, 0), ev(30, 100)], 0, 60, st);
    assert.deepStrictEqual(plain(segs.map(function (s) { return [s.v0, s.v1, s.c0 === s.c1]; })), [[0, 0, true], [100, 100, true]]);
});

test('smooth does not blend across bad data or non-numeric values', function () {
    var st = gcfg({});
    var segs = build([ev(0, 10), ev(20, 'Bad Input'), ev(40, 90)], 0, 60, st);
    assert.deepStrictEqual(plain(segs.map(function (s) { return s.kind; })), ['gradient', 'bad', 'gradient']);
    assert.strictEqual(segs[0].v0, 10);
    assert.strictEqual(segs[0].v1, 10);
});

test('repeated equal values merge into one block', function () {
    var st = gcfg({});
    var segs = build([ev(0, 50), ev(10, 50), ev(20, 50)], 0, 60, st);
    assert.strictEqual(segs.length, 1);
    assert.strictEqual(segs[0].end, T0 + 3600000);
});

test('segments still tile the range; leading gap and backfill behave as in bands mode', function () {
    var st = gcfg({});
    var segs = build([ev(20, 10), ev(35, 90)], 0, 60, st);
    assert.strictEqual(segs[0].kind, 'nodata');
    assert.strictEqual(segs[0].end - segs[0].start, 20 * 60000);
    for (var i = 1; i < segs.length; i++) { assert.strictEqual(segs[i].start, segs[i - 1].end); }
    assert.strictEqual(segs[segs.length - 1].end, T0 + 3600000);
    var back = build([ev(20, 10), ev(35, 90)], 0, 60, gcfg({ BackfillFirstValue: true }));
    assert.strictEqual(back[0].start, T0);
    assert.strictEqual(back[0].kind, 'gradient');
    assert.strictEqual(back[0].v0, 10);
});

test('segmentValueAt interpolates inside a blended block', function () {
    var seg = { start: 0, end: 100, v0: 20, v1: 60 };
    assert.strictEqual(core.segmentValueAt(seg, 50), 40);
    assert.strictEqual(core.segmentValueAt({ start: 0, end: 10, v0: 5, v1: 5 }, 3), 5);
    assert.strictEqual(core.fmtNum(12.3456789), '12.3457');
    assert.strictEqual(core.fmtNum(40), '40');
});

// ---------------- rendering ----------------

var scope = { config: def.getDefaultConfig() };
scope.config.Width = 600;
scope.config.Height = 80;
scope.config.ColorMode = 'gradient';
scope.config.GradientLowColor = '#0000ff';
scope.config.GradientHighColor = '#ff0000';
var host = win.document.getElementById('host');
var vis = new def.visObjectType();
vis.init(scope, [host]);
var svg = host.querySelector('svg');

function payload(values) {
    return { StartTime: iso(0), EndTime: iso(60), Data: [{ Label: 'Reactor Temp', Values: values }] };
}
function change(patch) {
    var old = JSON.parse(JSON.stringify(scope.config));
    var k;
    for (k in patch) { scope.config[k] = patch[k]; }
    vis.onConfigChange(scope.config, old);
}
function blockRects() { return svg.querySelectorAll('g[shape-rendering="crispEdges"] rect'); }

test('smooth gradient blocks are filled with SVG linear gradients', function () {
    vis.onDataUpdate(payload([ev(0, 0), ev(30, 100)]));
    var rs = blockRects();
    assert.strictEqual(rs.length, 2);
    assert.ok(/^url\(#symtl\d+-s0\)$/.test(rs[0].getAttribute('fill')), rs[0].getAttribute('fill'));
    assert.strictEqual(rs[1].getAttribute('fill'), '#ff0000');
    var stops = svg.querySelectorAll('linearGradient stop');
    assert.strictEqual(stops.length, 2);
    assert.strictEqual(stops[0].getAttribute('stop-color'), '#0000ff');
    assert.strictEqual(stops[1].getAttribute('stop-color'), '#ff0000');
    // gradient spans exactly the block: 0..30 minutes => x 6..300
    var g = svg.querySelector('linearGradient');
    assert.ok(Math.abs(Number(g.getAttribute('x1')) - 6) < 0.01);
    assert.ok(Math.abs(Number(g.getAttribute('x2')) - 300) < 0.01);
});

test('step mode uses plain solid fills', function () {
    change({ GradientSmooth: false });
    var rs = blockRects();
    assert.strictEqual(svg.querySelectorAll('linearGradient').length, 0);
    assert.strictEqual(rs[0].getAttribute('fill'), '#0000ff');
    assert.strictEqual(rs[1].getAttribute('fill'), '#ff0000');
    change({ GradientSmooth: true });
});

test('legend shows a colour bar with the limits in gradient mode', function () {
    change({ ShowLegend: true, GradientMin: -10, GradientMax: 250 });
    var texts = Array.prototype.map.call(svg.querySelectorAll('text'), function (t) { return t.textContent; });
    assert.ok(texts.indexOf('-10') >= 0 && texts.indexOf('250') >= 0, texts.join('|'));
    assert.ok(texts.indexOf('Bad data') >= 0);
    var legendGrad = svg.querySelector('linearGradient[id$="-leg"]');
    assert.ok(legendGrad, 'legend gradient exists');
    change({ ShowLegend: false, GradientMin: 0, GradientMax: 100 });
});

test('tooltip shows the interpolated value at the cursor', function () {
    vis.onDataUpdate(payload([ev(0, 0), ev(40, 80)]));
    var tip = win.document.querySelector('.sym-timeline-tooltip');
    var x = 6 + 588 * (20 / 60); // 20 minutes: halfway through the 0..40 blend => 40
    svg.dispatchEvent(new win.MouseEvent('pointermove', { clientX: x, clientY: 20, bubbles: true }));
    assert.strictEqual(tip.style.display, 'block');
    assert.ok(tip.textContent.indexOf('Reactor Temp') >= 0);
    assert.ok(/\b40\b/.test(tip.textContent), tip.textContent);
    svg.dispatchEvent(new win.MouseEvent('pointerleave', { bubbles: true }));
});

test('switching back to bands mode restores rule colours', function () {
    change({ ColorMode: 'rules' });
    vis.onDataUpdate(payload([ev(0, 'True'), ev(30, 'False')]));
    var fills = Array.prototype.map.call(blockRects(), function (r) { return r.getAttribute('fill'); });
    assert.deepStrictEqual(fills, ['#2e9e44', '#d03b3b']);
    assert.strictEqual(svg.querySelectorAll('linearGradient').length, 0);
});

test('non-numeric values in gradient mode use the Other colour', function () {
    change({ ColorMode: 'gradient' });
    vis.onDataUpdate(payload([ev(0, 'Running')]));
    assert.strictEqual(blockRects()[0].getAttribute('fill'), '#4f6d8f');
});

console.log('\n' + passed + ' gradient tests passed' + (process.exitCode ? ' (with failures)' : ''));

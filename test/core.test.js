'use strict';
var vm = require('vm');
var assert = require('assert');
var load = require('./load');

var captured = {};
var sandbox = { window: {} };
sandbox.window.PIVisualization = load.makePV(captured);
vm.createContext(sandbox);
vm.runInContext(load.source(), sandbox, { filename: 'sym-timeline.js' });

var def = captured.def;
var core = def.core;
var passed = 0;
function plain(x) { return JSON.parse(JSON.stringify(x)); }

function test(name, fn) {
    try {
        fn();
        passed++;
        console.log('ok - ' + name);
    } catch (e) {
        console.error('FAIL - ' + name + '\n  ' + e.message);
        process.exitCode = 1;
    }
}

function settings(extra) {
    var cfg = def.getDefaultConfig();
    var k;
    for (k in extra) { cfg[k] = extra[k]; }
    return core.readSettings(cfg);
}

var T0 = Date.UTC(2026, 0, 1, 0, 0, 0);
function iso(min) { return new Date(T0 + min * 60000).toISOString(); }
function ev(min, value, extra) {
    var o = { Time: iso(min), Value: value };
    var k;
    for (k in extra) { o[k] = extra[k]; }
    return o;
}
function build(values, startMin, endMin, st, itemBad) {
    var events = core.prepareEvents(values, st);
    return core.buildSegments(events, T0 + startMin * 60000, T0 + endMin * 60000, st, itemBad);
}

test('definition follows the extensibility conventions', function () {
    assert.strictEqual(def.typeName, 'timeline');
    assert.strictEqual(def.datasourceBehavior, 1);
    var cfg = def.getDefaultConfig();
    assert.strictEqual(cfg.DataShape, 'TimeSeries');
    assert.strictEqual(cfg.FormatType, null);
    assert.ok(cfg.FormatOptions && cfg.FormatOptions.TextSize);
    assert.strictEqual(cfg.DataQueryMode, 'ModePlotValues');
    // by convention all config property names start with an upper-case letter
    Object.keys(cfg).forEach(function (k) { assert.ok(/^[A-Z]/.test(k), k); });
    assert.strictEqual(typeof def.visObjectType, 'function');
    assert.strictEqual(typeof def.visObjectType.prototype.init, 'function');
});

test('boolean-style states map to rule colours (case-insensitive)', function () {
    var st = settings({});
    var segs = build([ev(0, 'true'), ev(30, 'FALSE'), ev(45, 'True')], 0, 60, st);
    assert.strictEqual(segs.length, 3);
    assert.deepStrictEqual(plain(segs.map(function (s) { return s.color; })), ['#2e9e44', '#d03b3b', '#2e9e44']);
    assert.strictEqual(segs[0].end - segs[0].start, 30 * 60000);
});

test('JS booleans and numeric strings match equals rules', function () {
    var st = settings({ Rules: [{ Type: 'equals', Value: '1', Color: '#111111' }, { Type: 'equals', Value: 'true', Color: '#222222' }] });
    var segs = build([ev(0, '1.0'), ev(10, true)], 0, 20, st);
    assert.strictEqual(segs[0].color, '#111111');
    assert.strictEqual(segs[1].color, '#222222');
});

test('digital state objects match by name or number; system states are bad', function () {
    var st = settings({ Rules: [{ Type: 'equals', Value: 'Run', Color: '#00aa00' }] });
    var segs = build([ev(0, { Name: 'Run', Value: 1, IsSystem: false }), ev(10, { Name: 'Weird', Value: 99, IsSystem: true }), ev(20, { Name: 'Stop', Value: 0, IsSystem: false })], 0, 30, st);
    assert.deepStrictEqual(plain(segs.map(function (s) { return s.kind; })), ['rule', 'bad', 'unmapped']);
});

test('numeric ranges: min inclusive, max exclusive, open ended', function () {
    var st = settings({ Rules: [
        { Type: 'range', Min: null, Max: 10, Color: '#0000ff' },
        { Type: 'range', Min: 10, Max: 20, Color: '#00ff00' },
        { Type: 'range', Min: 20, Max: null, Color: '#ff0000' }] });
    var segs = build([ev(0, 9.99), ev(5, '10'), ev(10, 19.9), ev(15, 20), ev(20, -50)], 0, 25, st);
    assert.deepStrictEqual(plain(segs.map(function (s) { return s.color; })),
        ['#0000ff', '#00ff00', '#00ff00', '#ff0000', '#0000ff']);
});

test('first matching rule wins', function () {
    var st = settings({ Rules: [{ Type: 'range', Min: 0, Max: 100, Color: '#aaaaaa' }, { Type: 'range', Min: 0, Max: 50, Color: '#bbbbbb' }] });
    assert.strictEqual(build([ev(0, 5)], 0, 10, st)[0].color, '#aaaaaa');
});

test('last value before the range carries in and holds to the next event', function () {
    var st = settings({});
    var segs = build([ev(-30, 'True'), ev(-10, 'False'), ev(20, 'True')], 0, 60, st);
    assert.strictEqual(segs.length, 2);
    assert.strictEqual(segs[0].color, '#d03b3b');
    assert.strictEqual(segs[0].end - segs[0].start, 20 * 60000);
    assert.strictEqual(segs[1].color, '#2e9e44');
    assert.strictEqual(segs[1].end, T0 + 60 * 60000);
});

test('a single carried-in value fills the whole range', function () {
    var st = settings({});
    var segs = build([ev(-100, 'False')], 0, 60, st);
    assert.strictEqual(segs.length, 1);
    assert.strictEqual(segs[0].start, T0);
    assert.strictEqual(segs[0].end, T0 + 3600000);
});

test('event exactly at range start counts as the carry-in', function () {
    var st = settings({});
    var segs = build([ev(0, 'True'), ev(30, 'False')], 0, 60, st);
    assert.strictEqual(segs.length, 2);
    assert.strictEqual(segs[0].start, T0);
});

test('leading gap is "No data" unless backfill is enabled', function () {
    var values = [ev(20, 'True')];
    var segs = build(values, 0, 60, settings({}));
    assert.strictEqual(segs[0].kind, 'nodata');
    assert.strictEqual(segs[0].color, '#7f7f7f');
    assert.strictEqual(segs[0].end - segs[0].start, 20 * 60000);
    var back = build(values, 0, 60, settings({ BackfillFirstValue: true }));
    assert.strictEqual(back.length, 1);
    assert.strictEqual(back[0].color, '#2e9e44');
    assert.strictEqual(back[0].start, T0);
});

test('no events gives one bad-data block across the range', function () {
    var segs = build([], 0, 60, settings({}));
    assert.strictEqual(segs.length, 1);
    assert.strictEqual(segs[0].kind, 'nodata');
    var bad = build([], 0, 60, settings({}), true);
    assert.strictEqual(bad[0].kind, 'bad');
});

test('bad data: IsGood false, system state names, empty values, questionable opt-in', function () {
    var st = settings({});
    var segs = build([ev(0, 'True', { IsGood: false }), ev(10, 'I/O Timeout'), ev(20, ''), ev(30, 'True', { Questionable: true })], 0, 40, st);
    assert.deepStrictEqual(plain(segs.map(function (s) { return s.kind; })), ['bad', 'bad', 'bad', 'rule']);
    assert.strictEqual(segs[2].end - segs[0].start, 30 * 60000);
    var st2 = settings({ QuestionableAsBad: true });
    var segs2 = build([ev(0, 'True', { Questionable: true })], 0, 10, st2);
    assert.strictEqual(segs2[0].kind, 'bad');
});

test('a user rule can claim a state name that would otherwise be bad data', function () {
    var st = settings({ Rules: [{ Type: 'equals', Value: 'Shutdown', Color: '#123456' }] });
    assert.strictEqual(build([ev(0, 'Shutdown')], 0, 10, st)[0].color, '#123456');
});

test('unmapped values use the unmapped colour', function () {
    var segs = build([ev(0, 'Banana')], 0, 10, settings({}));
    assert.strictEqual(segs[0].kind, 'unmapped');
    assert.strictEqual(segs[0].color, '#4f6d8f');
    assert.strictEqual(segs[0].text, 'Banana');
});

test('repeated identical values merge; events outside the range are clipped', function () {
    var st = settings({});
    var segs = build([ev(0, 'True'), ev(10, 'True'), ev(20, 'True'), ev(90, 'False')], 0, 60, st);
    assert.strictEqual(segs.length, 1);
    assert.strictEqual(segs[0].end, T0 + 3600000);
});

test('unsorted input and unparseable times are tolerated', function () {
    var st = settings({});
    var segs = build([ev(30, 'False'), { Time: 'garbage', Value: 'True' }, ev(0, 'True')], 0, 60, st);
    assert.strictEqual(segs.length, 2);
    assert.strictEqual(segs[0].color, '#2e9e44');
});

test('segments tile the range with no gaps or overlaps', function () {
    var st = settings({});
    var vals = [ev(-5, 'True'), ev(7, 'False'), ev(12, 'Banana'), ev(30, 'True', { IsGood: false }), ev(41, 'True')];
    var segs = build(vals, 0, 60, st);
    assert.strictEqual(segs[0].start, T0);
    assert.strictEqual(segs[segs.length - 1].end, T0 + 3600000);
    for (var i = 1; i < segs.length; i++) { assert.strictEqual(segs[i].start, segs[i - 1].end); }
});

test('range comes from the payload when valid, otherwise from the events', function () {
    var events = core.prepareEvents([ev(5, 'True'), ev(25, 'False')], settings({}));
    var r = core.findRange({ StartTime: iso(0), EndTime: iso(60) }, null, events);
    assert.strictEqual(r.source, 'payload');
    assert.strictEqual(r.end - r.start, 3600000);
    var r2 = core.findRange({}, { StartTime: 'not a date' }, events);
    assert.strictEqual(r2.source, 'events');
    assert.strictEqual(r2.start, T0 + 5 * 60000);
});

test('axis ticks are evenly spaced, in range, and sensibly labelled', function () {
    var t = core.niceTicks(T0, T0 + 24 * 3600000, 8, true);
    assert.ok(t.ticks.length >= 2 && t.ticks.length <= 8, 'tick count ' + t.ticks.length);
    t.ticks.forEach(function (x, i) {
        assert.ok(x >= T0 && x <= T0 + 24 * 3600000);
        if (i) { assert.strictEqual(x - t.ticks[i - 1], t.step); }
    });
    assert.strictEqual(core.tickLabel(Date.UTC(2026, 0, 2, 0, 0), 6 * 3600000, true, 86400000), '2 Jan');
    assert.strictEqual(core.tickLabel(Date.UTC(2026, 0, 1, 6, 0), 6 * 3600000, true, 86400000), '06:00');
    var days = core.niceTicks(T0, T0 + 30 * 86400000, 6, true);
    assert.ok(days.step >= 86400000 && days.ticks.length >= 2);
    var zoomed = core.niceTicks(T0, T0 + 2000, 6, true);
    assert.ok(zoomed.step < 1000, 'sub-second ticks when zoomed far in');
});

test('formatting helpers', function () {
    assert.strictEqual(core.fmtDuration(500), '500 ms');
    assert.strictEqual(core.fmtDuration(3661000), '1h 1m 1s');
    assert.strictEqual(core.fmtDuration(90061000), '1d 1h 1m 1s');
    assert.strictEqual(core.fmtDateTime(Date.UTC(2026, 11, 2, 9, 5, 7), true), '02 Dec 2026 09:05:07 UTC');
    assert.strictEqual(core.contrastText('#ffffff'), '#111111');
    assert.strictEqual(core.contrastText('#101010'), '#ffffff');
    assert.strictEqual(core.ruleLabel({ Type: 'range', Min: 10, Max: null }), '\u2265 10');
});

console.log('\n' + passed + ' core tests passed' + (process.exitCode ? ' (with failures)' : ''));

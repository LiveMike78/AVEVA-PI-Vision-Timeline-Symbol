'use strict';
// Drives the real symbol through jsdom: init, data updates, config changes, zoom, cursor, destroy.
var assert = require('assert');
var JSDOM = require('jsdom').JSDOM;
var load = require('./load');

var dom = new JSDOM('<!doctype html><body><div id="host"><div class="sym-timeline-root"></div></div></body>', { pretendToBeVisual: true, runScripts: 'outside-only' });
var win = dom.window;
var captured = {};
win.PIVisualization = load.makePV(captured);
win.eval(load.source());
var def = captured.def;

var passed = 0;
function test(name, fn) {
    try { fn(); passed++; console.log('ok - ' + name); }
    catch (e) { console.error('FAIL - ' + name + '\n  ' + (e.stack || e.message)); process.exitCode = 1; }
}

var T0 = Date.UTC(2026, 0, 1, 0, 0, 0);
function iso(min) { return new Date(T0 + min * 60000).toISOString(); }
function payload(values, extra) {
    var item = { Label: 'Pump 1 Running', Path: 'pi:\\\\srv\\pump1', Values: values };
    var k;
    for (k in extra) { item[k] = extra[k]; }
    return { StartTime: iso(0), EndTime: iso(60), Data: [item] };
}

var scope = { config: def.getDefaultConfig() };
scope.config.Width = 600;
scope.config.Height = 80;
var host = win.document.getElementById('host');
var vis = new def.visObjectType();
vis.init(scope, [host]);

var svg = host.querySelector('svg');
function blocks() { return svg.querySelectorAll('g[shape-rendering="crispEdges"] rect'); }
function colors() { return Array.prototype.map.call(blocks(), function (r) { return r.getAttribute('fill'); }); }

test('init attaches callbacks and renders an empty frame', function () {
    assert.strictEqual(typeof vis.onDataUpdate, 'function');
    assert.strictEqual(typeof vis.onConfigChange, 'function');
    assert.strictEqual(typeof vis.onResize, 'function');
    assert.strictEqual(typeof vis.onDestroy, 'function');
    assert.ok(svg, 'svg created');
    assert.strictEqual(svg.getAttribute('viewBox'), '0 0 600 80');
});

test('boolean data renders green/red blocks in order', function () {
    vis.onDataUpdate(payload([
        { Time: iso(-20), Value: 'True' },
        { Time: iso(15), Value: 'False' },
        { Time: iso(40), Value: 'True' }]));
    assert.deepStrictEqual(colors(), ['#2e9e44', '#d03b3b', '#2e9e44']);
    var rs = blocks();
    // 60 minute range over 588px of plot => 9.8px per minute: True 0-15, False 15-40, True 40-60
    assert.ok(Math.abs(Number(rs[0].getAttribute('width')) - 147) < 0.01);
    assert.ok(Math.abs(Number(rs[1].getAttribute('width')) - 245) < 0.01);
    assert.ok(Math.abs(Number(rs[2].getAttribute('width')) - 196) < 0.01);
});

test('axis labels are drawn', function () {
    assert.ok(svg.querySelectorAll('text').length >= 3);
});

test('bad data uses the bad data colour', function () {
    vis.onDataUpdate(payload([
        { Time: iso(0), Value: 'True' },
        { Time: iso(30), Value: 'Bad Input' }]));
    assert.deepStrictEqual(colors(), ['#2e9e44', '#7f7f7f']);
    vis.onDataUpdate(payload([], { IsGood: false, ErrorDescription: 'no access' }));
    assert.deepStrictEqual(colors(), ['#7f7f7f']);
});

test('config change (rule colour) re-renders from the stored data', function () {
    vis.onDataUpdate(payload([{ Time: iso(0), Value: 'True' }]));
    var oldCfg = JSON.parse(JSON.stringify(scope.config));
    scope.config.Rules[0].Color = '#00ffff';
    vis.onConfigChange(scope.config, oldCfg);
    assert.deepStrictEqual(colors(), ['#00ffff']);
    scope.config.Rules[0].Color = '#2e9e44';
    vis.onConfigChange(scope.config, JSON.parse(JSON.stringify(scope.config)));
});

test('legend, gridlines and block labels are opt-in', function () {
    vis.onDataUpdate(payload([{ Time: iso(0), Value: 'True' }, { Time: iso(30), Value: 'False' }]));
    var plainTexts = svg.querySelectorAll('text').length;
    var oldCfg = JSON.parse(JSON.stringify(scope.config));
    scope.config.ShowLegend = true;
    scope.config.ShowBlockLabels = true;
    scope.config.ShowGridlines = true;
    vis.onConfigChange(scope.config, oldCfg);
    assert.ok(svg.querySelectorAll('text').length > plainTexts + 2, 'legend entries and block labels add text');
    var texts = Array.prototype.map.call(svg.querySelectorAll('text'), function (t) { return t.textContent; });
    assert.ok(texts.indexOf('True') >= 0 && texts.indexOf('False') >= 0 && texts.indexOf('Bad data') >= 0);
    scope.config.ShowLegend = false;
    scope.config.ShowBlockLabels = false;
    scope.config.ShowGridlines = false;
    vis.onConfigChange(scope.config, JSON.parse(JSON.stringify(scope.config)));
});

test('numeric range rules colour numeric data', function () {
    var cfg = scope.config;
    var old = JSON.parse(JSON.stringify(cfg));
    cfg.Rules = [
        { Type: 'range', Min: null, Max: 50, Color: '#0000ff', Label: 'Low' },
        { Type: 'range', Min: 50, Max: null, Color: '#ff0000', Label: 'High' }];
    vis.onConfigChange(cfg, old);
    vis.onDataUpdate(payload([{ Time: iso(0), Value: '12.5' }, { Time: iso(30), Value: '80' }]));
    assert.deepStrictEqual(colors(), ['#0000ff', '#ff0000']);
});

test('resize re-renders at the new size', function () {
    vis.onResize(300, 50);
    assert.strictEqual(svg.getAttribute('viewBox'), '0 0 300 50');
    vis.onResize(600, 80);
});

test('hover shows the cursor and a tooltip; pointer leave hides them', function () {
    var cfg = scope.config;
    var old = JSON.parse(JSON.stringify(cfg));
    cfg.Rules = [{ Type: 'equals', Value: 'True', Color: '#2e9e44', Label: 'Running' }, { Type: 'equals', Value: 'False', Color: '#d03b3b', Label: 'Stopped' }];
    vis.onConfigChange(cfg, old);
    vis.onDataUpdate(payload([{ Time: iso(0), Value: 'True' }, { Time: iso(30), Value: 'False' }]));
    var tip = win.document.querySelector('.sym-timeline-tooltip');
    assert.ok(tip, 'tooltip element exists on body');
    var x = 6 + 588 * 0.75; // 45 minutes => in the "False" block
    svg.dispatchEvent(new win.MouseEvent('pointermove', { clientX: x, clientY: 20, bubbles: true }));
    assert.strictEqual(tip.style.display, 'block');
    assert.ok(tip.textContent.indexOf('Pump 1 Running') >= 0);
    assert.ok(tip.textContent.indexOf('Stopped') >= 0);
    assert.ok(tip.textContent.indexOf('Duration: 30m') >= 0, tip.textContent);
    svg.dispatchEvent(new win.MouseEvent('pointerleave', { bubbles: true }));
    assert.strictEqual(tip.style.display, 'none');
});

test('click pins the cursor, second click unpins', function () {
    var tip = win.document.querySelector('.sym-timeline-tooltip');
    var x = 6 + 588 * 0.25;
    svg.dispatchEvent(new win.MouseEvent('pointerdown', { clientX: x, clientY: 20, button: 0, bubbles: true }));
    svg.dispatchEvent(new win.MouseEvent('pointerup', { clientX: x, clientY: 20, bubbles: true }));
    assert.ok(tip.textContent.indexOf('pinned') >= 0, tip.textContent);
    svg.dispatchEvent(new win.MouseEvent('pointerleave', { bubbles: true }));
    assert.strictEqual(tip.style.display, 'block', 'pinned tooltip survives pointer leave');
    svg.dispatchEvent(new win.MouseEvent('pointerdown', { clientX: x, clientY: 20, button: 0, bubbles: true }));
    svg.dispatchEvent(new win.MouseEvent('pointerup', { clientX: x, clientY: 20, bubbles: true }));
    svg.dispatchEvent(new win.MouseEvent('pointerleave', { bubbles: true }));
    assert.strictEqual(tip.style.display, 'none');
});

test('drag selects a zoom range; reset restores the full range', function () {
    var reset = host.querySelector('.sym-timeline-reset');
    assert.strictEqual(reset.style.display, 'none');
    var xa = 6 + 588 * 0.5; // 30 min
    var xb = 6 + 588 * 1.0; // 60 min
    svg.dispatchEvent(new win.MouseEvent('pointerdown', { clientX: xa, clientY: 20, button: 0, bubbles: true }));
    svg.dispatchEvent(new win.MouseEvent('pointermove', { clientX: xb, clientY: 20, bubbles: true }));
    svg.dispatchEvent(new win.MouseEvent('pointerup', { clientX: xb, clientY: 20, bubbles: true }));
    assert.strictEqual(reset.style.display, 'block');
    // now only the "False" block (30..60) should be visible and fill the plot width
    var rs = blocks();
    assert.strictEqual(rs.length, 1);
    assert.ok(Math.abs(Number(rs[0].getAttribute('width')) - 588) < 0.5);
    reset.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
    assert.strictEqual(reset.style.display, 'none');
    assert.strictEqual(blocks().length, 2);
});

test('wheel zooms in and out; zoom can be disabled', function () {
    var ev = new win.Event('wheel', { bubbles: true, cancelable: true });
    ev.clientX = 300; ev.clientY = 20; ev.deltaY = -100;
    svg.dispatchEvent(ev);
    assert.strictEqual(host.querySelector('.sym-timeline-reset').style.display, 'block');
    host.querySelector('.sym-timeline-reset').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
    var old = JSON.parse(JSON.stringify(scope.config));
    scope.config.EnableZoom = false;
    vis.onConfigChange(scope.config, old);
    var ev2 = new win.Event('wheel', { bubbles: true, cancelable: true });
    ev2.clientX = 300; ev2.clientY = 20; ev2.deltaY = -100;
    svg.dispatchEvent(ev2);
    assert.strictEqual(host.querySelector('.sym-timeline-reset').style.display, 'none');
    scope.config.EnableZoom = true;
    vis.onConfigChange(scope.config, JSON.parse(JSON.stringify(scope.config)));
});

test('debug logging only fires when enabled', function () {
    var logs = [];
    win.console.log = function () { logs.push(arguments); };
    vis.onDataUpdate(payload([{ Time: iso(0), Value: 'True' }]));
    assert.strictEqual(logs.length, 0);
    var old = JSON.parse(JSON.stringify(scope.config));
    scope.config.DebugLog = true;
    vis.onConfigChange(scope.config, old);
    vis.onDataUpdate(payload([{ Time: iso(0), Value: 'True' }]));
    assert.strictEqual(logs.length, 1);
});

test('payload without StartTime/EndTime falls back to the event span', function () {
    var p = payload([{ Time: iso(0), Value: 'True' }, { Time: iso(10), Value: 'False' }, { Time: iso(20), Value: 'True' }]);
    delete p.StartTime; delete p.EndTime;
    vis.onDataUpdate(p);
    assert.deepStrictEqual(colors(), ['#2e9e44', '#d03b3b']);
});

test('malformed payloads do not throw', function () {
    vis.onDataUpdate(null);
    vis.onDataUpdate({});
    vis.onDataUpdate({ Data: [] });
    vis.onDataUpdate({ Data: [{ Values: [null, { Time: 'x' }, { Value: 1 }] }] });
});

test('destroy removes the tooltip element', function () {
    vis.onDestroy();
    assert.strictEqual(win.document.querySelector('.sym-timeline-tooltip'), null);
});

console.log('\n' + passed + ' DOM tests passed' + (process.exitCode ? ' (with failures)' : ''));

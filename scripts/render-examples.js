'use strict';
// Developer tool: renders example timelines with the real symbol code (via jsdom) and writes
// docs/images/examples.svg. Convert to PNG with any SVG tool, e.g.
//   python -c "import cairosvg; cairosvg.svg2png(url='docs/images/examples.svg', write_to='docs/images/examples.png')"
var fs = require('fs');
var path = require('path');
var JSDOM = require('jsdom').JSDOM;
var load = require('../test/load');

var T0 = Date.UTC(2026, 11, 1, 0, 0, 0);
function iso(min) { return new Date(T0 + min * 60000).toISOString(); }

function renderOne(title, cfgPatch, values, width, height) {
    var dom = new JSDOM('<!doctype html><body><div class="sym-timeline-root"></div></body>', { runScripts: 'outside-only' });
    var win = dom.window;
    var cap = {};
    win.PIVisualization = load.makePV(cap);
    win.eval(load.source());
    var def = cap.def;
    var cfg = def.getDefaultConfig();
    var k;
    for (k in cfgPatch) { cfg[k] = cfgPatch[k]; }
    cfg.Width = width; cfg.Height = height;
    cfg.FormatOptions.TextColor = '#e8e8e8';
    var vis = new def.visObjectType();
    var scope = { config: cfg };
    vis.init(scope, [win.document.body]);
    vis.onDataUpdate({ StartTime: iso(0), EndTime: iso(24 * 60), Data: [{ Label: title, Values: values }] });
    var svg = win.document.querySelector('svg');
    return svg.outerHTML.replace(/currentColor/g, '#e8e8e8').replace(/<svg /, '<svg xmlns="http://www.w3.org/2000/svg" ');
}

var pump = [
    { Time: iso(-60), Value: 'True' }, { Time: iso(95), Value: 'False' }, { Time: iso(190), Value: 'True' },
    { Time: iso(420), Value: 'Bad Input' }, { Time: iso(450), Value: 'True' }, { Time: iso(780), Value: 'False' },
    { Time: iso(840), Value: 'True' }, { Time: iso(1210), Value: 'False' }, { Time: iso(1300), Value: 'True' }];
var modes = [
    { Time: iso(-30), Value: 'Idle' }, { Time: iso(120), Value: 'Heating' }, { Time: iso(300), Value: 'Hold' },
    { Time: iso(610), Value: 'Cooling' }, { Time: iso(900), Value: 'Idle' }, { Time: iso(1100), Value: 'Heating' }];
var temp = [
    { Time: iso(-10), Value: '18' }, { Time: iso(100), Value: '47' }, { Time: iso(250), Value: '86' },
    { Time: iso(520), Value: '121' }, { Time: iso(700), Value: '64' }, { Time: iso(1000), Value: '22' }];

var scenes = [
    ['Pump 1 Running (boolean)', {
        Rules: [{ Type: 'equals', Value: 'True', Color: '#2e9e44', Label: 'Running' }, { Type: 'equals', Value: 'False', Color: '#d03b3b', Label: 'Stopped' }],
        ShowLegend: true, ShowGridlines: true
    }, pump, 760, 96],
    ['Reactor mode (digital states, block labels)', {
        Rules: [{ Type: 'equals', Value: 'Idle', Color: '#5b6573', Label: 'Idle' }, { Type: 'equals', Value: 'Heating', Color: '#e0702f', Label: 'Heating' },
            { Type: 'equals', Value: 'Hold', Color: '#e0c030', Label: 'Hold' }, { Type: 'equals', Value: 'Cooling', Color: '#3b82d0', Label: 'Cooling' }],
        ShowBlockLabels: true
    }, modes, 760, 70],
    ['Reactor temperature (gradient, 0 - 120)', {
        ColorMode: 'gradient', GradientLowColor: '#2f6fdb', GradientHighColor: '#e0332b', GradientMin: 0, GradientMax: 120,
        ShowLegend: true
    }, [{ Time: iso(-60), Value: '18' }, { Time: iso(100), Value: '47' }, { Time: iso(250), Value: '86' }, { Time: iso(380), Value: '121' },
        { Time: iso(520), Value: '118' }, { Time: iso(700), Value: '64' }, { Time: iso(1000), Value: '22' }], 760, 96],
    ['Temperature bands (numeric ranges)', {
        Rules: [{ Type: 'range', Min: null, Max: 40, Color: '#3b82d0', Label: '< 40' }, { Type: 'range', Min: 40, Max: 100, Color: '#2e9e44', Label: '40 - 100' },
            { Type: 'range', Min: 100, Max: null, Color: '#d03b3b', Label: '\u2265 100' }],
        ShowLegend: true
    }, temp, 760, 96]
];

var y = 12;
var parts = [];
scenes.forEach(function (s) {
    parts.push('<text x="20" y="' + (y + 12) + '" font-size="13" fill="#9aa3ad" font-family="Arial, sans-serif">' + s[0] + '</text>');
    y += 20;
    parts.push('<g transform="translate(14,' + y + ')" font-family="Arial, sans-serif">' + renderOne(s[0], s[1], s[2], s[3], s[4]).replace(/<svg /, '<svg x="0" y="0" ') + '</g>');
    y += s[4] + 18;
});
var out = '<svg xmlns="http://www.w3.org/2000/svg" width="790" height="' + y + '" viewBox="0 0 790 ' + y + '">' +
    '<rect width="790" height="' + y + '" fill="#1b1f24"/>' + parts.join('') + '</svg>';
var target = path.join(__dirname, '..', 'docs', 'images', 'examples.svg');
fs.writeFileSync(target, out);
console.log('wrote ' + target);

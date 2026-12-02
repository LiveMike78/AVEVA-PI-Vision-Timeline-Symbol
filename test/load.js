'use strict';
// Loads src/ext/sym-timeline.js against a minimal stand-in for window.PIVisualization
// and returns the registered symbol definition.
var fs = require('fs');
var path = require('path');

var FILE = path.join(__dirname, '..', 'src', 'ext', 'sym-timeline.js');

function makePV(captured) {
    return {
        deriveVisualizationFromBase: function () { },
        symbolCatalog: { register: function (def) { captured.def = def; } },
        Extensibility: {
            Enums: {
                DatasourceBehaviors: { None: 0, Single: 1, Multiple: 2 },
                DataQueryMode: { ModeEvents: 'ModeEvents', ModePlotValues: 'ModePlotValues', ModeMarkers: 'ModeMarkers' }
            }
        }
    };
}

module.exports = { FILE: FILE, makePV: makePV, source: function () { return fs.readFileSync(FILE, 'utf8'); } };

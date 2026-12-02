'use strict';
// PI Vision's JavaScript minifier can mishandle newer syntax, so the symbol must stay ES5.
var acorn = require('acorn');
var load = require('./load');
try {
    acorn.parse(load.source(), { ecmaVersion: 5 });
    console.log('ok - sym-timeline.js parses as ES5');
} catch (e) {
    console.error('FAIL - not valid ES5: ' + e.message);
    process.exit(1);
}

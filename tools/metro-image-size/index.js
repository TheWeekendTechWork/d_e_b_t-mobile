// Metro 0.81 uses the old synchronous API for both file names and buffers.
const {readFileSync} = require('node:fs');
const {imageSize} = require('image-size-modern');
module.exports = input => imageSize(typeof input === 'string' ? readFileSync(input) : input);

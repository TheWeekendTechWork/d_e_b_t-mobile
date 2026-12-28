const assert = require('node:assert/strict');
const fs = require('node:fs');
const size = require(require.resolve('image-size', {paths: [require.resolve('metro')]}));
const file = 'android/app/src/main/res/mipmap-mdpi/ic_launcher.png';
assert.equal(size(file).width, 48);
assert.deepEqual(size(file), size(fs.readFileSync(file)));

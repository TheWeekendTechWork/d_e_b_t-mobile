const assert = require('node:assert/strict');
const fs = require('node:fs');
const size = require(require.resolve('image-size', {paths: [require.resolve('metro')]}));
const file = 'android/app/src/main/res/mipmap-mdpi/ic_launcher.png';
assert.equal(size(file).width, 48);
assert.deepEqual(size(file), size(fs.readFileSync(file)));

// Native startup fails before the first screen if these versions differ.
const renderer = fs.readFileSync(
  require.resolve('react-native/Libraries/Renderer/implementations/ReactNativeRenderer-prod.js'),
  'utf8',
);
const expected = renderer.match(/"([^"]+)" !== isomorphicReactPackageVersion/);
assert.ok(expected, 'Review the renderer version check after upgrading React Native');
assert.equal(require('react/package.json').version, expected[1]);
assert.equal(require('react-test-renderer/package.json').version, expected[1]);

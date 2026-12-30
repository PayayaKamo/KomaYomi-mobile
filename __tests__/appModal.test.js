const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const plist = readFileSync(join(__dirname, '../ios/KomaYomiMobile/Info.plist'), 'utf8');
const names = {
  portrait: 'Portrait',
  'portrait-upside-down': 'PortraitUpsideDown',
  'landscape-left': 'LandscapeLeft',
  'landscape-right': 'LandscapeRight',
};

jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: 'SafeAreaProvider' }));

test.each([
  ['iPhone', false, ['portrait', 'landscape-left', 'landscape-right']],
  ['iPad', true, ['portrait', 'landscape-left', 'landscape-right', 'portrait-upside-down']],
])('%s allows the same orientations in the app and in its modals', (_, isPad, allowed) => {
  const key = 'UISupportedInterfaceOrientations' + (isPad ? '~ipad' : '');
  const array = plist.split(`<key>${key}</key>`)[1].split('</array>')[0];
  const native = Array.from(array.matchAll(/<string>UIInterfaceOrientation(\w+)<\/string>/g), m => m[1]);
  expect(native.sort()).toEqual(allowed.map(value => names[value]).sort());

  jest.isolateModules(() => {
    jest.doMock('react-native', () => ({
      Modal: 'Modal', Platform: { OS: 'ios', isPad }, useWindowDimensions: () => ({ scale: 2 }),
    }));
    const { AppModal } = require('../src/components/AppModal');
    const onRequestClose = jest.fn();
    const modal = AppModal({ visible: true, transparent: true, onRequestClose });
    expect(modal.props).toMatchObject({ visible: true, transparent: true, onRequestClose });
    expect([...modal.props.supportedOrientations].sort()).toEqual([...allowed].sort());
  });
});

test('Android refreshes native modal bounds on density changes, but keeps the modal on rotation', () => {
  const manifest = readFileSync(join(__dirname, '../android/app/src/main/AndroidManifest.xml'), 'utf8');
  const changes = manifest.match(/android:configChanges="([^"]+)"/)[1].split('|');
  expect(changes).toEqual(expect.arrayContaining(['density', 'orientation', 'screenSize']));
  jest.isolateModules(() => {
    let metrics = { width: 800, height: 1200, scale: 2 };
    jest.doMock('react-native', () => ({
      Modal: 'Modal', Platform: { OS: 'android' }, useWindowDimensions: () => metrics,
    }));
    const { AppModal } = require('../src/components/AppModal');
    const key = AppModal({ visible: true }).key;
    metrics = { width: 1200, height: 800, scale: 2 };
    expect(AppModal({ visible: true }).key).toBe(key);
    metrics = { width: 960, height: 640, scale: 2.5 };
    expect(AppModal({ visible: true }).key).not.toBe(key);
  });
});

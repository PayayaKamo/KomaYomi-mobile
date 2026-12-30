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
    jest.doMock('react-native', () => ({ Modal: 'Modal', Platform: { OS: 'ios', isPad } }));
    const { AppModal } = require('../src/components/AppModal');
    const onRequestClose = jest.fn();
    const modal = AppModal({ visible: true, transparent: true, onRequestClose });
    expect(modal.props).toMatchObject({ visible: true, transparent: true, onRequestClose });
    expect([...modal.props.supportedOrientations].sort()).toEqual([...allowed].sort());
  });
});

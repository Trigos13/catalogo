import test from 'node:test';
import assert from 'node:assert/strict';
import { areaFromCdd } from './catalog';

test('área pela CDD da chamada', () => {
  assert.equal(areaFromCdd('869 C314m', 'BR'), 'Literatura brasileira');
  assert.equal(areaFromCdd('869.8991 P475m', 'PT'), 'Literatura portuguesa');
  assert.equal(areaFromCdd('869 X1', ''), 'Literatura em língua portuguesa');
  assert.equal(areaFromCdd('869 X1'), 'Literatura em língua portuguesa');
  assert.equal(areaFromCdd('B869.3 A848d'), 'Literatura brasileira');
  assert.equal(areaFromCdd('J810 B789da'), 'Literatura norte-americana (infantojuvenil)');
  assert.equal(areaFromCdd('981 S586h'), 'História e geografia');
  assert.equal(areaFromCdd('Geral'), null);
  assert.equal(areaFromCdd(''), null);
});

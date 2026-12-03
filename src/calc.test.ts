import assert from 'node:assert/strict';
import test from 'node:test';
import { initialCalc, pressCalc } from './calc.ts';

function tap(keys: string) {
  return [...keys].reduce((state, key) => pressCalc(state, key), initialCalc());
}

test('sums, multiplies and rejects dividing by zero', () => {
  assert.equal(tap('12+7=').display, '19');
  assert.equal(tap('8×3=').display, '24');
  assert.equal(tap('9÷0=').display, 'Error');
  assert.equal(pressCalc(tap('9÷0='), '4').display, '4');
});

test('chains operations and keeps a single decimal point', () => {
  assert.equal(tap('2×3+1=').display, '7');
  assert.equal(tap('1.5+2.5=').display, '4');
  assert.equal(tap('1..2').display, '1.2');
  assert.equal(pressCalc(tap('123'), '⌫').display, '12');
  assert.equal(pressCalc(tap('123'), 'C').display, '0');
});

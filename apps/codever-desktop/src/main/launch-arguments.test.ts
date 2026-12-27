import { expect, it } from 'vitest';
import { findSwitches } from './launch-arguments';

it('accepts a normal start', () => {
  expect(findSwitches(['/Applications/Codever Vault'])).toEqual([]);
});

it.each(['--remote-debugging-port=0', '--inspect', '-r', '--unknown'])(
  'finds %s',
  (argument) => {
    expect(findSwitches(['/app', 'file', argument])).toEqual([argument]);
  }
);

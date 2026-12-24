const { applyFailures, DAY_MS } = require('./link-failures');

const day = (number) => new Date(Date.UTC(2026, 0, 1) + number * DAY_MS);

const run = (...checks) =>
  checks.reduce(
    ({ failures }, [number, result]) =>
      applyFailures(result, failures, day(number)),
    { failures: [] }
  );

test('failures on days 1, 8 and 15 make a link dead', () => {
  expect(run([1, 'suspect'], [8, 'suspect']).result).toBe('suspect');
  expect(run([1, 'suspect'], [8, 'suspect'], [15, 'suspect']).result).toBe(
    'dead'
  );
});

test('two failures are not enough, however far apart', () => {
  expect(run([1, 'suspect'], [40, 'suspect']).result).toBe('suspect');
});

test('failures within one day count once', () => {
  const { result, failures } = run(
    [1, 'suspect'],
    [1.2, 'suspect'],
    [1.9, 'suspect'],
    [15, 'suspect']
  );
  expect(result).toBe('suspect');
  expect(failures).toHaveLength(2);
});

test.each([
  'works',
  'moved-same-address',
  'moved-different-address',
  'internal',
])('%s starts over', (result) => {
  const checks = [[1, 'suspect'], [8, 'suspect'], [9, result]];
  expect(run(...checks)).toEqual({ result, failures: [] });
  expect(run(...checks, [15, 'suspect']).result).toBe('suspect');
});

test('"can\'t tell" neither counts nor starts over', () => {
  expect(run([1, 'suspect'], [8, 'cant-tell'], [15, 'suspect']).result).toBe(
    'suspect'
  );
  expect(
    run([1, 'suspect'], [8, 'suspect'], [10, 'cant-tell'], [15, 'suspect'])
      .result
  ).toBe('dead');
});

test('a dead link stays dead until a check finds it working', () => {
  const dead = [[1, 'suspect'], [8, 'suspect'], [15, 'suspect']];
  expect(run(...dead, [16, 'cant-tell']).result).toBe('dead');
  expect(run(...dead, [16, 'works']).result).toBe('works');
});

test('keeps the first failure when there are many', () => {
  const checks = Array.from({ length: 30 }, (_, i) => [i + 1, 'suspect']);
  const { failures } = run(...checks);
  expect(failures).toHaveLength(10);
  expect(failures[0]).toEqual(day(1));
  expect(failures[9]).toEqual(day(30));
});

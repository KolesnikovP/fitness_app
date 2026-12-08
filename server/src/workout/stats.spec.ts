import { estimated1RM } from './stats';

describe('estimated1RM', () => {
  test('is the weight itself for a 1-rep Set', () => {
    expect(estimated1RM(100, 1)).toBe(100);
  });

  test("follows Epley's formula for more reps", () => {
    expect(estimated1RM(60, 30)).toBe(120);
    expect(estimated1RM(90, 10)).toBe(120);
  });
});

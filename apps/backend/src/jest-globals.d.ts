// Minimal ambient declarations so `tsc --noEmit` passes without installing @types/jest.
declare function describe(name: string, fn: () => void): void;
declare function it(name: string, fn: () => any): void;
declare function beforeEach(fn: () => any): void;
declare function afterAll(fn: () => any): void;
declare const expect: {
  (actual: any): any;
  objectContaining: (obj: any) => any;
  stringMatching: (pattern: string | RegExp) => any;
};
declare const jest: {
  fn: (impl?: (...args: any[]) => any) => any;
  useFakeTimers: () => any;
  useRealTimers: () => any;
  advanceTimersByTime: (ms: number) => any;
  getTimerCount: () => number;
};

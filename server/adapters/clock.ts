import "server-only";

/** Source of "now". Always returns a UTC instant. Inject it; never call `new Date()` in services. */
export interface Clock {
  now(): Date;
}

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

/** Test clock: frozen until moved with `set` or `advance`. */
export class FakeClock implements Clock {
  private current: number;

  constructor(start: Date | string = "2026-01-15T04:30:00.000Z") {
    this.current = new Date(start).getTime();
  }

  now(): Date {
    return new Date(this.current);
  }

  set(instant: Date | string): void {
    this.current = new Date(instant).getTime();
  }

  advance(milliseconds: number): void {
    this.current += milliseconds;
  }
}

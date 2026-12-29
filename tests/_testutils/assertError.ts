import { expect } from "vite-plus/test";

export function assertError(error: unknown, message: string) {
  expect(error).toBeInstanceOf(Error);
  expect(error).toHaveProperty("message", message);
}

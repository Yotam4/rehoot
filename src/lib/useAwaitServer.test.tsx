// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AWAIT_SERVER_MS, useAwaitServer } from "./useAwaitServer";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("holds after a write until the server value moves (no second tap on a stale button)", () => {
  const { result, rerender } = renderHook(({ v }) => useAwaitServer(v), { initialProps: { v: null as string | null } });
  expect(result.current.waiting).toBe(false);
  act(() => result.current.hold());
  expect(result.current.waiting).toBe(true);
  rerender({ v: null }); // an unrelated re-render with the same server value keeps holding
  expect(result.current.waiting).toBe(true);
  rerender({ v: "me" }); // the refreshed state arrived
  expect(result.current.waiting).toBe(false);
});

it("a lost refresh never locks the control: the hold ends after the deadline", () => {
  const { result } = renderHook(() => useAwaitServer("same"));
  act(() => result.current.hold());
  act(() => vi.advanceTimersByTime(AWAIT_SERVER_MS - 1));
  expect(result.current.waiting).toBe(true);
  act(() => vi.advanceTimersByTime(1));
  expect(result.current.waiting).toBe(false);
});

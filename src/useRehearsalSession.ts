import { useCallback, useEffect, useRef, useState } from "react";
import { get, useEditor } from "./editor";
import { togglePlay } from "./rehearsal";

type Delay = 0 | 3 | 5 | 10;
type WakeStatus = "off" | "pending" | "active" | "unavailable" | "denied";

export function useScreenWakeLock(enabled: boolean) {
  const [status, setStatus] = useState<WakeStatus>("off");

  useEffect(() => {
    if (!enabled) {
      setStatus("off");
      return;
    }
    if (!navigator.wakeLock?.request) {
      setStatus("unavailable");
      return;
    }

    let lock: WakeLockSentinel | undefined;
    let generation = 0;
    function release() {
      // A request can still resolve after hiding or leaving rehearsal.
      generation++;
      if (lock) {
        lock.removeEventListener("release", onRelease);
        void lock.release().catch(() => {});
        lock = undefined;
      }
    }
    function onRelease() {
      lock = undefined;
      setStatus(document.hidden ? "pending" : "denied");
    }
    async function sync() {
      release();
      setStatus("pending");
      if (document.hidden) return;
      const request = generation;
      try {
        const sentinel = await navigator.wakeLock.request("screen");
        if (request !== generation) {
          await sentinel.release();
          return;
        }
        if (sentinel.released) {
          setStatus("denied");
          return;
        }
        lock = sentinel;
        lock.addEventListener("release", onRelease, { once: true });
        setStatus("active");
      } catch {
        if (request === generation) setStatus("denied");
      }
    }
    document.addEventListener("visibilitychange", sync);
    void sync();
    return () => {
      document.removeEventListener("visibilitychange", sync);
      release();
    };
  }, [enabled]);

  return status;
}

export function useRehearsalSession() {
  const [delay, setDelay] = useState<Delay>(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [keepAwake, setKeepAwake] = useState(false);
  const wakeStatus = useScreenWakeLock(keepAwake);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const cancel = useCallback(() => {
    if (timer.current === null) return;
    clearInterval(timer.current);
    timer.current = null;
    setCountdown(null);
  }, []);

  useEffect(() => {
    function onVisibility() {
      if (document.hidden) cancel();
    }
    document.addEventListener("visibilitychange", onVisibility);
    const unsubscribe = useEditor.subscribe((state, previous) => {
      if (
        timer.current !== null &&
        (state.playing ||
          state.time !== previous.time ||
          state.index !== previous.index ||
          state.data !== previous.data ||
          state.track !== previous.track ||
          state.busy !== previous.busy)
      )
        cancel();
    });
    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", onVisibility);
      cancel();
    };
  }, [cancel]);

  const toggle = useCallback(() => {
    if (timer.current !== null) return cancel();
    if (get().playing || delay === 0) return togglePlay();
    if (document.hidden) return;

    let remaining: number = delay;
    setCountdown(remaining);
    timer.current = setInterval(() => {
      if (--remaining > 0) return setCountdown(remaining);
      cancel();
      if (!document.hidden && !get().playing) togglePlay();
    }, 1000);
  }, [cancel, delay]);

  return {
    countdown,
    delay,
    setDelay,
    toggle,
    cancel,
    keepAwake,
    setKeepAwake,
    wakeStatus,
  };
}

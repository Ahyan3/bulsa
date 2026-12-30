package com.ahyan3.bulsa;

/** When the app asks for a fingerprint or the phone's PIN again. Plain Java, so it is unit tested. */
final class Lock {
    /** Long enough to copy a balance from another app and come back. */
    static final long GRACE_MS = 60_000;

    private Lock() {}

    /**
     * unlocked: opened with a fingerprint or PIN since Android started the app.
     * leftAt, now: milliseconds since the phone started, so changing the clock can't open it. leftAt is 0 when it wasn't left.
     */
    static boolean asks(boolean on, boolean unlocked, long leftAt, long now) {
        return on && (!unlocked || (leftAt > 0 && now - leftAt >= GRACE_MS));
    }
}

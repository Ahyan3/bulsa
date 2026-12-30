package com.ahyan3.bulsa;

import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.Arrays;
import java.util.Collections;
import java.util.Objects;

/** Checks the parts that don't need a phone. Run by build.sh. */
public final class LogicTest {
    private static void eq(Object expected, Object actual) {
        if (!Objects.equals(expected, actual)) throw new AssertionError("expected " + expected + " but got " + actual);
    }

    public static void main(String[] args) {
        String verify = "https://" + Links.AUTH_HOST + "/auth/v1/verify?token=pkce_abc&type=magiclink&redirect_to=http://localhost:3000";
        eq(verify, Links.signInLink("Follow this link: " + verify + " thanks"));
        eq(verify, Links.signInLink("https://www.google.com/url?q=https%3A%2F%2F" + Links.AUTH_HOST
                + "%2Fauth%2Fv1%2Fverify%3Ftoken%3Dpkce_abc%26type%3Dmagiclink%26redirect_to%3Dhttp%3A%2F%2Flocalhost%3A3000&sa=D"));
        eq(null, Links.signInLink("https://evil.example/auth/v1/verify?token=1"));
        eq(null, Links.signInLink("https://" + Links.HOST + ".evil.example/auth/callback?code=1"));
        eq(null, Links.signInLink("hello"));
        eq(null, Links.signInLink(null));

        eq("https://bulsa-six.vercel.app/auth/callback?code=1-2", Links.fixLocalhost("http://localhost:3000/?code=1-2"));
        eq(null, Links.fixLocalhost("http://localhost:3000/"));
        eq(null, Links.fixLocalhost("https://example.com/?code=1"));

        eq("https://bulsa-six.vercel.app/auth/callback?code=1-2", Links.fromHandoff("bulsa://auth/callback?code=1-2"));
        eq(null, Links.fromHandoff("bulsa://auth/callback?code=1&next=https://evil.example"));
        eq(null, Links.fromHandoff(null));

        eq(true, Links.staysInApp(Links.HOME + "utang#available"));
        eq(false, Links.staysInApp("http://" + Links.HOST + "/"));
        eq(false, Links.staysInApp("https://supabase.com/"));
        eq(true, Links.isLogin(Links.HOME + "login?sent=a%40b.co"));
        eq(false, Links.isLogin(Links.HOME));

        eq("2026-12-22T09:00+08:00[Asia/Manila]", Dues.nextReminder(ZonedDateTime.parse("2026-12-22T00:59:00Z")).toString());
        eq("2026-12-23T09:00+08:00[Asia/Manila]", Dues.nextReminder(ZonedDateTime.parse("2026-12-22T01:00:00Z")).toString());

        eq("₱1,234.50", Dues.peso(123450));
        eq("₱0.05", Dues.peso(5));

        LocalDate today = LocalDate.of(2026, 12, 30);
        eq(null, Dues.message(Collections.emptyList(), today));
        eq(null, Dues.message(Collections.singletonList(new Dues.Due(LocalDate.of(2027, 1, 3), 100, "GLoan")), today));
        Dues.Message m = Dues.message(Arrays.asList(
                new Dues.Due(LocalDate.of(2026, 12, 29), 5000, "JuanHand"),
                new Dues.Due(LocalDate.of(2026, 12, 31), 123450, "GLoan"),
                new Dues.Due(LocalDate.of(2027, 1, 1), 9900, "BillEase")), today);
        eq("₱1,234.50 due tomorrow", m.title);
        eq("JuanHand: ₱50.00, late\nGLoan: ₱1,234.50, tomorrow\nBillEase: ₱99.00, in 2 days", m.text);

        eq(false, Lock.asks(false, false, 0, 5));
        eq(true, Lock.asks(true, false, 0, 5));
        eq(false, Lock.asks(true, true, 0, 5));
        eq(false, Lock.asks(true, true, 1000, 1000 + Lock.GRACE_MS - 1));
        eq(true, Lock.asks(true, true, 1000, 1000 + Lock.GRACE_MS));
        System.out.println("Logic checks passed");
    }
}

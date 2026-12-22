package com.ahyan3.bulsa;

import java.net.URI;
import java.net.URLDecoder;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Which addresses the app opens, and how it reads a pasted sign-in link. Plain Java, so it is unit tested. */
final class Links {
    static final String HOST = "bulsa-six.vercel.app";
    static final String HOME = "https://" + HOST + "/";
    static final String AUTH_HOST = "qhdvqhiqsglkysarwboi.supabase.co";

    private static final Pattern URL = Pattern.compile("https?://[^\\s<>\"]+");

    private static final Pattern HANDOFF = Pattern.compile("bulsa://auth/callback\\?code=([\\w-]{1,128})");

    private Links() {}

    private static URI parse(String url) {
        try {
            return new URI(url);
        } catch (Exception e) {
            return null;
        }
    }

    static boolean isApp(String url) {
        URI u = parse(url);
        return u != null && "https".equals(u.getScheme()) && HOST.equals(u.getHost());
    }

    static boolean isLogin(String url) {
        return isApp(url) && "/login".equals(parse(url).getPath());
    }

    private static boolean isVerify(String url) {
        URI u = parse(url);
        return u != null && "https".equals(u.getScheme()) && AUTH_HOST.equals(u.getHost())
                && "/auth/v1/verify".equals(u.getPath());
    }

    /** Stays inside the app: Bulsa itself, and Supabase's sign-in check that redirects back to it. */
    static boolean staysInApp(String url) {
        return isApp(url) || isVerify(url);
    }

    /**
     * Supabase falls back to its Site URL when the callback address isn't allow-listed. If that is still
     * localhost, the one-time code comes back there, so hand it to the real callback. Returns null otherwise.
     */
    static String fixLocalhost(String url) {
        URI u = parse(url);
        if (u == null || !"localhost".equals(u.getHost()) || u.getRawQuery() == null) return null;
        String q = u.getRawQuery();
        return ("&" + q).contains("&code=") ? HOME + "auth/callback?" + q : null;
    }

    /** Turns the "Open Bulsa" button's bulsa://auth/callback?code=... into the real callback, or returns null. */
    static String fromHandoff(String url) {
        Matcher m = HANDOFF.matcher(url == null ? "" : url);
        return m.matches() ? HOME + "auth/callback?code=" + m.group(1) : null;
    }

    /** Finds the sign-in link in copied or shared text, or returns null. */
    static String signInLink(CharSequence text) {
        if (text == null) return null;
        Matcher m = URL.matcher(text);
        while (m.find()) {
            String url = m.group().replace("&amp;", "&");
            URI u = parse(url);
            // Gmail can wrap links as google.com/url?q=<link>.
            if (u != null && u.getRawQuery() != null && ("www.google.com".equals(u.getHost()) || "google.com".equals(u.getHost()))) {
                for (String part : u.getRawQuery().split("&")) {
                    if (part.startsWith("q=")) url = decode(part.substring(2));
                }
            }
            if (isVerify(url)) return url;
            if (isApp(url) && "/auth/callback".equals(parse(url).getPath())) return url;
        }
        return null;
    }

    private static String decode(String s) {
        try {
            return URLDecoder.decode(s, "UTF-8");
        } catch (Exception e) {
            return s;
        }
    }
}

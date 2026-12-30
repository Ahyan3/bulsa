package com.ahyan3.bulsa;

import android.Manifest;
import android.app.Activity;
import android.app.KeyguardManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

/** Shows the Bulsa web app full screen, with sign-in links, screenshot upload, an offline page, due reminders and an app lock. */
public final class MainActivity extends Activity {
    private static final int PICK_FILE = 1;
    private static final int ASK_NOTIFICATIONS = 2;
    private static final int UNLOCK = 3;
    private static final int LOCK_ON = 4;
    private static final int LOCK_OFF = 5;

    // Kept while Android keeps the app running, even when this screen is made again.
    private static boolean unlocked;
    private static long leftAt;

    private LinearLayout root;
    private WebView web;
    private View offline;
    private Button paste;
    private ValueCallback<Uri[]> fileCallback;
    private boolean failed;
    private boolean pageGone;
    private View cover;
    private TextView coverTitle;
    private TextView coverText;
    private boolean asking; // The phone's fingerprint or PIN screen is open.
    private boolean asked; // It was closed without unlocking, so wait for a tap.

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        buildViews();
        setUpWebView();
        FrameLayout shell = new FrameLayout(this);
        shell.addView(root);
        shell.addView(cover);
        setContentView(shell);
        hideInRecents();
        fitSystemBars();
        int night = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        setDark(night == Configuration.UI_MODE_NIGHT_YES); // Until the page loads and says which it uses.

        if (state == null && openSignInLink(getIntent())) return;
        if (state == null || web.restoreState(state) == null) web.loadUrl(Links.HOME);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private Button button(int text, View.OnClickListener onClick) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextColor(getColor(R.color.on_primary));
        b.setBackgroundTintList(getColorStateList(R.color.primary));
        b.setOnClickListener(onClick);
        return b;
    }

    private void buildViews() {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(getColor(R.color.background));

        FrameLayout frame = new FrameLayout(this);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.background));
        frame.addView(web);

        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setGravity(Gravity.CENTER);
        page.setPadding(dp(32), dp(32), dp(32), dp(32));
        page.setBackgroundColor(getColor(R.color.background));
        TextView title = new TextView(this);
        title.setText(R.string.offline_title);
        title.setTextSize(20);
        title.setTextColor(getColor(R.color.foreground));
        TextView text = new TextView(this);
        text.setText(R.string.offline_text);
        text.setTextColor(getColor(R.color.foreground));
        text.setGravity(Gravity.CENTER);
        text.setPadding(0, dp(8), 0, dp(24));
        page.addView(title, new LinearLayout.LayoutParams(-2, -2));
        page.addView(text, new LinearLayout.LayoutParams(-2, -2));
        page.addView(button(R.string.retry, v -> retry()), new LinearLayout.LayoutParams(-2, dp(48)));
        page.setVisibility(View.GONE);
        offline = page;
        frame.addView(offline);

        paste = button(R.string.paste_link, v -> pasteLink());
        paste.setVisibility(View.GONE);
        LinearLayout.LayoutParams bar = new LinearLayout.LayoutParams(-1, dp(52));
        bar.setMargins(dp(24), dp(8), dp(24), dp(16));

        root.addView(frame, new LinearLayout.LayoutParams(-1, 0, 1));
        root.addView(paste, bar);

        LinearLayout locked = new LinearLayout(this);
        locked.setOrientation(LinearLayout.VERTICAL);
        locked.setGravity(Gravity.CENTER);
        locked.setPadding(dp(32), dp(32), dp(32), dp(32));
        locked.setClickable(true); // Taps don't reach what is under it.
        coverTitle = new TextView(this);
        coverTitle.setText(R.string.locked_title);
        coverTitle.setTextSize(20);
        coverText = new TextView(this);
        coverText.setText(R.string.locked_text);
        coverText.setGravity(Gravity.CENTER);
        coverText.setPadding(0, dp(8), 0, dp(24));
        locked.addView(coverTitle, new LinearLayout.LayoutParams(-2, -2));
        locked.addView(coverText, new LinearLayout.LayoutParams(-2, -2));
        locked.addView(button(R.string.unlock, v -> askToUnlock(UNLOCK)), new LinearLayout.LayoutParams(-2, dp(48)));
        locked.setVisibility(View.GONE);
        cover = locked;
        colorCover(getColor(R.color.background), getColor(R.color.foreground));
    }

    private void colorCover(int background, int text) {
        cover.setBackgroundColor(background);
        coverTitle.setTextColor(text);
        coverText.setTextColor(text);
    }

    private void setUpWebView() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " BulsaApp/1.4");
        CookieManager.getInstance().setAcceptCookie(true);
        web.addJavascriptInterface(new Bridge(), "BulsaApp");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
    }

    /** Keeps the page clear of the status bar, navigation bar and keyboard. */
    private void fitSystemBars() {
        if (Build.VERSION.SDK_INT < 30) return; // Older versions already lay out between the bars.
        getWindow().setDecorFitsSystemWindows(false);
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            Insets i = insets.getInsets(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsets.CONSUMED;
        });
    }

    /** Colors the bars like the page, since Bulsa has its own light/dark switch. */
    private void setDark(boolean dark) {
        int color = Color.parseColor(dark ? "#0C0A09" : "#FAFAF9");
        root.setBackgroundColor(color);
        colorCover(color, Color.parseColor(dark ? "#F5F5F4" : "#1C1917"));
        getWindow().setStatusBarColor(color);
        getWindow().setNavigationBarColor(color);
        if (Build.VERSION.SDK_INT >= 30) {
            int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            getWindow().getInsetsController().setSystemBarsAppearance(dark ? 0 : light, light);
        } else {
            getWindow().getDecorView().setSystemUiVisibility(dark ? 0
                    : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        }
    }

    private void retry() {
        if (pageGone) {
            recreate();
            return;
        }
        String url = web.getUrl();
        if (Links.isApp(url)) web.reload();
        else web.loadUrl(Links.HOME);
    }

    /* Sign-in links ------------------------------------------------------ */

    private void pasteLink() {
        if (pageGone) return;
        ClipData clip = getSystemService(ClipboardManager.class).getPrimaryClip();
        CharSequence text = clip != null && clip.getItemCount() > 0 ? clip.getItemAt(0).coerceToText(this) : null;
        openSignInLink(text);
    }

    private boolean openSignInLink(Intent intent) {
        if (intent == null) return false;
        if (Intent.ACTION_VIEW.equals(intent.getAction())) {
            String url = Links.fromHandoff(intent.getDataString());
            if (url != null) web.loadUrl(url);
            return url != null;
        }
        if (!Intent.ACTION_SEND.equals(intent.getAction())) return false;
        return openSignInLink(intent.getCharSequenceExtra(Intent.EXTRA_TEXT));
    }

    private boolean openSignInLink(CharSequence text) {
        String link = Links.signInLink(text);
        if (link == null) Toast.makeText(this, R.string.bad_link, Toast.LENGTH_LONG).show();
        else web.loadUrl(link);
        return link != null;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (pageGone) return;
        openSignInLink(intent);
    }

    /* Web view ----------------------------------------------------------- */

    private final class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (!request.isForMainFrame()) return false;
            String url = request.getUrl().toString();
            String fixed = Links.fixLocalhost(url);
            if (fixed != null) {
                view.loadUrl(fixed);
                return true;
            }
            if (Links.staysInApp(url)) return false;
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl()).addCategory(Intent.CATEGORY_BROWSABLE));
            } catch (ActivityNotFoundException e) {
                Toast.makeText(MainActivity.this, R.string.no_app, Toast.LENGTH_SHORT).show();
            }
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap icon) {
            failed = false;
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame()) return;
            failed = true;
            offline.setVisibility(View.VISIBLE);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (failed) return;
            offline.setVisibility(View.GONE);
            view.evaluateJavascript("(function(){var r=document.documentElement,f=function(){"
                    + "BulsaApp.setDark(r.classList.contains('dark'))};f();"
                    + "new MutationObserver(f).observe(r,{attributes:true,attributeFilter:['class']})})()", null);
        }

        /** Android can kill the page to free memory: start it again. After a crash, wait for a tap so it can't loop. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            getIntent().setAction(Intent.ACTION_MAIN); // Don't reuse a shared sign-in link.
            pageGone = true;
            if (detail.didCrash()) offline.setVisibility(View.VISIBLE);
            else recreate();
            return true;
        }

        @Override
        public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
            boolean login = Links.isLogin(url);
            paste.setVisibility(login ? View.VISIBLE : View.GONE);
            if (login) {
                view.clearHistory();
                ReminderReceiver.clear(MainActivity.this); // Signed out: no reminders from the old account.
            }
        }
    }

    private final class Chrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = callback;
            try {
                startActivityForResult(params.createIntent(), PICK_FILE);
            } catch (ActivityNotFoundException e) {
                fileCallback = null;
                Toast.makeText(MainActivity.this, R.string.no_app, Toast.LENGTH_SHORT).show();
                return false;
            }
            return true;
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == UNLOCK || request == LOCK_ON || request == LOCK_OFF) {
            asking = false;
            if (result != RESULT_OK) return;
            unlocked = true;
            leftAt = 0;
            if (request != UNLOCK) saveLock(request == LOCK_ON);
            showLocked(false);
            return;
        }
        if (request != PICK_FILE || fileCallback == null) return;
        fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        fileCallback = null;
    }

    /** What the page can call as window.BulsaApp. Calls arrive on a background thread. */
    private final class Bridge {
        @JavascriptInterface
        public void setDark(boolean dark) {
            runOnUiThread(() -> MainActivity.this.setDark(dark));
        }

        /** "on", "off", or "none" when the phone itself has no screen lock. */
        @JavascriptInterface
        public String lockState() {
            if (!getSystemService(KeyguardManager.class).isDeviceSecure()) return "none";
            return lockOn() ? "on" : "off";
        }

        /** Takes a fingerprint or PIN first, so it works before it locks anything and only you can turn it off. */
        @JavascriptInterface
        public void setLock(boolean on) {
            runOnUiThread(() -> {
                if (Links.isApp(web.getUrl()) && !isLocked()) askToUnlock(on ? LOCK_ON : LOCK_OFF);
            });
        }

        @JavascriptInterface
        public void syncDues(String json) {
            runOnUiThread(() -> {
                if (!Links.isApp(web.getUrl()) || Links.isLogin(web.getUrl())) return;
                if (ReminderReceiver.save(MainActivity.this, json) > 0) askForNotifications();
            });
        }
    }

    /* App lock ----------------------------------------------------------- */

    private SharedPreferences prefs() {
        return getSharedPreferences("lock", MODE_PRIVATE);
    }

    /** Without a screen lock on the phone there is nothing to ask for, so the app opens. */
    private boolean lockOn() {
        return prefs().getBoolean("on", false) && getSystemService(KeyguardManager.class).isDeviceSecure();
    }

    private void saveLock(boolean on) {
        prefs().edit().putBoolean("on", on).apply();
        hideInRecents();
        if (!pageGone) web.evaluateJavascript("window.dispatchEvent(new Event('bulsa-lock'))", null);
    }

    /** The list of recent apps shows a picture of each one. Before Android 13 this also stops screenshots. */
    private void hideInRecents() {
        boolean on = lockOn();
        if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(!on);
        else if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }

    private void showLocked(boolean locked) {
        cover.setVisibility(locked ? View.VISIBLE : View.GONE);
        // Hidden, not only covered: a screen reader or the keyboard could still reach it.
        root.setVisibility(locked ? View.INVISIBLE : View.VISIBLE);
    }

    private boolean isLocked() {
        return cover.getVisibility() == View.VISIBLE;
    }

    /** Opens the phone's own fingerprint or PIN screen. */
    private void askToUnlock(int why) {
        if (asking) return;
        int title = why == LOCK_ON ? R.string.lock_on : why == LOCK_OFF ? R.string.lock_off : R.string.unlock_title;
        Intent ask = getSystemService(KeyguardManager.class).createConfirmDeviceCredentialIntent(getString(title), null);
        if (ask == null) { // The phone's screen lock was removed.
            if (why == UNLOCK) showLocked(false);
            return;
        }
        asking = asked = true;
        try {
            startActivityForResult(ask, why);
        } catch (ActivityNotFoundException e) {
            asking = false;
            Toast.makeText(this, R.string.no_app, Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (Lock.asks(lockOn(), unlocked, leftAt, SystemClock.elapsedRealtime())) {
            unlocked = false;
            showLocked(true);
        } else if (!lockOn()) {
            showLocked(false);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (isLocked() && !asked) askToUnlock(UNLOCK);
    }

    @Override
    protected void onStop() {
        super.onStop();
        leftAt = SystemClock.elapsedRealtime();
        if (!asking) asked = false; // Coming back asks again.
    }

    /** Asks once there is something to remind about. Android stops showing this after two refusals. */
    private void askForNotifications() {
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, ASK_NOTIFICATIONS);
        }
    }

    /* Lifecycle ---------------------------------------------------------- */

    @Override
    public void onBackPressed() {
        if (isLocked()) {
            moveTaskToBack(true);
            return;
        }
        if (pageGone || offline.getVisibility() == View.VISIBLE) {
            goBack();
            return;
        }
        // An open dialog closes first, the top one if a picker is open over a form.
        web.evaluateJavascript("(function(){var d=document.querySelectorAll('dialog[open]');"
                + "if(!d.length)return false;d[d.length-1].close();return true})()", closed -> {
            if (!"true".equals(closed) && !isDestroyed()) goBack();
        });
    }

    private void goBack() {
        if (!pageGone && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if (!pageGone) web.saveState(state);
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush(); // Keeps you signed in if Android closes the app.
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}

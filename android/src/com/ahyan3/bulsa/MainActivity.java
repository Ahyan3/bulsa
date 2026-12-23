package com.ahyan3.bulsa;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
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

/** Shows the Bulsa web app full screen, with sign-in links, screenshot upload, an offline page and due reminders. */
public final class MainActivity extends Activity {
    private static final int PICK_FILE = 1;
    private static final int ASK_NOTIFICATIONS = 2;

    private LinearLayout root;
    private WebView web;
    private View offline;
    private Button paste;
    private ValueCallback<Uri[]> fileCallback;
    private boolean failed;
    private boolean pageGone;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        buildViews();
        setUpWebView();
        setContentView(root);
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
    }

    private void setUpWebView() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " BulsaApp/1.2");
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

        @JavascriptInterface
        public void syncDues(String json) {
            runOnUiThread(() -> {
                if (!Links.isApp(web.getUrl()) || Links.isLogin(web.getUrl())) return;
                if (ReminderReceiver.save(MainActivity.this, json) > 0) askForNotifications();
            });
        }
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

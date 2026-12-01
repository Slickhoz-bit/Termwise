package com.termwise.app;

import android.Manifest;
import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognitionService;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Hosts the Termwise page (assets/index.html, copied from the repo root at build time) in a WebView and gives it
 * the phone's English text-to-speech voice and speech recognizer through a JavaScript bridge named "Android".
 *
 * Page -> app:  Android.pageReady(), speak(text, rate), stopSpeak(), ttsReady(), hasRecognizer(),
 *               startListen(), stopListen(), checkUpdates(), openUrl(url), reload(), appInfo()
 * App -> page:  window.__nativeEvent(name, value), name one of
 *               ttsready, tts, state, partial, final (JSON array of alternatives), error, update
 *
 * Updates. The app checks UPDATE_URL (the "release" branch, which CI only writes after the tests pass):
 *   - a newer page is downloaded, checked, and used from the next launch (or at once if the page asks to reload);
 *   - a newer APK is offered to the page, which shows a banner linking to the download.
 * A downloaded page that fails to start within 12 s is discarded and the built-in page is used instead.
 */
public class MainActivity extends Activity {

    private static final String TAG = "Termwise";
    private static final String RELEASE_BASE = "https://raw.githubusercontent.com/Slickhoz-bit/Termwise/release/";
    private static final String UPDATE_URL = RELEASE_BASE + "version.json";
    private static final long CHECK_EVERY_MS = 3L * 3600 * 1000;
    private static final int REQ_MIC = 7;
    private static final int REQ_DIALOG = 8;
    private static final int REQ_NOTIF = 9;
    private static final int REQ_EXPORT = 10;
    private static final int REQ_IMPORT = 11;
    /* The backup text waits in a cache file (not memory) while the file picker is open, so it survives the app being restarted. */
    private File exportCache() { return new File(getCacheDir(), "export.json"); }
    private static final Pattern PAGE_VERSION = Pattern.compile("name=\"tw-page-version\" content=\"(\\d+)\"");

    private WebView web;
    private SharedPreferences prefs;
    private int builtinPage = 0;
    private boolean usingDownloaded = false;
    private volatile boolean pageReady = false;
    private volatile boolean checking = false;

    private TextToSpeech tts;
    private volatile boolean ttsOk = false;
    private int utterance = 0;

    /** Events emitted before the page has said it is ready; sent once it does (so a quick update check is never lost). */
    private final List<String> pending = new ArrayList<>();

    private SpeechRecognizer recognizer;
    private ComponentName googleService;
    private boolean dialogAvailable = false;
    private boolean listening = false;
    private boolean pendingListen = false;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // localStorage keeps your progress
        s.setTextZoom(100);
        s.setAllowFileAccess(true);
        web.addJavascriptInterface(new Bridge(), "Android");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                String scheme = u.getScheme();
                if ("http".equals(scheme) || "https".equals(scheme)) {   // links open in the browser, not inside the app
                    openExternal(u);
                    return true;
                }
                return false;
            }
        });

        findRecognizers();
        tts = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS) {
                int r = tts.setLanguage(Locale.US);
                ttsOk = r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED;
            }
            emit("ttsready", ttsOk ? "yes" : "no");
        });
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { emit("tts", "speaking"); }
            @Override public void onDone(String id) { emit("tts", "idle"); }
            @Override public void onError(String id) { emit("tts", "idle"); }
            @Override public void onStop(String id, boolean interrupted) { emit("tts", "idle"); }
        });

        prefs = getSharedPreferences("termwise", MODE_PRIVATE);
        Reminder.arm(this);
        builtinPage = pageVersionOf(readAsset("index.html", 8192));
        loadPage();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (System.currentTimeMillis() - prefs.getLong("lastCheck", 0) > CHECK_EVERY_MS) checkUpdates(false);
    }

    @Override
    public void onBackPressed() {
        // The page returns true when it handled Back itself (e.g. went back to the Review tab).
        web.evaluateJavascript("(function(){try{return !!(window.__back&&window.__back())}catch(e){return false}})()", r -> {
            if (!"true".equals(r)) MainActivity.super.onBackPressed();
        });
    }

    @Override
    protected void onDestroy() {
        if (recognizer != null) { try { recognizer.destroy(); } catch (Exception ignored) { } }
        if (tts != null) tts.shutdown();
        if (web != null) web.destroy();
        super.onDestroy();
    }

    /* ---------------- page loading + over-the-air page updates ---------------- */

    private File pageFile() { return new File(new File(getFilesDir(), "page"), "index.html"); }

    private static int pageVersionOf(String html) {
        if (html == null) return 0;
        Matcher m = PAGE_VERSION.matcher(html);
        return m.find() ? Integer.parseInt(m.group(1)) : 0;
    }

    private static boolean looksLikePage(String html) {
        return html != null && html.startsWith("<!DOCTYPE html>") && html.contains("</html>")
                && html.contains("tw-page-version") && html.contains("__nativeEvent");
    }

    private String readAsset(String name, int maxBytes) {
        try (InputStream in = getAssets().open(name)) {
            byte[] buf = new byte[maxBytes];
            int n = in.read(buf);
            return n > 0 ? new String(buf, 0, n, StandardCharsets.UTF_8) : "";
        } catch (Exception e) { return ""; }
    }

    private static String readFile(File f) {
        try (BufferedReader r = new BufferedReader(new InputStreamReader(new FileInputStream(f), StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            char[] buf = new char[8192];
            int n;
            while ((n = r.read(buf)) > 0) sb.append(buf, 0, n);
            return sb.toString();
        } catch (Exception e) { return null; }
    }

    /** Loads the newest valid page: a downloaded one if it is newer than the built-in one, else the asset. */
    private void loadPage() {
        pageReady = false;
        int dl = prefs.getInt("pageVersion", 0);
        File f = pageFile();
        if (dl > builtinPage && f.exists()) {
            String html = readFile(f);
            if (looksLikePage(html) && pageVersionOf(html) == dl) {
                usingDownloaded = true;
                web.loadDataWithBaseURL("file:///android_asset/index.html", html, "text/html", "utf-8", null);
                web.postDelayed(() -> { if (!pageReady && usingDownloaded) revertToBuiltIn("did not start"); }, 12000);
                return;
            }
        }
        usingDownloaded = false;
        web.loadUrl("file:///android_asset/index.html");
    }

    /** Discards the downloaded page, never downloads that version again, and loads the page built into the APK. */
    private void revertToBuiltIn(String why) {
        if (!usingDownloaded) return;
        int dl = prefs.getInt("pageVersion", 0);
        Log.w(TAG, "downloaded page " + dl + " " + why + "; reverting to the built-in page");
        try { pageFile().delete(); } catch (Exception ignored) { }
        prefs.edit().putInt("pageVersion", 0).putInt("badPage", Math.max(dl, prefs.getInt("badPage", 0))).apply();
        usingDownloaded = false;
        pageReady = false;
        web.loadUrl("file:///android_asset/index.html");
    }

    private int effectivePage() { return usingDownloaded ? prefs.getInt("pageVersion", 0) : builtinPage; }

    private long myVersionCode() {
        try {
            if (Build.VERSION.SDK_INT >= 28) return getPackageManager().getPackageInfo(getPackageName(), 0).getLongVersionCode();
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
        } catch (Exception e) { return 0; }
    }

    private String myVersionName() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "?"; }
    }

    private static String fetch(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(10000);
        c.setReadTimeout(20000);
        c.setRequestProperty("Cache-Control", "no-cache");
        c.setRequestProperty("User-Agent", "Termwise");
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
            return bo.toString("UTF-8");
        } finally { c.disconnect(); }
    }

    private void checkUpdates(boolean manual) {
        if (checking) return;
        checking = true;
        if (manual) emit("update", "checking");
        new Thread(() -> {
            try {
                JSONObject v = new JSONObject(fetch(UPDATE_URL + "?t=" + System.currentTimeMillis()));
                prefs.edit().putLong("lastCheck", System.currentTimeMillis()).apply();
                int page = v.optInt("pageVersion", 0);
                long code = v.optLong("apkVersionCode", 0);
                String apkUrl = v.optString("apkUrl", "");
                String name = v.optString("apkVersionName", "");
                boolean any = false;
                if (page > Math.max(builtinPage, prefs.getInt("pageVersion", 0)) && page > prefs.getInt("badPage", 0) && v.has("pageUrl")) {
                    String pu = v.getString("pageUrl");
                    // Only pages from this app's own release branch; any other address is refused.
                    if (!pu.startsWith(RELEASE_BASE) || !pu.substring(RELEASE_BASE.length()).matches("page-[0-9]+\\.html"))
                        throw new Exception("The update address is not Lamplight PN's own, so it was not used.");
                    String html = fetch(pu + "?t=" + System.currentTimeMillis());
                    if (looksLikePage(html) && pageVersionOf(html) == page) {
                        File dir = new File(getFilesDir(), "page");
                        dir.mkdirs();
                        File tmp = new File(dir, "index.tmp");
                        try (FileOutputStream out = new FileOutputStream(tmp)) { out.write(html.getBytes(StandardCharsets.UTF_8)); }
                        File dest = pageFile();
                        if (dest.exists()) dest.delete();
                        if (tmp.renameTo(dest)) {
                            prefs.edit().putInt("pageVersion", page).apply();
                            emit("update", "page:" + page);
                            any = true;
                        }
                    } else emit("update", "error:The downloaded update failed its safety check, so it was not applied.");
                }
                if (code > myVersionCode() && apkUrl.startsWith("https://github.com/Slickhoz-bit/Termwise/releases/")) {
                    emit("update", "apk:" + name + "|" + apkUrl);
                    any = true;
                }
                if (!any) emit("update", manual ? "none" : "quiet");
            } catch (Exception e) {
                if (manual) emit("update", "error:" + friendly(e));
            } finally { checking = false; }
        }, "termwise-update").start();
    }

    private static String friendly(Exception e) {
        if (e instanceof java.net.UnknownHostException || e instanceof java.net.ConnectException) return "no internet connection.";
        if (e instanceof java.net.SocketTimeoutException) return "the connection timed out.";
        if (e instanceof java.io.FileNotFoundException) return "the update server didn't have the file. Try again later.";
        if (e instanceof org.json.JSONException) return "the update information was unreadable. Try again later.";
        return "something went wrong. Try again later.";
    }

    private void openExternal(Uri u) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
    }

    /* ---------------- speech recognition (English) ---------------- */

    private void findRecognizers() {
        PackageManager pm = getPackageManager();
        List<ResolveInfo> services = pm.queryIntentServices(new Intent(RecognitionService.SERVICE_INTERFACE), 0);
        ComponentName googleApp = null, googleTts = null;
        for (ResolveInfo ri : services) {
            if (ri.serviceInfo == null) continue;
            String pkg = ri.serviceInfo.packageName;
            ComponentName cn = new ComponentName(pkg, ri.serviceInfo.name);
            if ("com.google.android.googlequicksearchbox".equals(pkg)) googleApp = cn;
            else if ("com.google.android.tts".equals(pkg)) googleTts = cn;
        }
        googleService = googleApp != null ? googleApp : googleTts;
        dialogAvailable = !pm.queryIntentActivities(new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH), 0).isEmpty();
    }

    private boolean hasAnyRecognizer() {
        return SpeechRecognizer.isRecognitionAvailable(this) || googleService != null || dialogAvailable;
    }

    private Intent recognizeIntent() {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-US");
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "en-US");
        i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5);
        return i;
    }

    private void startListening() {
        if (listening) return;
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            pendingListen = true;
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
            return;
        }
        if (recognizer != null) { try { recognizer.destroy(); } catch (Exception ignored) { } recognizer = null; }
        try {
            if (SpeechRecognizer.isRecognitionAvailable(this)) recognizer = SpeechRecognizer.createSpeechRecognizer(this);
            else if (googleService != null) recognizer = SpeechRecognizer.createSpeechRecognizer(this, googleService);
        } catch (Exception e) { recognizer = null; }

        if (recognizer == null) {
            if (dialogAvailable) {
                try {
                    listening = true;
                    emit("state", "listening");
                    startActivityForResult(recognizeIntent(), REQ_DIALOG);
                    return;
                } catch (Exception e) { listening = false; }
            }
            emit("error", "no_recognizer");
            emit("state", "idle");
            return;
        }

        final SpeechRecognizer mine = recognizer;
        recognizer.setRecognitionListener(new RecognitionListener() {
            private boolean ended = false;
            private void end() {
                if (ended || recognizer != mine) return;
                ended = true;
                listening = false;
                emit("state", "idle");
            }
            @Override public void onReadyForSpeech(Bundle b) { emit("state", "listening"); }
            @Override public void onBeginningOfSpeech() { }
            @Override public void onRmsChanged(float v) { }
            @Override public void onBufferReceived(byte[] b) { }
            @Override public void onEndOfSpeech() { }
            @Override public void onEvent(int t, Bundle b) { }
            @Override public void onPartialResults(Bundle b) {
                ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (r != null && !r.isEmpty()) emit("partial", r.get(0));
            }
            @Override public void onResults(Bundle b) {
                ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                emit("final", new JSONArray(r == null ? new ArrayList<String>() : r).toString());
                end();
            }
            @Override public void onError(int code) {
                // 7 = no match, 6 = speech timeout: nothing was heard. Anything else is a recognizer problem.
                emit("error", code == SpeechRecognizer.ERROR_NO_MATCH || code == SpeechRecognizer.ERROR_SPEECH_TIMEOUT ? "no_speech"
                        : code == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ? "not_granted" : "recognizer_" + code);
                end();
            }
        });
        listening = true;
        try { recognizer.startListening(recognizeIntent()); }
        catch (Exception e) { listening = false; emit("error", "recognizer_start"); emit("state", "idle"); }
    }

    private void stopListening() {
        if (recognizer != null && listening) { try { recognizer.stopListening(); } catch (Exception ignored) { } }
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] results) {
        super.onRequestPermissionsResult(req, perms, results);
        if (req == REQ_NOTIF) {
            boolean ok = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
            emit("notif", ok ? "on" : "denied");
            return;
        }
        if (req != REQ_MIC) return;
        boolean ok = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        if (ok && pendingListen) { pendingListen = false; startListening(); }
        else { pendingListen = false; emit("error", "not_granted"); emit("state", "idle"); }
    }

    @Override
    protected void onActivityResult(int req, int result, Intent data) {
        super.onActivityResult(req, result, data);
        if (req == REQ_EXPORT) {
            final File f = exportCache();
            if (result != RESULT_OK || data == null || data.getData() == null) { f.delete(); emit("saved", "cancel"); return; }
            final android.net.Uri uri = data.getData();
            if (!f.exists()) {
                try { android.provider.DocumentsContract.deleteDocument(getContentResolver(), uri); } catch (Exception ignored) { }
                emit("saved", "error"); return;
            }
            new Thread(() -> {   // providers such as Google Drive may block on the network: never on the UI thread
                java.io.OutputStream os = null;
                try {
                    try { os = getContentResolver().openOutputStream(uri, "wt"); } catch (Exception e) { os = getContentResolver().openOutputStream(uri, "w"); }
                    try (java.io.InputStream in = new java.io.FileInputStream(f)) {
                        byte[] buf = new byte[8192]; int n;
                        while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
                    }
                    os.close(); os = null;
                    emit("saved", "ok");
                } catch (Exception e) { emit("saved", "error"); }
                finally { if (os != null) try { os.close(); } catch (Exception ignored) { } f.delete(); }
            }, "termwise-export").start();
            return;
        }
        if (req == REQ_IMPORT) {
            if (result != RESULT_OK || data == null || data.getData() == null) return;
            final android.net.Uri uri = data.getData();
            new Thread(() -> {
                try (java.io.InputStream is = getContentResolver().openInputStream(uri)) {
                    java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
                    byte[] buf = new byte[8192]; int n; long total = 0;
                    while ((n = is.read(buf)) > 0) { total += n; if (total > 5_000_000L) throw new Exception("too big"); bo.write(buf, 0, n); }
                    emit("import", bo.toString("UTF-8"));
                } catch (Exception e) { emit("import", "\u0000error"); }
            }, "termwise-import").start();
            return;
        }
        if (req != REQ_DIALOG) return;
        listening = false;
        ArrayList<String> r = (result == RESULT_OK && data != null) ? data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null;
        if (r != null && !r.isEmpty()) emit("final", new JSONArray(r).toString());
        else emit("error", "no_speech");
        emit("state", "idle");
    }

    /* ---------------- app -> page ---------------- */

    private void emit(String name, String value) {
        if (web == null) return;
        final String js = "window.__nativeEvent&&window.__nativeEvent(" + JSONObject.quote(name) + "," + JSONObject.quote(value) + ")";
        runOnUiThread(() -> {
            if (!pageReady) { pending.add(js); return; }
            try { web.evaluateJavascript(js, null); } catch (Exception ignored) { }
        });
    }

    private void flushPending() {
        runOnUiThread(() -> {
            pageReady = true;
            for (String js : pending) { try { web.evaluateJavascript(js, null); } catch (Exception ignored) { } }
            pending.clear();
        });
    }

    /* ---------------- page -> app ---------------- */

    private class Bridge {
        @JavascriptInterface public void pageReady() { flushPending(); }
        /* Daily reminder: minutes after midnight, or -1 for off. Asks for notification permission (Android 13+) only when turned on. */
        @JavascriptInterface public void setReminder(int minutesOfDay) {
            if (minutesOfDay < 0 || minutesOfDay >= 1440) { Reminder.off(MainActivity.this); emit("notif", "off"); return; }
            Reminder.set(MainActivity.this, minutesOfDay);
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED)
                runOnUiThread(() -> requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, REQ_NOTIF));
            else emit("notif", "on");
        }
        /* The page calls this when a downloaded update throws while starting; revert at once instead of waiting 12 s. */
        @JavascriptInterface public void pageFailed() { runOnUiThread(() -> revertToBuiltIn("failed to start")); }
        @JavascriptInterface public void openNotifSettings() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                            .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName()));
                } catch (Exception e) {
                    try { startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:" + getPackageName()))); }
                    catch (Exception ignored) { }
                }
            });
        }
        /* Backup: the user picks where to save (Downloads, Drive...) or which file to restore, via the system file picker. */
        @JavascriptInterface public void exportFile(String name, String text) {
            try (java.io.FileOutputStream o = new java.io.FileOutputStream(exportCache())) {
                o.write(text.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            } catch (Exception e) { emit("saved", "error"); return; }
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/json").putExtra(Intent.EXTRA_TITLE, name);
                try { startActivityForResult(i, REQ_EXPORT); } catch (Exception e) { exportCache().delete(); emit("saved", "error"); }
            });
        }
        @JavascriptInterface public void importFile() {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/json", "text/plain", "application/octet-stream"});
                try { startActivityForResult(i, REQ_IMPORT); } catch (Exception ignored) { }
            });
        }
        /* Home-screen widget numbers: due cards, streak, done today, daily goal, day number. */
        @JavascriptInterface public void updateWidget(int due, int streak, int done, int goal, double day) {
            Widget.save(MainActivity.this, due, streak, done, goal, (long) day);
        }
        @JavascriptInterface public int reminderAt() { return Reminder.prefs(MainActivity.this).getInt("remindAt", -1); }
        @JavascriptInterface public boolean canNotify() {
            return Build.VERSION.SDK_INT < 33 || checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED;
        }
        @JavascriptInterface public void studied(double day) { Reminder.studied(MainActivity.this, (long) day); }
        @JavascriptInterface public boolean ttsReady() { return ttsOk; }
        @JavascriptInterface public boolean hasRecognizer() { return hasAnyRecognizer(); }

        @JavascriptInterface public void speak(String text, double rate) {
            if (!ttsOk || text == null) return;
            final String t = text.length() > 500 ? text.substring(0, 500) : text;
            final float r = (float) Math.max(0.4, Math.min(1.5, rate));
            runOnUiThread(() -> {
                tts.setSpeechRate(r);
                tts.speak(t, TextToSpeech.QUEUE_FLUSH, null, "u" + (++utterance));
            });
        }
        @JavascriptInterface public void stopSpeak() { runOnUiThread(() -> { if (tts != null) tts.stop(); }); }

        @JavascriptInterface public void startListen() { runOnUiThread(MainActivity.this::startListening); }
        @JavascriptInterface public void stopListen() { runOnUiThread(MainActivity.this::stopListening); }

        @JavascriptInterface public void checkUpdates() { MainActivity.this.checkUpdates(true); }
        @JavascriptInterface public void reload() { runOnUiThread(MainActivity.this::loadPage); }
        @JavascriptInterface public void openUrl(String url) {
            if (url != null && url.startsWith("https://")) runOnUiThread(() -> openExternal(Uri.parse(url)));
        }
        @JavascriptInterface public String appInfo() {
            try {
                JSONObject o = new JSONObject();
                o.put("versionName", myVersionName());
                o.put("versionCode", myVersionCode());
                o.put("page", effectivePage());
                o.put("downloadedPage", usingDownloaded);
                return o.toString();
            } catch (Exception e) { return "{}"; }
        }
    }
}

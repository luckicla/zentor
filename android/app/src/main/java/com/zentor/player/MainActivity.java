package com.zentor.player;

import android.Manifest;
import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.MutableContextWrapper;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.lang.ref.WeakReference;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.List;

/**
 * The window of MixUp: one full-screen WebView with the same interface as
 * the Windows version.
 *
 * The player itself (the page, the little local server, the library) lives
 * in the process, not in this window, like in AIMP: closing the app (back,
 * or swiping it away from recents) only closes the window, and the music
 * keeps playing with its notification. Opening the app again just puts the
 * same page back on screen, exactly as it was.
 */
public class MainActivity extends Activity {

    private static final int REQ_PERMS = 1, REQ_FILE = 2, REQ_CAMERA = 3, REQ_DELETE = 4;
    // the activity on screen now (for Android's own «allow MixUp to delete these files?», askDelete)
    private static java.lang.ref.WeakReference<MainActivity> live = new java.lang.ref.WeakReference<>(null);

    /**
     * Songs MixUp didn't create itself (copied to the phone, downloaded with another app…): Android only
     * lets them be deleted after asking you, with its own dialog (Android 11+). The page hears how it went
     * with the «ztdeleted» event ({ ok }). False: it can't be asked (older Android, MixUp not on screen).
     */
    static boolean askDelete(java.util.List<android.net.Uri> uris) {
        if (Build.VERSION.SDK_INT < 30 || uris.isEmpty()) return false;
        MainActivity a = live.get();
        if (a == null || a.isFinishing()) return false;
        main.post(() -> {
            try {
                android.app.PendingIntent pi = android.provider.MediaStore.createDeleteRequest(a.getContentResolver(), uris);
                a.startIntentSenderForResult(pi.getIntentSender(), REQ_DELETE, null, 0, 0, 0);
            } catch (Exception e) {
                Diag.log("borrar: Android no dejó preguntar (" + e.getClass().getSimpleName() + ")");
                js("window.dispatchEvent(new CustomEvent('ztdeleted',{detail:{ok:false}}))");
            }
        });
        return true;
    }
    private static android.webkit.PermissionRequest camRequest;
    private static WeakReference<MainActivity> current = new WeakReference<>(null);
    private static final Handler main = new Handler(Looper.getMainLooper());

    // ---- the player, kept for the life of the process
    private static Context app;
    private static WebView web;
    private static MutableContextWrapper webCtx;
    private static LocalServer server;
    private static MusicLibrary library;
    private static BroadcastReceiver noisy;      // headphones unplugged
    // window looks the page asked for, put back when the window reopens
    private static String barHex;
    private static boolean barLight, keepOn;
    private static String statusHex;
    // the page draws behind the status bar (it shows through, see-through); its icons light or dark
    private static boolean edge, edgeLight;
    private static boolean statusLight;
    // opened by a headphone "play" while the app was closed
    private static boolean autoplay;
    // a link shared to MixUp (YouTube / Spotify), waiting for the page
    private static String shared;

    private static void takeShare(Intent i) {
        if (i == null || !Intent.ACTION_SEND.equals(i.getAction())) return;
        String t = i.getStringExtra(Intent.EXTRA_TEXT);
        if (t == null || t.isEmpty()) return;
        shared = t;
        js("window.ztShared && ztShared()");
    }

    private ValueCallback<Uri[]> fileCallback;

    /** The player is running (with or without its window). */
    /**
     * Starts the player: library, local server and the page. From the window,
     * or with no window at all (a headphone "play" while MixUp was closed).
     */
    /** The page's WebView, set up (used at start and when its page has to be made again). */
    private static long webBornAt;
    private static void makeWeb(Context base) {
        // the page gets a context that can switch between this window and the
        // app, so it can outlive the window
        webCtx = new MutableContextWrapper(base);
        web = new WebView(webCtx);
        webBornAt = android.os.SystemClock.elapsedRealtime();
        // a long press is MixUp's (menus, previews): not Android's text
        // selection or dragging a picture, which left the screen stuck
        web.setOnLongClickListener(v -> true);
        web.setLongClickable(false);
        web.setHapticFeedbackEnabled(false);
        // the interface never stretches / glows when you pull past the top or the bottom (Android 12+
        // «stretch» overscroll of the WebView): MixUp's lists stop at their ends (CSS overscroll-behavior)
        web.setOverScrollMode(android.view.View.OVER_SCROLL_NEVER);
        web.setBackgroundColor(Color.parseColor("#0A0A0D"));
        WebSettings ws = web.getSettings();
        ws.setJavaScriptEnabled(true);
        // (only the test build, never the one people install: lets the automatic
        // tests look inside the page with the screen off)
        if ((base.getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setAllowFileAccess(false);
        ws.setAllowContentAccess(false);
        ws.setUserAgentString(ws.getUserAgentString() + " MixUpAndroid");
        web.addJavascriptInterface(new Bridge(), "MixUpAndroid");
        if (Build.VERSION.SDK_INT >= 26) {
            // keep the page running (and the music playing) when the app isn't visible
            web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        }
        // The keyboard. The page is drawn under the system bars (SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN), and
        // then Android doesn't make the window smaller when the keyboard comes up (adjustResize does
        // nothing): sheets with a text field (the «+» importer, «Nueva playlist»…) stayed under it. The
        // page is told how tall it is (--kb, in CSS px, and the «ztkb» event) and lifts them itself.
        final WebView kbWeb = web;
        final int[] kbLast = {-1};
        final Runnable kbCheck = () -> {
            if (web != kbWeb) return;
            int kb = 0;
            if (Build.VERSION.SDK_INT >= 30) {
                android.view.WindowInsets in = kbWeb.getRootWindowInsets();
                if (in != null && in.isVisible(android.view.WindowInsets.Type.ime()))
                    kb = in.getInsets(android.view.WindowInsets.Type.ime()).bottom - in.getInsets(android.view.WindowInsets.Type.navigationBars()).bottom;
            } else {
                android.graphics.Rect r = new android.graphics.Rect();
                kbWeb.getWindowVisibleDisplayFrame(r);
                int h = kbWeb.getRootView().getHeight(), d = h - r.bottom;
                kb = d > h * 0.15 ? d : 0;
            }
            int css = Math.round(Math.max(0, kb) / kbWeb.getResources().getDisplayMetrics().density);
            if (css == kbLast[0]) return;
            kbLast[0] = css;
            kbWeb.evaluateJavascript("(function(d){d.style.setProperty('--kb','" + css + "px');d.classList.toggle('kb-up'," + (css > 0) + ");window.dispatchEvent(new Event('ztkb'))})(document.documentElement)", null);
        };
        web.getViewTreeObserver().addOnGlobalLayoutListener(kbCheck::run);
        if (Build.VERSION.SDK_INT >= 30) web.setOnApplyWindowInsetsListener((v, ins) -> { v.post(kbCheck); return v.onApplyWindowInsets(ins); });
        web.setWebViewClient(new WebViewClient() {
            // Android closed the page's renderer (low memory): load it again
            // instead of leaving a dead screen
            @Override public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) {
                Diag.log("Android cerró la página (" + (d != null && d.didCrash() ? "fallo" : "memoria") + ")");
                // (a WebView whose page died can't load anything again: that
                // was the black screen. A new one, and the music goes on)
                main.post(() -> rebirth(v));
                return true;
            }

            @Override public void onPageFinished(WebView v, String url) {
                Diag.log("página cargada");
            }

            @Override public void onReceivedError(WebView v, WebResourceRequest req, android.webkit.WebResourceError err) {
                if (req != null && req.isForMainFrame()) Diag.log("la página no cargó: " + (err != null ? err.getDescription() : "?"));
            }

            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                Uri u = req.getUrl();
                if ("127.0.0.1".equals(u.getHost())) return false;
                try { app.startActivity(new Intent(Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception ignored) {}
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            // the camera, to scan the PC's QR code
            @Override public void onPermissionRequest(android.webkit.PermissionRequest req) {
                boolean cam = false;
                for (String r : req.getResources()) cam |= android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r);
                if (!cam) { req.deny(); return; }
                MainActivity a = current.get();
                if (a == null) { req.deny(); return; }
                if (a.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    req.grant(new String[]{android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                } else {
                    camRequest = req;
                    a.requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA);
                }
            }

            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
                MainActivity a = current.get();
                if (a == null) return false;
                if (a.fileCallback != null) a.fileCallback.onReceiveValue(null);
                a.fileCallback = cb;
                try {
                    a.startActivityForResult(params.createIntent(), REQ_FILE);
                } catch (Exception e) {
                    a.fileCallback = null;
                    return false;
                }
                return true;
            }
        });
    }

    /** Android closed the page (out of memory): a new WebView in its place, playing if it was. */
    private static void rebirth(WebView dead) {
        if (web != dead || server == null || server.port <= 0) return;
        // (also if it died right at the end of a song: between two songs the page
        // says «paused» for a moment, and the music has to go on with the next one)
        boolean play = PlaybackService.playedRecently();
        if (dead.getParent() instanceof ViewGroup) ((ViewGroup) dead.getParent()).removeView(dead);
        try { dead.destroy(); } catch (Exception ignored) {}
        web = null;
        Diag.log("página rehecha (sonaba: " + play + ")");
        autoplay = play;
        MainActivity a = current.get();
        makeWeb(a != null ? a : app);
        if (a != null) { a.setContentView(web); }
        web.loadUrl("http://127.0.0.1:" + server.port + "/");
    }

    static void bootCore(Context base) {
        app = base.getApplicationContext();
        Diag.init(app);
        Diag.log("--- MixUp arranca");
        try {
            IntentFilter sf = new IntentFilter(Intent.ACTION_SCREEN_OFF);
            sf.addAction(Intent.ACTION_SCREEN_ON);
            BroadcastReceiver scr = new BroadcastReceiver() {
                @Override public void onReceive(Context c, Intent i) {
                    Diag.log(Intent.ACTION_SCREEN_ON.equals(i.getAction()) ? "pantalla encendida" : "pantalla apagada (sonando: " + PlaybackService.isPlaying() + ")");
                }
            };
            if (Build.VERSION.SDK_INT >= 33) app.registerReceiver(scr, sf, Context.RECEIVER_NOT_EXPORTED);
            else app.registerReceiver(scr, sf);
        } catch (Exception ignored) {}
        cleanOldApks();
        byte[] rnd = new byte[16];
        new SecureRandom().nextBytes(rnd);
        StringBuilder token = new StringBuilder();
        for (byte b : rnd) token.append(String.format("%02x", b));

        library = new MusicLibrary(app);
        server = new LocalServer(app, library, token.toString());
        CoverFinder.start(library, app.getFilesDir());
        YtAudio.warmUp(app);

        makeWeb(base);
        new Thread(() -> {
            try {
                server.start();
                YtAudio.jsEngine(app, server.port, token.toString());
            } catch (Exception e) {
                return;
            }
            main.post(() -> {
                if (web == null) return;
                String origin = "http://127.0.0.1:" + server.port;
                CookieManager cm = CookieManager.getInstance();
                cm.setAcceptCookie(true);
                cm.setCookie(origin, "zt=" + token + "; Path=/");
                cm.flush();
                web.loadUrl(origin + "/");
            });
        }).start();

    }

    /** Updates downloaded before: once installed, they're just taking space. */
    private static void cleanOldApks() {
        new Thread(() -> {
            try {
                java.io.File dir = app.getExternalFilesDir(android.os.Environment.DIRECTORY_DOWNLOADS);
                java.io.File[] fs = dir == null ? null : dir.listFiles();
                if (fs == null) return;
                for (java.io.File f : fs) if ((f.getName().startsWith("MixUp") || f.getName().startsWith("ZenTor")) && f.getName().endsWith(".apk")) f.delete();
            } catch (Exception ignored) {}
        }).start();
    }

    /** Headphones / Bluetooth "play" with MixUp closed: start it without a window and play. */
    static void wakeHeadless(Context ctx) {
        if (web != null) { remote("play"); return; }
        // with the screen off nothing keeps the phone awake while MixUp
        // starts and the page loads: it would fall asleep before the music
        // (then PlaybackService holds it, once it plays)
        try {
            if (cmdLock == null) {
                cmdLock = ((android.os.PowerManager) ctx.getApplicationContext().getSystemService(Context.POWER_SERVICE)).newWakeLock(android.os.PowerManager.PARTIAL_WAKE_LOCK, "zentor:button");
                cmdLock.setReferenceCounted(false);
            }
            cmdLock.acquire(30000);
        } catch (Exception ignored) {}
        autoplay = true;
        bootCore(ctx.getApplicationContext());
        // a page made with the screen off sometimes never loads: if 20 s
        // later nothing plays, one tap away instead of silence
        final Context ac = ctx.getApplicationContext();
        main.postDelayed(() -> {
            if (PlaybackService.isPlaying() || current.get() != null) return;
            Diag.log("cascos: MixUp no arrancó la música sin ventana: aviso para tocar");
            try {
                Intent open = new Intent(ac, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        .putExtra(MediaButtonReceiver.EXTRA_AUTOPLAY, true);
                android.app.PendingIntent pi = android.app.PendingIntent.getActivity(ac, 7, open, android.app.PendingIntent.FLAG_IMMUTABLE | android.app.PendingIntent.FLAG_UPDATE_CURRENT);
                android.app.Notification.Builder b = Build.VERSION.SDK_INT >= 26
                        ? new android.app.Notification.Builder(ac, PlaybackService.CHANNEL) : new android.app.Notification.Builder(ac);
                b.setSmallIcon(R.drawable.ic_stat_mixup).setContentTitle("MixUp").setContentText("Toca para seguir escuchando")
                        .setContentIntent(pi).setAutoCancel(true);
                ac.getSystemService(android.app.NotificationManager.class).notify(8, b.build());
            } catch (Exception ignored) {}
        }, 20000);
    }

    static boolean coreAlive() { return web != null; }

    /** MixUp started again by Android after closing it: the player without a window (playing if it was). */
    static void bootHeadless(Context ctx, boolean play) {
        if (web != null) { if (play) remote("play"); return; }
        if (play) { wakeHeadless(ctx); return; }
        bootCore(ctx.getApplicationContext());
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent.getBooleanExtra(MediaButtonReceiver.EXTRA_AUTOPLAY, false)) remote("play");
        if (intent.getBooleanExtra(EXTRA_AUTOSTART, false)) openAutostart(this);
        if (intent.getBooleanExtra(EXTRA_APPSETTINGS, false)) openAppSettings(this);
        takeShare(intent);
    }

    // ---- phones whose system kills apps in the background (Xiaomi HyperOS
    // / MIUI, OPPO / realme / OnePlus ColorOS, vivo, Huawei, Honor…): without
    // «Inicio automático» and the battery «Sin restricciones», the
    // headphones' play can't wake MixUp up. Said once, with a notification.
    static final String EXTRA_AUTOSTART = "zt_autostart";
    private static final String[][] AUTOSTART = {
        {"com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"},
        {"com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"},
        {"com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"},
        {"com.oplus.safecenter", "com.oplus.safecenter.startupapp.view.StartupAppListActivity"},
        {"com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity"},
        {"com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"},
        {"com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager"},
        {"com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
        {"com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
        {"com.meizu.safe", "com.meizu.safe.permission.SmartBGActivity"},
    };
    private static boolean strictPhone() {
        String m = (Build.MANUFACTURER + " " + Build.BRAND).toLowerCase(java.util.Locale.ROOT);
        for (String b : new String[]{"xiaomi", "redmi", "poco", "oppo", "realme", "oneplus", "vivo", "iqoo", "huawei", "honor", "meizu"}) if (m.contains(b)) return true;
        return false;
    }
    static boolean xiaomi() {
        String m = (Build.MANUFACTURER + " " + Build.BRAND).toLowerCase(java.util.Locale.ROOT);
        return m.contains("xiaomi") || m.contains("redmi") || m.contains("poco");
    }
    /** MixUp's page in the phone's settings (on Xiaomi: battery saver and autostart are there). */
    static void openAppSettings(Context c) {
        try {
            c.startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:" + c.getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (Exception ignored) {}
    }
    static final String EXTRA_APPSETTINGS = "zt_appsettings";
    // Xiaomi (HyperOS / MIUI): its own battery saver closes MixUp after a pause.
    // Said once to whoever installs MixUp, and once to whoever updates to this
    // version (its own key), never again: a notification that opens MixUp's
    // page in the settings, where the battery saver is turned off
    private static void xiaomiNotice(Context ctx) {
        try {
            android.content.SharedPreferences p = ctx.getSharedPreferences("avisos", Context.MODE_PRIVATE);
            if (!xiaomi() || p.getBoolean("xiaomi2", false)) return;
            p.edit().putBoolean("xiaomi2", true).putBoolean("autostart", true).apply();
            String lang = java.util.Locale.getDefault().getLanguage();
            String title = lang.equals("ca") ? "Xiaomi: treu l'estalvi de bateria a MixUp" : lang.equals("es") ? "Xiaomi: quita el ahorro de batería a MixUp" : "Xiaomi: turn off battery saver for MixUp";
            String text = lang.equals("ca")
                ? "Si no, Xiaomi tanca MixUp una estona després de pausar i el play dels auriculars no el desperta. Toca aquí: Estalvi de bateria → Sense restriccions, i activa Inici automàtic."
                : lang.equals("es")
                ? "Si no, Xiaomi cierra MixUp un rato después de pausar y el play de los cascos no lo despierta. Toca aquí: Ahorro de batería → Sin restricciones, y activa Inicio automático."
                : "Otherwise Xiaomi closes MixUp a while after pausing and the headphones' play won't wake it. Tap here: Battery saver → No restrictions, and turn on Autostart.";
            android.app.NotificationManager nm = ctx.getSystemService(android.app.NotificationManager.class);
            String ch = "avisos";
            if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(ch) == null)
                nm.createNotificationChannel(new android.app.NotificationChannel(ch, "Avisos", android.app.NotificationManager.IMPORTANCE_DEFAULT));
            Intent open = new Intent(ctx, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK).putExtra(EXTRA_APPSETTINGS, true);
            android.app.PendingIntent pi = android.app.PendingIntent.getActivity(ctx, 15, open, android.app.PendingIntent.FLAG_IMMUTABLE | android.app.PendingIntent.FLAG_UPDATE_CURRENT);
            android.app.Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new android.app.Notification.Builder(ctx, ch) : new android.app.Notification.Builder(ctx);
            b.setSmallIcon(R.drawable.ic_stat_mixup).setContentTitle(title).setContentText(text)
                    .setStyle(new android.app.Notification.BigTextStyle().bigText(text))
                    .setContentIntent(pi).setAutoCancel(true);
            nm.notify(16, b.build());
        } catch (Exception ignored) {}
    }
    private static void autostartNotice(Context ctx) {
        if (xiaomi()) { xiaomiNotice(ctx); return; }
        try {
            android.content.SharedPreferences p = ctx.getSharedPreferences("avisos", Context.MODE_PRIVATE);
            if (!strictPhone() || p.getBoolean("autostart", false)) return;
            p.edit().putBoolean("autostart", true).apply();
            String lang = java.util.Locale.getDefault().getLanguage();
            String title = lang.equals("ca") ? "Deixa que MixUp s'obri sol" : lang.equals("es") ? "Deja que MixUp se abra solo" : "Let MixUp start by itself";
            String text = lang.equals("ca")
                ? "En aquest mòbil el sistema tanca les apps en segon pla. Activa «Inici automàtic» per a MixUp i posa la bateria a «Sense restriccions», perquè el play dels auriculars l'obri i la música no es talli. Toca aquí per obrir-ho."
                : lang.equals("es")
                ? "En este móvil el sistema cierra las apps en segundo plano. Activa «Inicio automático» para MixUp y pon la batería en «Sin restricciones», para que el play de los cascos lo abra y la música no se corte. Toca aquí para abrirlo."
                : "On this phone the system closes apps in the background. Turn on «Autostart» for MixUp and set its battery to «Unrestricted», so the headphones' play opens it and the music isn't cut. Tap here to open it.";
            android.app.NotificationManager nm = ctx.getSystemService(android.app.NotificationManager.class);
            String ch = "avisos";
            if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(ch) == null)
                nm.createNotificationChannel(new android.app.NotificationChannel(ch, "Avisos", android.app.NotificationManager.IMPORTANCE_DEFAULT));
            Intent open = new Intent(ctx, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK).putExtra(EXTRA_AUTOSTART, true);
            android.app.PendingIntent pi = android.app.PendingIntent.getActivity(ctx, 13, open, android.app.PendingIntent.FLAG_IMMUTABLE | android.app.PendingIntent.FLAG_UPDATE_CURRENT);
            android.app.Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new android.app.Notification.Builder(ctx, ch) : new android.app.Notification.Builder(ctx);
            b.setSmallIcon(R.drawable.ic_stat_mixup).setContentTitle(title).setContentText(text)
                    .setStyle(new android.app.Notification.BigTextStyle().bigText(text))
                    .setContentIntent(pi).setAutoCancel(true);
            nm.notify(14, b.build());
        } catch (Exception ignored) {}
    }
    /** The system's own screen for it (each brand has its own); if none opens, MixUp's app info. */
    static void openAutostart(android.app.Activity a) {
        for (String[] c : AUTOSTART) {
            try {
                a.startActivity(new Intent().setComponent(new android.content.ComponentName(c[0], c[1])).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                return;
            } catch (Exception ignored) {}
        }
        try {
            a.startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:" + a.getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (Exception ignored) {}
    }

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        current = new WeakReference<>(this);
        app = getApplicationContext();
        boolean wake = getIntent().getBooleanExtra(MediaButtonReceiver.EXTRA_AUTOPLAY, false);

        if (web != null) {
            // the player kept running: show it again, as it was
            webCtx.setBaseContext(this);
            if (web.getParent() instanceof ViewGroup) ((ViewGroup) web.getParent()).removeView(web);
            setContentView(web);
            restoreWindow();
            if (wake) remote("play");
            if (getIntent().getBooleanExtra(EXTRA_AUTOSTART, false)) openAutostart(this);
            if (getIntent().getBooleanExtra(EXTRA_APPSETTINGS, false)) openAppSettings(this);
            takeShare(getIntent());
            askPermissions();
            return;
        }
        autoplay = wake;
        boolean wasPlaying = false;
        // Android closed all of MixUp while it was playing (low memory) and
        // you open it again right after: the music goes on, it doesn't wait
        // paused (only if it was playing a few minutes ago at most)
        if (!autoplay) {
            try {
                android.content.SharedPreferences p = getSharedPreferences("playback", MODE_PRIVATE);
                if (p.getBoolean("playing", false) && System.currentTimeMillis() - p.getLong("at", 0) < 5 * 60_000L) {
                    autoplay = true;
                    wasPlaying = true;
                }
            } catch (Exception ignored) {}
        }
        takeShare(getIntent());

        bootCore(this);
        if (wasPlaying) Diag.log("cerrada mientras sonaba: sigue sonando");
        setContentView(web);

        askPermissions();
        if (getIntent().getBooleanExtra(EXTRA_AUTOSTART, false)) openAutostart(this);
        if (getIntent().getBooleanExtra(EXTRA_APPSETTINGS, false)) openAppSettings(this);
        // a while after the first start (once the notifications permission is answered)
        final Context c = getApplicationContext();
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> autostartNotice(c), 20000);
    }

    private void askPermissions() {
        List<String> need = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= 33) {
            need.add(Manifest.permission.READ_MEDIA_AUDIO);
            need.add(Manifest.permission.POST_NOTIFICATIONS);
        } else {
            need.add(Manifest.permission.READ_EXTERNAL_STORAGE);
            if (Build.VERSION.SDK_INT <= 28) need.add(Manifest.permission.WRITE_EXTERNAL_STORAGE);
        }
        List<String> missing = new ArrayList<>();
        for (String p : need) if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) missing.add(p);
        if (!missing.isEmpty()) requestPermissions(missing.toArray(new String[0]), REQ_PERMS);
    }

    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code, perms, results);
        if (code == REQ_CAMERA && camRequest != null) {
            if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED)
                camRequest.grant(new String[]{android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else camRequest.deny();
            camRequest = null;
            return;
        }
        for (int i = 0; i < perms.length; i++) {
            boolean audio = perms[i].equals(Manifest.permission.READ_MEDIA_AUDIO) || perms[i].equals(Manifest.permission.READ_EXTERNAL_STORAGE);
            if (audio && results[i] == PackageManager.PERMISSION_GRANTED) js("window.ztReload && ztReload()");
        }
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == REQ_DELETE) {
            js("window.dispatchEvent(new CustomEvent('ztdeleted',{detail:{ok:" + (res == RESULT_OK) + "}}))");
            return;
        }
        if (req == REQ_FILE && fileCallback != null) {
            fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data));
            fileCallback = null;
        }
    }

    // Back closes panels first; on the main screen it sends the app to the
    // background instead of closing it, so the music keeps going.
    @Override public void onBackPressed() {
        web.evaluateJavascript("window.ztBack ? String(ztBack()) : 'false'", v -> {
            if (v != null && v.contains("true")) return;
            // a YouTube song playing: it goes on in a small floating window
            if (!enterPip()) moveTaskToBack(true);
        });
    }

    /**
     * Back to the app. If the page is dead, or a page made again with the
     * screen off never got going, what's left is a dark or frozen screen: it's
     * made again now, with the window showing (only then: a page made in the
     * background may not load, and that was a song stopped halfway).
     */
    @Override protected void onResume() {
        live = new java.lang.ref.WeakReference<>(this);
        super.onResume();
        Diag.log("app a la vista");
        // the app is open: the «Toca para seguir escuchando» notice (id 8) has done its job
        try { getSystemService(android.app.NotificationManager.class).cancel(8); } catch (Exception ignored) {}
        final WebView w = web;
        if (w == null) return;
        // (gdrive-now.js: back in front, a look at where the other devices are)
        try { w.evaluateJavascript("try{window.ztAppShown&&ztAppShown()}catch(e){}", null); } catch (Exception ignored) {}
        if (w.getParent() == null) setContentView(w);
        w.requestLayout();
        w.invalidate();
        final String[] got = {null};
        try { w.evaluateJavascript("typeof ZT", v -> got[0] = v == null ? "null" : v); } catch (Exception e) { return; }
        main.postDelayed(() -> {
            if (web != w || current.get() != this || isFinishing() || !hasWindowFocus()) return;
            // (a page just made is still loading: not judged yet)
            if (android.os.SystemClock.elapsedRealtime() - webBornAt < 25_000) return;
            if (got[0] == null || !got[0].contains("object")) {
                Diag.log("la página no responde al volver (" + got[0] + "): se rehace");
                rebirth(w);
            }
        }, 8000);
    }

    @Override protected void onStop() {
        super.onStop();
        Diag.log("app en segundo plano (sonando: " + PlaybackService.isPlaying() + ")");
        // «Seguir donde lo dejaste» (web/plugins/gdrive-now.js): where you are, to Drive now
        try { if (web != null) web.evaluateJavascript("try{window.ztAppHidden&&ztAppHidden()}catch(e){}", null); } catch (Exception ignored) {}
    }

    @Override protected void onDestroy() {
        if (fileCallback != null) { fileCallback.onReceiveValue(null); fileCallback = null; }
        if (current.get() == this) current = new WeakReference<>(null);
        if (web != null) {
            // the window goes, the player stays (if something is playing; if
            // not, PlaybackService.onTaskRemoved / shutdown() ends it)
            if (web.getParent() instanceof ViewGroup) ((ViewGroup) web.getParent()).removeView(web);
            webCtx.setBaseContext(app);
            if (!PlaybackService.isRunning()) shutdown();
        }
        super.onDestroy();
    }

    /** Stop the player for good: nothing playing and no window. */
    static void shutdown() {
        main.post(() -> {
            if (current.get() != null || web == null) return;
            setPauseOnUnplug(false);
            if (installDone != null) try { app.unregisterReceiver(installDone); } catch (Exception ignored) {}
            installDone = null;
            PlaybackService.stop(app);
            if (server != null) server.stop();
            web.destroy();
            web = null; webCtx = null; server = null; library = null;
        });
    }

    /** "Cerrar" in the notification: stop the music, close the window, end the app. */
    static volatile boolean quitting;
    static void quit() {
        quitting = true;
        // closed on purpose: Android shouldn't bring it back by itself
        try { app.getSharedPreferences("playback", Context.MODE_PRIVATE).edit().putBoolean("playing", false).commit(); } catch (Exception ignored) {}
        main.post(() -> {
            try { if (web != null) web.evaluateJavascript("try{ztRemote('pause')}catch(e){}", null); } catch (Exception ignored) {}
            MainActivity a = current.get();
            if (a != null) a.finishAndRemoveTask();
            PlaybackService.stop(app);
            // a moment for the page to save where it was, then for good
            main.postDelayed(() -> {
                current = new WeakReference<>(null);
                shutdown();
                main.postDelayed(() -> android.os.Process.killProcess(android.os.Process.myPid()), 400);
            }, 500);
        });
    }

    /** Notification / lock screen / headphone buttons → the page. */
    static void remote(String cmd) { remote(cmd, null); }
    static void remote(String cmd, String from) {
        Diag.log("botón: " + cmd + (from != null ? " (" + from + ")" : ""));
        // With the screen off and the music paused nothing keeps the CPU awake:
        // a "play" from the headphones would reach the page and the phone go
        // back to sleep before the sound starts. Awake for a few seconds, until
        // the page says it's playing (then PlaybackService holds it).
        if (!cmd.equals("pause") && app != null) {
            try {
                if (cmdLock == null) {
                    cmdLock = ((android.os.PowerManager) app.getSystemService(Context.POWER_SERVICE)).newWakeLock(android.os.PowerManager.PARTIAL_WAKE_LOCK, "zentor:button");
                    cmdLock.setReferenceCounted(false);
                }
                cmdLock.acquire(8000);
            } catch (Exception ignored) {}
        }
        js("window.ztRemote && ztRemote(" + JSONObject.quote(cmd) + ")");
    }
    private static android.os.PowerManager.WakeLock cmdLock;

    private static void js(String code) { main.post(() -> { if (web != null) web.evaluateJavascript(code, null); }); }

    private static void setPauseOnUnplug(boolean on) {
        if (on && noisy == null) {
            noisy = new BroadcastReceiver() {
                @Override public void onReceive(Context c, Intent i) { remote("pause", "auriculares/Bluetooth desconectados"); }
            };
            IntentFilter f = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
            if (Build.VERSION.SDK_INT >= 33) app.registerReceiver(noisy, f, Context.RECEIVER_NOT_EXPORTED);
            else app.registerReceiver(noisy, f);
        } else if (!on && noisy != null) {
            try { app.unregisterReceiver(noisy); } catch (Exception ignored) {}
            noisy = null;
        }
    }

    /* ---- picture-in-picture: YouTube only lets its songs play with the video
       on screen, so leaving MixUp while one plays shrinks the window into a
       small floating one instead of pausing it. */
    private static volatile boolean ytPlaying;

    private static android.app.PictureInPictureParams pipParams() {
        android.app.PictureInPictureParams.Builder b = new android.app.PictureInPictureParams.Builder()
                .setAspectRatio(new android.util.Rational(16, 9));
        // Android 12+: going home with a gesture enters it by itself, smoothly
        if (Build.VERSION.SDK_INT >= 31) b.setAutoEnterEnabled(ytPlaying).setSeamlessResizeEnabled(false);
        return b.build();
    }

    static void setYtPlaying(boolean on) {
        ytPlaying = on;
        if (Build.VERSION.SDK_INT < 26) return;
        withWindow(a -> { try { a.setPictureInPictureParams(pipParams()); } catch (Exception ignored) {} });
    }

    private boolean enterPip() {
        if (!ytPlaying || Build.VERSION.SDK_INT < 26 || isInPictureInPictureMode()) return false;
        if (!getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) return false;
        try { return enterPictureInPictureMode(pipParams()); } catch (Exception e) { return false; }
    }

    @Override protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (Build.VERSION.SDK_INT < 31) enterPip();
    }

    @Override public void onPictureInPictureModeChanged(boolean pip, Configuration c) {
        super.onPictureInPictureModeChanged(pip, c);
        js("window.ztPip && ztPip(" + pip + ")");
    }

    @Override public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        // light / dark of the device changed: the page may follow it
        js("window.ztSystemTheme && ztSystemTheme()");
    }

    /* ---- the window's look (status / navigation bar, keep screen on) */

    private void restoreWindow() {
        if (barHex != null) applyBars(this, barHex, barLight);
        if (statusHex != null) applyStatus(this, statusHex, statusLight);
        if (edge) applyEdge(this, true, edgeLight);
        if (keepOn) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    private static void applyBars(Activity a, String hex, boolean light) {
        try {
            int c = Color.parseColor(hex.trim());
            Window w = a.getWindow();
            if (!edge) w.setStatusBarColor(c);
            w.setNavigationBarColor(c);
            View d = w.getDecorView();
            int f = d.getSystemUiVisibility();
            int lightFlags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
                    | (Build.VERSION.SDK_INT >= 26 ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0);
            if (edge) lightFlags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR; // the page decides those (setEdge)
            d.setSystemUiVisibility(light ? (f | lightFlags) : (f & ~lightFlags));
            if (web != null) web.setBackgroundColor(c);
        } catch (Exception ignored) {
        }
    }

    /** The page under the status bar (only the status bar: not the buttons at the bottom). */
    private static void applyEdge(Activity a, boolean on, boolean lightIcons) {
        try {
            Window w = a.getWindow();
            View d = w.getDecorView();
            int f = d.getSystemUiVisibility();
            int lay = View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN;
            if (on) {
                w.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
                w.setStatusBarColor(Color.TRANSPARENT);
                if (Build.VERSION.SDK_INT >= 29) w.setStatusBarContrastEnforced(false);
                f |= lay;
                f = lightIcons ? (f | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR) : (f & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
            } else {
                f &= ~lay;
                if (barHex != null) w.setStatusBarColor(Color.parseColor(barHex.trim()));
            }
            d.setSystemUiVisibility(f);
        } catch (Exception ignored) {}
    }

    private static void applyStatus(Activity a, String hex, boolean light) {
        try {
            Window w = a.getWindow();
            w.setStatusBarColor(Color.parseColor(hex.trim()));
            View d = w.getDecorView();
            int f = d.getSystemUiVisibility();
            d.setSystemUiVisibility(light ? (f | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR) : (f & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR));
        } catch (Exception ignored) {
        }
    }

    /**
     * The direct Google sign-in (GoogleAccount): Google's page in the system
     * browser, as a Custom Tab when the browser has them (Chrome, Edge,
     * Samsung Internet, Firefox…), else a normal tab. Never inside the WebView
     * (Google blocks those). Custom Tabs without androidx.browser: an
     * ACTION_VIEW with the EXTRA_SESSION extra (a null binder) is what the
     * library sends too; a browser without them just ignores the extras.
     * Started from the window when there is one, so the tab sits on top of
     * MixUp's task and bringToFront() closes it.
     */
    static boolean openAuthPage(String url) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE);
        android.os.Bundle ex = new android.os.Bundle();
        ex.putBinder("android.support.customtabs.extra.SESSION", null);
        i.putExtras(ex);
        i.putExtra("android.support.customtabs.extra.TITLE_VISIBILITY", 1); // (show the page's title: accounts.google.com)
        final boolean[] ok = {false};
        java.util.concurrent.CountDownLatch done = new java.util.concurrent.CountDownLatch(1);
        main.post(() -> {
            try {
                MainActivity a = current.get();
                if (a != null && !a.isFinishing()) a.startActivity(i);
                else app.startActivity(new Intent(i).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                ok[0] = true;
            } catch (Exception e) {
                // (no browser that takes Custom Tabs this way: the plain one)
                try { app.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); ok[0] = true; }
                catch (Exception e2) { Diag.log("google: no hay navegador para iniciar sesión"); }
            }
            done.countDown();
        });
        try { done.await(3, java.util.concurrent.TimeUnit.SECONDS); } catch (InterruptedException ignored) {}
        return ok[0];
    }

    /**
     * Signed in: MixUp back in front (singleTask: the Custom Tab above it
     * closes). Android allows it because MixUp's activity is in the back stack
     * of the task in front; if it doesn't, the browser's page has a «Volver a
     * MixUp» button (an intent:// to the mixup://google-login deep link).
     */
    static void bringToFront() {
        main.post(() -> {
            try {
                app.startActivity(new Intent(app, MainActivity.class)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP));
            } catch (Exception ignored) {}
        });
    }

    /** Runs on the main thread with the window, if there is one. */
    private static void withWindow(java.util.function.Consumer<MainActivity> f) {
        main.post(() -> { MainActivity a = current.get(); if (a != null && !a.isFinishing()) f.accept(a); });
    }

    /* ---- launcher icons, one activity-alias each in the manifest. The first
       one is the one enabled by default. */
    static final String[] ICONS = {"mixup", "mixstack", "mixblend", "mixstep", "mixeq", "mixm", "wave", "zr", "ransom", "disc", "mono", "play", "frame", "legacy"};

    private static boolean iconOn(PackageManager pm, String n) {
        int st = pm.getComponentEnabledSetting(new ComponentName(app, app.getPackageName() + ".Icon_" + n));
        if (st == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT) return n.equals(ICONS[0]);
        return st == PackageManager.COMPONENT_ENABLED_STATE_ENABLED;
    }

    private static void setIcon(PackageManager pm, String n, boolean on) {
        pm.setComponentEnabledSetting(new ComponentName(app, app.getPackageName() + ".Icon_" + n),
                on ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                PackageManager.DONT_KILL_APP);
    }

    /** Switch the launcher icon. Enables the new one before disabling the old
     *  so there's always a launcher entry; does nothing if it's already set. */
    static void setAppIcon(String name) {
        boolean known = false;
        for (String n : ICONS) known |= n.equals(name);
        if (!known) name = ICONS[0];
        PackageManager pm = app.getPackageManager();
        try {
            if (!iconOn(pm, name)) setIcon(pm, name, true);
            for (String n : ICONS) if (!n.equals(name) && iconOn(pm, n)) setIcon(pm, n, false);
        } catch (Exception ignored) {}
    }

    /* ---- updates: GitHub builds the APK on every change and publishes it
       with a version.txt ("<versionCode> <sha256>"). New one → download it
       with the system's download manager and offer Android's installer. */
    private static final String UPDATE_BASE = "https://github.com/luckicla/zentor/releases/download/android-latest/";
    private static java.io.File updateFile;
    private static volatile long updateFor, updateStarted;
    private static volatile PlaybackService.State lastNow;
    private static volatile boolean updating;

    private static long myVersion() {
        try {
            android.content.pm.PackageInfo pi = app.getPackageManager().getPackageInfo(app.getPackageName(), 0);
            return Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
        } catch (Exception e) { return 0; }
    }

    static void checkUpdate(boolean download) {
        new Thread(() -> {
            try {
                // never an old answer kept somewhere on the way
                java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(UPDATE_BASE + "version.txt?t=" + System.currentTimeMillis()).openConnection();
                c.setUseCaches(false);
                c.setRequestProperty("Cache-Control", "no-cache");
                c.setConnectTimeout(10_000);
                c.setReadTimeout(10_000);
                String line;
                try (java.io.BufferedReader r = new java.io.BufferedReader(new java.io.InputStreamReader(c.getInputStream()))) { line = r.readLine(); }
                c.disconnect();
                String[] parts = line.trim().split("\\s+");
                long latest = Long.parseLong(parts[0]);
                String sha = parts.length > 1 ? parts[1].toLowerCase() : "";
                long mine = myVersion();
                js("window.ztUpdateInfo && ztUpdateInfo(" + mine + "," + latest + ")");
                if (latest > mine && download) downloadUpdate(latest, sha);
            } catch (Exception ignored) {
                // offline, or GitHub not reachable: try again next time
            }
        }).start();
    }

    /* The APK is downloaded by MixUp itself (the system's download manager
       could sit "pending" forever without saying anything), checked against
       the sha256 and kept in the app's cache. Runs on a background thread. */
    private static void downloadUpdate(long n, String sha) {
        java.io.File dir = new java.io.File(app.getCacheDir(), "update");
        java.io.File f = new java.io.File(dir, "MixUp-" + n + ".apk");
        if (f.isFile() && f.length() > 0 && (sha.isEmpty() || sha.equals(sha256(f)))) {
            updateFile = f; js("window.ztUpdateReady && ztUpdateReady(" + n + ")"); return;
        }
        synchronized (MainActivity.class) {
            if (updating && n <= updateFor && System.currentTimeMillis() - updateStarted < 10 * 60_000) return;
            updating = true; updateFor = n; updateStarted = System.currentTimeMillis();
        }
        java.io.File part = new java.io.File(dir, "MixUp-" + n + ".part");
        try {
            dir.mkdirs();
            java.io.File[] olds = dir.listFiles();
            if (olds != null) for (java.io.File o : olds) if (!o.equals(part)) o.delete();
            java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(UPDATE_BASE + "MixUp.apk?t=" + n).openConnection();
            c.setInstanceFollowRedirects(true);
            c.setUseCaches(false);
            c.setConnectTimeout(15_000);
            c.setReadTimeout(30_000);
            // GitHub sends it on to its file server (another host): follow by hand if needed
            for (int hop = 0; hop < 5; hop++) {
                int code = c.getResponseCode();
                if (code < 300 || code >= 400) break;
                String loc = c.getHeaderField("Location");
                c.disconnect();
                c = (java.net.HttpURLConnection) new java.net.URL(new java.net.URL(c.getURL(), loc).toString()).openConnection();
                c.setConnectTimeout(15_000);
                c.setReadTimeout(30_000);
            }
            if (c.getResponseCode() != 200) throw new java.io.IOException("HTTP " + c.getResponseCode());
            long total = c.getContentLengthLong(), got = 0;
            int lastPct = -1;
            try (java.io.InputStream in = c.getInputStream(); java.io.OutputStream out = new java.io.FileOutputStream(part)) {
                byte[] buf = new byte[64 * 1024];
                for (int k; (k = in.read(buf)) > 0; ) {
                    out.write(buf, 0, k); got += k;
                    int pct = total > 0 ? (int) (got * 100 / total) : -1;
                    if (pct != lastPct && pct % 5 == 0) { lastPct = pct; js("window.ztUpdateProgress && ztUpdateProgress(" + n + "," + pct + ")"); }
                }
            }
            c.disconnect();
            if (!sha.isEmpty() && !sha.equals(sha256(part))) throw new java.io.IOException("sha256");
            if (!part.renameTo(f)) throw new java.io.IOException("rename");
            updateFile = f;
            js("window.ztUpdateReady && ztUpdateReady(" + n + ")");
        } catch (Exception e) {
            part.delete();
            js("window.ztUpdateFailed && ztUpdateFailed(" + n + ")");
        } finally {
            updating = false;
        }
    }

    private static String sha256(java.io.File f) {
        try (java.io.InputStream in = new java.io.FileInputStream(f)) {
            java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
            byte[] buf = new byte[64 * 1024];
            for (int k; (k = in.read(buf)) > 0; ) md.update(buf, 0, k);
            StringBuilder sb = new StringBuilder();
            for (byte x : md.digest()) sb.append(String.format("%02x", x));
            return sb.toString();
        } catch (Exception e) { return ""; }
    }

    private static final String INSTALL_ACTION = "com.zentor.player.INSTALL_STATUS";
    private static BroadcastReceiver installDone;

    /* Installs with Android's PackageInstaller: no file sharing between apps,
       Android just asks "¿Actualizar MixUp?". */
    private void installUpdate() {
        java.io.File f = updateFile;
        if (f == null || !f.isFile()) { js("ZT.toast('Descargando la actualización…')"); checkUpdate(true); return; }
        if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            // first time: Android has to allow MixUp to install apps
            try {
                startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
                js("ZT.toast('Permite instalar apps a MixUp y vuelve a pulsar Instalar', 5000)");
            } catch (Exception ignored) {}
            return;
        }
        new Thread(() -> {
            try {
                android.content.pm.PackageInstaller pi = app.getPackageManager().getPackageInstaller();
                android.content.pm.PackageInstaller.SessionParams sp = new android.content.pm.PackageInstaller.SessionParams(android.content.pm.PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                sp.setAppPackageName(app.getPackageName());
                if (Build.VERSION.SDK_INT >= 31) sp.setRequireUserAction(android.content.pm.PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
                // MixUp becomes the one that updates MixUp: from then on, its updates go in without asking
                if (Build.VERSION.SDK_INT >= 34) sp.setRequestUpdateOwnership(true);
                int sid = pi.createSession(sp);
                try (android.content.pm.PackageInstaller.Session ss = pi.openSession(sid)) {
                    try (java.io.InputStream in = new java.io.FileInputStream(f); java.io.OutputStream out = ss.openWrite("MixUp.apk", 0, f.length())) {
                        byte[] buf = new byte[64 * 1024];
                        for (int k; (k = in.read(buf)) > 0; ) out.write(buf, 0, k);
                        ss.fsync(out);
                    }
                    main.post(() -> {
                        if (installDone == null) {
                            installDone = new BroadcastReceiver() {
                                @Override public void onReceive(Context ctx, Intent i) {
                                    int st = i.getIntExtra(android.content.pm.PackageInstaller.EXTRA_STATUS, -999);
                                    if (st == android.content.pm.PackageInstaller.STATUS_PENDING_USER_ACTION) {
                                        Intent confirm = i.getParcelableExtra(Intent.EXTRA_INTENT);
                                        if (confirm != null) { confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); try { app.startActivity(confirm); } catch (Exception ignored) {} }
                                    } else if (st != android.content.pm.PackageInstaller.STATUS_SUCCESS) {
                                        js("ZT.toast('No se pudo instalar la actualización', 4000)");
                                    }
                                }
                            };
                            IntentFilter flt = new IntentFilter(INSTALL_ACTION);
                            if (Build.VERSION.SDK_INT >= 33) app.registerReceiver(installDone, flt, Context.RECEIVER_EXPORTED);
                            else app.registerReceiver(installDone, flt);
                        }
                    });
                    Intent cb = new Intent(INSTALL_ACTION).setPackage(app.getPackageName());
                    int fl = android.app.PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? android.app.PendingIntent.FLAG_MUTABLE : 0);
                    android.app.PendingIntent pend = android.app.PendingIntent.getBroadcast(app, sid, cb, fl);
                    Thread.sleep(150); // the receiver above is registered on the main thread
                    ss.commit(pend.getIntentSender());
                }
            } catch (Exception e) {
                js("ZT.toast('No se pudo instalar la actualización', 4000)");
            }
        }).start();
    }

    /** Called from the page. Works with or without the window. */
    private static class Bridge {
        /** True once if the app was opened by a headphone "play". */
        /** "Pixel 7", to tell the PC which phone this is. */
        @JavascriptInterface public String deviceName() {
            String m = Build.MODEL == null ? "Móvil" : Build.MODEL;
            String b = Build.MANUFACTURER == null ? "" : Build.MANUFACTURER;
            return m.toLowerCase().startsWith(b.toLowerCase()) || b.isEmpty() ? m : b.substring(0, 1).toUpperCase() + b.substring(1) + " " + m;
        }

        // the songs' own port (LocalServer.handleMedia; 0: through the main one)
        @JavascriptInterface public int mediaPort() { LocalServer s = server; return s != null ? s.mediaPort : 0; }
        // the server's requests running now, for the diary when a song doesn't come
        @JavascriptInterface public String serverState() { LocalServer s = server; return s != null ? s.serverState() : "sin servidor"; }
        @JavascriptInterface public String consumeShared() { String s = shared; shared = null; return s == null ? "" : s; }
        @JavascriptInterface public boolean consumeAutoplay() { boolean a = autoplay; autoplay = false; return a; }
        /** The version just installed by an update, once ("" otherwise). */
        @JavascriptInterface public String consumeUpdated() { return UpdatedReceiver.consume(app); }
        @JavascriptInterface public void checkUpdate(boolean download) { MainActivity.checkUpdate(download); }
        @JavascriptInterface public void installUpdate() { withWindow(MainActivity::installUpdate); }

        @JavascriptInterface public void setAppIcon(String name) { main.post(() -> MainActivity.setAppIcon(name)); }

        // Vibration with a feel for each thing (see haptic() in app.js);
        // power 0.1..1 scales how strong it is.
        /** Is the phone's battery saver on? (the DJ steps aside then) */
        @JavascriptInterface public boolean isPowerSave() {
            try { return ((android.os.PowerManager) app.getSystemService(Context.POWER_SERVICE)).isPowerSaveMode(); }
            catch (Exception e) { return false; }
        }

        /** Mobile data or another network that costs (the DJ's «Solo con WiFi»). Unknown: false. */
        @JavascriptInterface public boolean isMetered() {
            try { return ((android.net.ConnectivityManager) app.getSystemService(Context.CONNECTIVITY_SERVICE)).isActiveNetworkMetered(); }
            catch (Exception e) { return false; }
        }

        /** A plain notice in the notification shade (tapping it opens MixUp). */
        @JavascriptInterface public void notice(String title, String text) {
            main.post(() -> {
                try {
                    android.app.NotificationManager nm = app.getSystemService(android.app.NotificationManager.class);
                    String ch = "avisos";
                    if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(ch) == null) {
                        nm.createNotificationChannel(new android.app.NotificationChannel(ch, "Avisos", android.app.NotificationManager.IMPORTANCE_DEFAULT));
                    }
                    Intent open = new Intent(app, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
                    android.app.PendingIntent pi = android.app.PendingIntent.getActivity(app, 11, open, android.app.PendingIntent.FLAG_IMMUTABLE | android.app.PendingIntent.FLAG_UPDATE_CURRENT);
                    android.app.Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new android.app.Notification.Builder(app, ch) : new android.app.Notification.Builder(app);
                    b.setSmallIcon(R.drawable.ic_stat_mixup).setContentTitle(title).setContentText(text)
                            .setStyle(new android.app.Notification.BigTextStyle().bigText(text))
                            .setContentIntent(pi).setAutoCancel(true);
                    nm.notify(12, b.build());
                } catch (Exception ignored) {}
            });
        }

        /** The phone's media volume, 0..1 (for "Mejorar sonido" at low volume). */
        @JavascriptInterface public float systemVolume() {
            try {
                AudioManager am = (AudioManager) app.getSystemService(Context.AUDIO_SERVICE);
                int max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
                return max > 0 ? am.getStreamVolume(AudioManager.STREAM_MUSIC) / (float) max : 1f;
            } catch (Exception e) { return 1f; }
        }

        @JavascriptInterface public void vibrate(String kind, float power) {
            main.post(() -> Haptics.play(app, web, kind, power));
        }

        @JavascriptInterface public void haptic(String kind) {
            main.post(() -> { if (web != null) web.performHapticFeedback("long".equals(kind)
                    ? HapticFeedbackConstants.LONG_PRESS : HapticFeedbackConstants.KEYBOARD_TAP); });
        }

        @JavascriptInterface public void setKeepScreenOn(boolean on) {
            keepOn = on;
            withWindow(a -> {
                if (on) a.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else a.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }

        @JavascriptInterface public void setYtPlaying(boolean on) { MainActivity.setYtPlaying(on); }
        @JavascriptInterface public void setPauseOnUnplug(boolean on) { main.post(() -> MainActivity.setPauseOnUnplug(on)); }

        @JavascriptInterface public void diag(String what) { Diag.log("página: " + what); }

        /** For the diary: what kinds of sound are playing on the phone now (MixUp's own included). */
        @JavascriptInterface public String otherAudio() {
            try {
                android.media.AudioManager am = (android.media.AudioManager) app.getSystemService(Context.AUDIO_SERVICE);
                StringBuilder sb = new StringBuilder();
                if (am.getMode() == android.media.AudioManager.MODE_IN_CALL || am.getMode() == android.media.AudioManager.MODE_IN_COMMUNICATION) sb.append("llamada ");
                if (Build.VERSION.SDK_INT >= 26) {
                    for (android.media.AudioPlaybackConfiguration c : am.getActivePlaybackConfigurations()) {
                        int u = c.getAudioAttributes().getUsage();
                        String n;
                        switch (u) {
                            case android.media.AudioAttributes.USAGE_MEDIA: n = "música/vídeo"; break;
                            case android.media.AudioAttributes.USAGE_GAME: n = "juego"; break;
                            case android.media.AudioAttributes.USAGE_ASSISTANT:
                            case android.media.AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE: n = "asistente/navegador"; break;
                            case android.media.AudioAttributes.USAGE_VOICE_COMMUNICATION: n = "llamada"; break;
                            case android.media.AudioAttributes.USAGE_NOTIFICATION:
                            case android.media.AudioAttributes.USAGE_NOTIFICATION_RINGTONE:
                            case android.media.AudioAttributes.USAGE_NOTIFICATION_EVENT: n = "notificación"; break;
                            case android.media.AudioAttributes.USAGE_ALARM: n = "alarma"; break;
                            case android.media.AudioAttributes.USAGE_ASSISTANCE_SONIFICATION: n = "sonido del sistema"; break;
                            default: n = "uso " + u;
                        }
                        sb.append(n).append(' ');
                    }
                }
                return sb.toString().trim();
            } catch (Exception e) { return ""; }
        }

        /** Xiaomi (its own battery saver): the in-app notice, and MixUp's page in the settings */
        @JavascriptInterface public boolean isXiaomi() { return xiaomi(); }
        /** the phone's maker (each one hides its battery saver somewhere else) */
        @JavascriptInterface public String brand() { return (Build.MANUFACTURER + " " + Build.BRAND).toLowerCase(java.util.Locale.ROOT); }
        @JavascriptInterface public void openAppSettings() { withWindow(a -> MainActivity.openAppSettings(a)); }

        /** Ajustes → Móvil → «Que no se cierre»: is the battery without restrictions? */
        @JavascriptInterface public boolean keptAlive() {
            try { return ((android.os.PowerManager) app.getSystemService(Context.POWER_SERVICE)).isIgnoringBatteryOptimizations(app.getPackageName()); }
            catch (Exception e) { return true; }
        }
        /** ... ask for it (Android's own dialog); once it is, the brand's autostart screen */
        @JavascriptInterface public void keepAlive() {
            withWindow(a -> {
                if (!keptAlive()) {
                    try {
                        a.startActivity(new Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, android.net.Uri.parse("package:" + a.getPackageName())));
                        return;
                    } catch (Exception ignored) {
                        try { a.startActivity(new Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); return; } catch (Exception ignored2) {}
                    }
                }
                if (xiaomi()) MainActivity.openAppSettings(a);
                else if (strictPhone()) openAutostart(a);
            });
        }

        /** The Wrapped: a picture (PNG, base64) to WhatsApp, Instagram… */
        @JavascriptInterface public void shareImage(String b64, String text) {
            try {
                java.io.File dir = new java.io.File(app.getCacheDir(), "share");
                dir.mkdirs();
                java.io.File[] old = dir.listFiles();
                if (old != null) for (java.io.File o : old) o.delete();
                java.io.File f = new java.io.File(dir, "zentor-wrapped-" + System.currentTimeMillis() + ".png");
                try (java.io.FileOutputStream o = new java.io.FileOutputStream(f)) { o.write(android.util.Base64.decode(b64, android.util.Base64.DEFAULT)); }
                android.net.Uri u = ShareProvider.uriFor(f);
                withWindow(a -> {
                    Intent i = new Intent(Intent.ACTION_SEND).setType("image/png")
                            .putExtra(Intent.EXTRA_STREAM, u)
                            .putExtra(Intent.EXTRA_TEXT, text)
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    i.setClipData(android.content.ClipData.newRawUri("", u));
                    try { a.startActivity(Intent.createChooser(i, text).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)); } catch (Exception ignored) {}
                });
            } catch (Exception ignored) {}
        }
        /** The Wrapped: a link (to WhatsApp, a message…). */
        /** Compartir a song of the phone: the file itself (WhatsApp, Bluetooth, Drive…). */
        @JavascriptInterface public boolean shareSong(String id, String text) {
            MusicLibrary lib = library;
            MusicLibrary.Song s = lib == null ? null : lib.get(id);
            if (s == null || s.uri == null) return false;
            final android.net.Uri u = s.uri;
            final String mime = s.mime != null && s.mime.startsWith("audio/") ? s.mime : "audio/*";
            withWindow(a -> {
                Intent i = new Intent(Intent.ACTION_SEND).setType(mime)
                        .putExtra(Intent.EXTRA_STREAM, u)
                        .putExtra(Intent.EXTRA_TEXT, text)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                i.setClipData(android.content.ClipData.newRawUri("", u));
                try { a.startActivity(Intent.createChooser(i, "Compartir canción").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)); } catch (Exception ignored) {}
            });
            return true;
        }

        @JavascriptInterface public void shareText(String text) {
            withWindow(a -> {
                Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
                try { a.startActivity(Intent.createChooser(i, "Compartir")); } catch (Exception ignored) {}
            });
        }

        /** Ajustes → Móvil → Informe de fallos: the diary, to send it. */
        @JavascriptInterface public void shareDiag() {
            String ver = "?";
            try { ver = app.getPackageManager().getPackageInfo(app.getPackageName(), 0).versionName; } catch (Exception ignored) {}
            // newest first: the apps it's shared to cut long texts, and they kept
            // the oldest part (the report «stopped» days before what failed)
            String[] lines = Diag.tail(60_000).split("\n");
            StringBuilder sb = new StringBuilder("MixUp " + ver + " · Android " + Build.VERSION.RELEASE + " · " + Build.MANUFACTURER + " " + Build.MODEL + "\n(lo más reciente arriba)\n\n");
            for (int k = lines.length - 1; k >= 0; k--) if (!lines[k].isEmpty()) sb.append(lines[k]).append('\n');
            String txt = sb.toString();
            withWindow(a -> {
                Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain")
                        .putExtra(Intent.EXTRA_SUBJECT, "Informe de MixUp")
                        .putExtra(Intent.EXTRA_TEXT, txt);
                try { a.startActivity(Intent.createChooser(i, "Compartir el informe")); } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface public void nowPlaying(String json) {
            if (quitting) return; // closing: no notification again
            try {
                JSONObject j = new JSONObject(json);
                PlaybackService.State s = new PlaybackService.State();
                s.id = j.optString("id");
                s.title = j.optString("title", "MixUp");
                s.artist = j.optString("artist");
                s.album = j.optString("album");
                s.playing = j.optBoolean("playing");
                if (lastNow == null || lastNow.playing != s.playing) Diag.log(s.playing ? "suena" : "en pausa");
                s.liked = j.optBoolean("liked");
                s.shuffle = j.optBoolean("shuffle");
                s.repeat = j.optString("repeat", "off");
                s.durationMs = (long) (j.optDouble("duration", 0) * 1000);
                s.positionMs = (long) (j.optDouble("position", 0) * 1000);
                MusicLibrary lib = library;
                MusicLibrary.Song song = lib == null ? null : lib.get(s.id);
                if (song != null) s.cover = lib.coverBitmap(song);
                else if (s.id.startsWith("yt-") && s.id.length() == 14) {
                    // a YouTube song: its picture, square and as big as there is
                    // (fetched once, then it's kept; the notification gets it when it arrives)
                    String v = s.id.substring(3);
                    byte[] img = LocalServer.ytThumbCached(v);
                    if (img != null) s.cover = android.graphics.BitmapFactory.decodeByteArray(img, 0, img.length);
                    else new Thread(() -> {
                        byte[] b = LocalServer.ytThumb(v);
                        PlaybackService.State last = lastNow;
                        if (b == null || last == null || !s.id.equals(last.id) || last.cover != null) return;
                        last.cover = android.graphics.BitmapFactory.decodeByteArray(b, 0, b.length);
                        PlaybackService.update(app, last);
                    }, "yt-cover").start();
                }
                lastNow = s;
                PlaybackService.update(app, s);
            } catch (Exception ignored) {
            }
        }

        /** Ajustes → Widgets: whether the launcher can add a widget from inside MixUp (Android 8+, most launchers). */
        @JavascriptInterface public boolean widgetPinSupported() { return MixWidgets.pinSupported(app); }
        /** Asks the launcher to add a MixUp widget: small | medium | large | cover. False if it can't. */
        @JavascriptInterface public boolean pinWidget(String kind) { return MixWidgets.pin(app, kind); }
        /** How many MixUp widgets are on the home screens. */
        @JavascriptInterface public int widgetCount() { MixWidgets.forgetIds(); return MixWidgets.count(app); }

        @JavascriptInterface public boolean isNightMode() {
            return (app.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                    == Configuration.UI_MODE_NIGHT_YES;
        }

        /** The page draws behind the status bar, which becomes see-through. Returns its height in CSS px. */
        @JavascriptInterface public float setEdge(boolean on, boolean lightIcons) {
            edge = on; edgeLight = lightIcons;
            withWindow(a -> applyEdge(a, on, lightIcons));
            return statusBarHeight();
        }

        /** Height of the status bar in CSS px (0 if unknown). */
        @JavascriptInterface public float statusBarHeight() {
            try {
                int id = app.getResources().getIdentifier("status_bar_height", "dimen", "android");
                return id > 0 ? app.getResources().getDimensionPixelSize(id) / app.getResources().getDisplayMetrics().density : 0f;
            } catch (Exception e) { return 0f; }
        }

        /** Only the status bar (time, notifications), after setBarColor. */
        @JavascriptInterface public void setStatusColor(String hex, boolean light) {
            statusHex = hex; statusLight = light; edge = false;
            withWindow(a -> applyStatus(a, hex, light));
        }

        @JavascriptInterface public void setBarColor(String hex, boolean light) {
            barHex = hex; barLight = light; statusHex = null;
            withWindow(a -> applyBars(a, hex, light));
        }
    }
}

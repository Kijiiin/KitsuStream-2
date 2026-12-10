package app.kitsustream.mobile;

import android.app.Activity;
import android.graphics.Insets;
import android.graphics.Rect;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.Toast;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONArray;
import org.json.JSONObject;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import static app.kitsustream.mobile.EpisodeService.HOME;
import static app.kitsustream.mobile.PlaybackData.Next;
import static app.kitsustream.mobile.PlaybackData.Tracking;
import static app.kitsustream.mobile.PlaybackData.https;
import static app.kitsustream.mobile.PlaybackData.object;

public final class MainActivity extends Activity {
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private WebView home;
    private FrameLayout root;
    private long lastRemoteMove;
    private boolean browsingBack;
    private boolean expandedPlayer;
    private int playerOkKey = KeyEvent.KEYCODE_UNKNOWN;
    private boolean playerOkHeld;
    private static final long FULLSCREEN_HOLD_MS = 550;
    private final Runnable playerOkTimeout = this::commitPlayerHold;
    private LinearLayout playerPanel;
    private View fullscreenView;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private JavaScriptReplyProxy homeChannel;
    private PlayerControls controls;
    private PlaybackData.Outbox outbox;
    private Session session;
    private String completionOwner;
    private String mediaScript;
    private String tvScript;
    private boolean bridgesAvailable;

    private static final class Session {
        final WebView player;
        final Tracking tracking;
        final long startAt;
        boolean resumeReady;
        String frame;
        JavaScriptReplyProxy mediaChannel;
        double duration;
        long lastSeen;
        long position;
        long lastSaved;
        long lastWrite = SystemClock.elapsedRealtime();
        String requestId;
        String prompt;
        Next next;
        boolean dismissed;
        boolean manual;
        boolean completed;

        Session(WebView player, Tracking tracking, long startAt) {
            this.player = player;
            this.tracking = tracking;
            this.startAt = startAt;
            resumeReady = startAt <= 0;
        }
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setBackgroundDrawable(new ColorDrawable(PlayerControls.BACKGROUND));
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        else getWindow().getDecorView().setSystemUiVisibility(legacyLayout());
        root = new FrameLayout(this);
        root.setBackgroundColor(PlayerControls.BACKGROUND);
        root.setOnApplyWindowInsetsListener((view, insets) -> {

            if (isPlayerFullscreen()) {
                root.setPadding(0, 0, 0, 0);
            } else if (Build.VERSION.SDK_INT >= 30) {
                Insets safe = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                root.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            } else {
                root.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
        root.addOnLayoutChangeListener((view, l, t, r, b, ol, ot, or, ob) -> {
            if (controls != null && r - l != or - ol) controls.fitPrompt();
        });
        setContentView(root);

        outbox = new PlaybackData.Outbox(this);
        home = newWebView();
        try { tvScript = asset("remote-engine.js") + "\n" + asset("tv-layout.js"); }
        catch (IOException ignored) { tvScript = null; }
        if (tvScript != null && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(home, tvScript, Collections.singleton(HOME));
        }
        allowOnlyHttps(home, true);
        home.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onCreateWindow(WebView view, boolean dialog, boolean userGesture, Message message) {
                if (!userGesture || !isHome(Uri.parse(view.getUrl() == null ? "" : view.getUrl()))) return false;
                WebView popup = newWebView();
                popup.setWebViewClient(new WebViewClient() {
                    @Override public boolean shouldOverrideUrlLoading(WebView unused, WebResourceRequest request) {
                        String url = request.getUrl().toString();
                        ui.post(() -> {
                            popup.destroy();
                            if (https(url)) openPlayer(url, null, 0);
                        });
                        return true;
                    }
                });
                WebView.WebViewTransport transport = (WebView.WebViewTransport) message.obj;
                transport.setWebView(popup);
                message.sendToTarget();
                return true;
            }
        });
        home.getSettings().setSupportMultipleWindows(true);
        bridgesAvailable = WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)
                && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT);
        if (bridgesAvailable) {
            try {
                mediaScript = asset("player-observer.js");
                WebViewCompat.addWebMessageListener(home, "KitsuAndroid", Collections.singleton(HOME),
                        (view, message, origin, mainFrame, reply) -> {
                            if (view == home && mainFrame && isHome(origin)) handleHome(message.getData(), reply);
                        });
                WebViewCompat.addDocumentStartJavaScript(home, asset("kitsu-bridge.js"), Collections.singleton(HOME));
            } catch (IOException error) {
                bridgesAvailable = false;
            }
        }
        if (!bridgesAvailable) {
            Toast.makeText(this, "Aggiorna Android System WebView per usare salvataggio e ripresa.", Toast.LENGTH_LONG).show();
        }
        root.addView(home, fill());
        home.requestFocus();

        root.requestApplyInsets();
        if (HOME.endsWith(".example.invalid")) {
            home.loadDataWithBaseURL(null, "<meta name='viewport' content='width=device-width, initial-scale=1'>"
                    + "<body style='background:#14111d;color:#fbf5ff;font:16px sans-serif;padding:24px'>"
                    + "<h1>KitsuStream Mobile</h1><p>Imposta l’indirizzo Vercel del progetto mobile prima di compilare l’app.</p></body>",
                    "text/html", "UTF-8", null);
        } else if (state == null || home.restoreState(state) == null) home.loadUrl(HOME);
    }

    private WebView newWebView() {
        WebView view = new WebView(this);
        view.setBackgroundColor(PlayerControls.BACKGROUND);
        view.setFocusable(true);
        view.setFocusableInTouchMode(true);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        CookieManager.getInstance().setAcceptCookie(true);
        return view;
    }

    private void allowOnlyHttps(WebView view, boolean isSite) {
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView source, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                String url = request.getUrl().toString();
                if (!https(url)) return true;
                if (isSite && !isHome(request.getUrl())) {
                    openPlayer(url, null, 0);
                    return true;
                }
                return false;
            }

            @Override public void onPageFinished(WebView active, String url) {
                if (active == home && tvScript != null && isHome(Uri.parse(url))
                        && !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
                    active.evaluateJavascript(tvScript, null);
                }
            }

            @Override public void onPageStarted(WebView active, String url, android.graphics.Bitmap image) {
                if (active == home) {
                    homeChannel = null;
                    completionOwner = null;
                    refreshControls();
                }
            }
        });
    }

    private void handleHome(String text, JavaScriptReplyProxy reply) {
        if (text == null || text.length() > 20000 || !isHome(Uri.parse(home.getUrl() == null ? "" : home.getUrl()))) return;
        long id = 0;
        try {
            JSONObject request = new JSONObject(text);
            id = request.getLong("id");
            JSONArray args = request.getJSONArray("args");
            homeChannel = reply;
            Object value = null;
            switch (request.getString("method")) {
                case "open":
                    JSONObject options = args.getJSONObject(0);
                    String url = options.getString("url");
                    if (!https(url) || session != null) throw new IllegalStateException("Impossibile aprire il player.");
                    openPlayer(url, Tracking.parse(options.optJSONObject("tracking")), Math.max(0, options.optLong("startAt")));
                    break;
                case "read":
                    value = outbox.read(args.getString(0));
                    break;
                case "ack":
                    outbox.acknowledge(args.getString(0), args.getString(1), args.getString(2));
                    break;
                case "finishOwner":
                    String owner = args.isNull(0) ? null : args.optString(0);
                    completionOwner = owner != null && !owner.isEmpty() && owner.length() <= 128 ? owner : null;
                    refreshControls();
                    if (!canFinish(session) && controls != null) controls.hidePrompt();
                    break;
                case "finishResult":
                    finishResult(args.getString(0), args.getJSONObject(1));
                    break;
                default:
                    throw new IllegalArgumentException("Richiesta KitsuStream non valida.");
            }
            reply.postMessage(object("id", id, "value", value).toString());
        } catch (Exception error) {
            if (id > 0) reply.postMessage(object("id", id, "error", "Impossibile completare l’operazione.").toString());
        }
    }

    private void emit(String event, JSONObject value) {
        JavaScriptReplyProxy channel = homeChannel;
        if (channel == null) return;
        try { channel.postMessage(object("event", event, "value", value).toString()); }
        catch (RuntimeException ignored) { }
    }

    private void openPlayer(String url, Tracking tracking, long startAt) {
        if (session != null || !https(url)) return;
        WebView player = newWebView();
        Session current = new Session(player, tracking, startAt);
        session = current;
        allowOnlyHttps(player, false);
        player.setWebChromeClient(new WebChromeClient() {
            @Override public void onShowCustomView(View view, CustomViewCallback callback) {
                if (session != current || fullscreenView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                fullscreenView = view;
                fullscreenCallback = callback;
                root.addView(view, fill());
                syncFullscreenLayout();
                view.requestFocus();
            }

            @Override public void onHideCustomView() { exitFullscreen(); }
        });
        CookieManager.getInstance().setAcceptThirdPartyCookies(player, true);

        if (bridgesAvailable) {
            WebViewCompat.addWebMessageListener(player, "KitsuMedia", Collections.singleton("*"),
                    (source, message, origin, isMainFrame, reply) -> {
                        if (source == current.player && current == session && https(origin.toString())) {
                            sample(current, message.getData(), reply);
                        }
                    });
            WebViewCompat.addDocumentStartJavaScript(player, mediaScript, Collections.singleton("*"));
        }

        controls = new PlayerControls(this, root, this::closePlayer, this::openConfirm, this::advance,
                () -> mediaCommand("back"), () -> mediaCommand("toggle"), () -> mediaCommand("forward"), this::togglePlayerFullscreen);
        playerPanel = new LinearLayout(this);
        playerPanel.setOrientation(LinearLayout.VERTICAL);
        playerPanel.setBackgroundColor(PlayerControls.BACKGROUND);
        playerPanel.addView(controls.toolbar, new LinearLayout.LayoutParams(-1, -2));
        playerPanel.addView(player, new LinearLayout.LayoutParams(-1, 0, 1));
        root.addView(playerPanel, fill());
        refreshControls();
        if (tracking != null && tracking.isEpisode()) {
            network.execute(() -> {
                Next result = EpisodeService.next(tracking);
                ui.post(() -> {
                    if (session != current || result == null || current.next != null) return;
                    current.next = result;
                    refreshControls();
                    if (current.completed && !current.dismissed) showPrompt("next");
                });
            });
        }
        player.requestFocus();
        player.loadUrl(url);
    }

    private void sample(Session current, String message, JavaScriptReplyProxy reply) {
        if (message == null || message.length() > 1000) return;
        try {
            JSONObject sample = new JSONObject(message);
            String frame = sample.getString("frame");
            double duration = sample.getDouble("duration");
            double seconds = sample.getDouble("seconds");
            double minimum = current.tracking != null && current.tracking.isEpisode() ? 90 : 300;
            if (frame.isEmpty() || frame.length() > 80 || !Double.isFinite(duration) || duration < minimum ||
                    !Double.isFinite(seconds) || seconds < 0 || seconds > duration + 2) return;
            long time = SystemClock.elapsedRealtime();
            if (current.frame != null && !current.frame.equals(frame) && time - current.lastSeen < 2500 &&
                    duration <= current.duration) return;
            current.frame = frame;
            current.mediaChannel = reply;
            controls.updateMedia(sample.optBoolean("paused"));
            current.duration = duration;
            current.lastSeen = time;
            if (!current.resumeReady) {
                if (seconds >= current.startAt - 2 && duration > current.startAt) current.resumeReady = true;
                else if (seconds <= 12 && duration > current.startAt + 1) {
                    reply.postMessage(object("seek", current.startAt).toString());
                }
            }
            if (!current.resumeReady || !sample.optBoolean("started")) return;
            current.position = (long) seconds;
            if (sample.optBoolean("justPaused") || time - current.lastWrite >= 15000) save(current);
            if (!canFinish(current) || current.completed || current.dismissed || current.requestId != null) return;
            if (seconds >= duration * .95 && current.prompt == null) showPrompt("offer");
            if (seconds < duration * .95 && "offer".equals(current.prompt) && !current.manual) {
                controls.hidePrompt();
                current.prompt = null;
            }
        } catch (Exception ignored) { }
    }

    private void save(Session current) {
        if (current.tracking == null || current.position < 1 || current.position == current.lastSaved ||
                current.completed || current.requestId != null) return;
        if (outbox.save(current.tracking, current.position)) {
            current.lastSaved = current.position;
            current.lastWrite = SystemClock.elapsedRealtime();
            emit("progress", null);
        }
    }

    private boolean canFinish(Session current) {
        return current != null && current.tracking != null && current.tracking.owner.equals(completionOwner);
    }

    private void refreshControls() {
        if (session != null && controls != null) {
            controls.update(canFinish(session), session.completed, session.requestId != null, session.next);
        }
    }

    private void openConfirm() {
        Session current = session;
        if (!canFinish(current) || current.completed) return;
        current.dismissed = false;
        current.manual = true;
        showPrompt(current.requestId == null ? "offer" : "busy");
    }

    private void dismiss() {
        if (session == null) return;
        controls.hidePrompt();
        session.prompt = null;
        session.dismissed = true;
        session.manual = false;
    }

    private void confirm() {
        Session current = session;
        if (!canFinish(current) || current.completed || current.requestId != null || homeChannel == null) return;
        current.requestId = UUID.randomUUID().toString();
        String id = current.requestId;
        showPrompt("busy");
        refreshControls();
        emit("finish", object("requestId", id, "owner", current.tracking.owner, "target", current.tracking.target));
        ui.postDelayed(() -> {
            if (session == current && id.equals(current.requestId) && !current.dismissed) showPrompt("waiting");
        }, 15000);
    }

    private void finishResult(String id, JSONObject result) {
        Session current = session;
        if (!canFinish(current) || !id.equals(current.requestId)) return;
        current.requestId = null;
        current.completed = result.optBoolean("ok");
        if (current.completed && current.tracking.isEpisode()) {
            JSONObject next = result.optJSONObject("next");
            if (next != null && https(next.optString("url"))) {
                Tracking candidate = Tracking.parse(object("owner", current.tracking.owner, "target", next.optJSONObject("target")));
                if (candidate != null && candidate.isEpisode() && candidate.id == current.tracking.id) {
                    current.next = new Next(next.optString("url"), candidate);
                }
            }
        }
        refreshControls();
        if (!current.dismissed) showPrompt(current.completed ? (current.next == null ? "saved" : "next") : "retry");
    }

    private void showPrompt(String mode) {
        if (session == null || controls == null) return;
        session.prompt = mode;
        switch (mode) {
            case "busy":
                controls.prompt("Salvataggio in corso…", null, null, null, this::dismiss);
                break;
            case "waiting":
                controls.prompt("Salvataggio in attesa", "In attesa di una risposta dal sito.", null, null, this::dismiss);
                break;
            case "retry":
                controls.prompt("Salvataggio non riuscito", "Puoi riprovare senza perdere il minutaggio.", "Riprova", this::confirm, this::dismiss);
                break;
            case "next":
                controls.prompt("Segnato come visto", session.next.label(), "Prossimo episodio", this::advance, this::dismiss);
                break;
            case "saved":
                controls.prompt("Segnato come visto", null, null, null, this::dismiss);
                break;
            default:
                controls.prompt("Segnare come visto?", null, "Segna come visto", this::confirm, this::dismiss);
        }
    }

    private void advance() {
        if (session == null || session.next == null || session.requestId != null) return;
        Next next = session.next;
        closePlayer();
        openPlayer(next.url, next.tracking, 0);
    }

    private void closePlayer() {
        Session current = session;
        if (current == null) return;
        cancelPlayerOk();
        save(current);
        expandedPlayer = false;
        exitFullscreen();
        controls.hidePrompt();
        root.removeView(playerPanel);
        playerPanel.removeView(current.player);
        session = null;
        controls = null;
        playerPanel = null;
        current.player.stopLoading();
        current.player.destroy();
        home.requestFocus();
    }

    private boolean isPlayerFullscreen() {
        return expandedPlayer || fullscreenView != null;
    }

    private void syncFullscreenLayout() {
        boolean fullscreen = isPlayerFullscreen();
        setFullscreen(fullscreen);
        if (controls != null) {
            controls.toolbar.setVisibility(fullscreen ? View.GONE : View.VISIBLE);
            controls.fitPrompt();
        }
    }

    private void togglePlayerFullscreen() {
        if (session == null || controls.hasPrompt()) return;
        if (isPlayerFullscreen()) {
            expandedPlayer = false;
            exitFullscreen();
        } else {
            expandedPlayer = true;
            syncFullscreenLayout();
        }
        session.player.requestFocus();
    }

    private void exitFullscreen() {
        View view = fullscreenView;
        WebChromeClient.CustomViewCallback callback = fullscreenCallback;
        fullscreenView = null;
        fullscreenCallback = null;
        if (view != null) root.removeView(view);
        syncFullscreenLayout();
        if (callback != null) callback.onCustomViewHidden();
    }

    private void commitPlayerHold() {
        if (playerOkKey == KeyEvent.KEYCODE_UNKNOWN || playerOkHeld || session == null || controls.hasPrompt()
                || controls.actionsFocused() || keyboardVisible()) return;
        playerOkHeld = true;
        togglePlayerFullscreen();
    }

    private void cancelPlayerOk() {
        ui.removeCallbacks(playerOkTimeout);
        playerOkKey = KeyEvent.KEYCODE_UNKNOWN;
        playerOkHeld = false;
    }

    private boolean playerOk(KeyEvent event) {
        if (event.getAction() == KeyEvent.ACTION_DOWN) {
            if (event.getRepeatCount() == 0) {
                cancelPlayerOk();
                playerOkKey = event.getKeyCode();
                ui.postDelayed(playerOkTimeout, FULLSCREEN_HOLD_MS);
            }
            return true;
        }
        if (event.getAction() != KeyEvent.ACTION_UP || event.getKeyCode() != playerOkKey) return false;
        if (!event.isCanceled() && event.getEventTime() - event.getDownTime() >= FULLSCREEN_HOLD_MS) commitPlayerHold();
        boolean shortPress = !event.isCanceled() && !playerOkHeld &&
                session != null && !controls.actionsFocused() && !controls.hasPrompt();
        cancelPlayerOk();
        if (shortPress && !mediaCommand("toggle")) {
            View content = fullscreenView != null ? fullscreenView : session.player;
            content.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, event.getKeyCode()));
            content.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, event.getKeyCode()));
        }
        return true;
    }

    private void setFullscreen(boolean fullscreen) {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                if (fullscreen) controller.hide(WindowInsets.Type.systemBars());
                else controller.show(WindowInsets.Type.systemBars());
            }
        } else {
            int flags = fullscreen ? View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION |
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY : legacyLayout();
            getWindow().getDecorView().setSystemUiVisibility(flags);
        }
        root.requestApplyInsets();
    }

    private boolean mediaCommand(String command) {
        if (session == null || session.mediaChannel == null) return false;
        try {
            session.mediaChannel.postMessage(object("command", command).toString());
            return true;
        } catch (RuntimeException error) {
            session.mediaChannel = null;
            return false;
        }
    }

    private static String directionFor(int keyCode) {
        return switch (keyCode) {
            case KeyEvent.KEYCODE_DPAD_LEFT -> "left";
            case KeyEvent.KEYCODE_DPAD_RIGHT -> "right";
            case KeyEvent.KEYCODE_DPAD_UP -> "up";
            case KeyEvent.KEYCODE_DPAD_DOWN -> "down";
            default -> null;
        };
    }

    private static boolean selectKey(int keyCode) {
        return keyCode == KeyEvent.KEYCODE_DPAD_CENTER || keyCode == KeyEvent.KEYCODE_ENTER ||
                keyCode == KeyEvent.KEYCODE_NUMPAD_ENTER || keyCode == KeyEvent.KEYCODE_BUTTON_A;
    }

    private boolean repeatedTooSoon(KeyEvent event) {
        long now = SystemClock.uptimeMillis();
        boolean skip = event.getRepeatCount() > 0 && now - lastRemoteMove < 108;
        if (!skip) lastRemoteMove = now;
        return skip;
    }

    @Override public boolean dispatchKeyEvent(KeyEvent event) {
        if (root == null) return super.dispatchKeyEvent(event);
        int key = event.getKeyCode();
        boolean down = event.getAction() == KeyEvent.ACTION_DOWN;
        boolean up = event.getAction() == KeyEvent.ACTION_UP;
        if (event.isCanceled()) {
            if (playerOkKey == key) { cancelPlayerOk(); return true; }
            return super.dispatchKeyEvent(event);
        }
        String direction = directionFor(key);
        boolean select = selectKey(key);

        if (session != null) {
            String media = switch (key) {
                case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_HEADSETHOOK -> "toggle";
                case KeyEvent.KEYCODE_MEDIA_PLAY -> "play";
                case KeyEvent.KEYCODE_MEDIA_PAUSE -> "pause";
                case KeyEvent.KEYCODE_MEDIA_REWIND -> "back";
                case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> "forward";
                default -> null;
            };
            if (media != null && session.mediaChannel != null) {
                if (down && ("back".equals(media) || "forward".equals(media))) {
                    if (!repeatedTooSoon(event)) mediaCommand(media);
                } else if (down && event.getRepeatCount() == 0) {
                    mediaCommand(media);
                }
                return true;
            }
            if (select && playerOkKey == key && up) return playerOk(event);
            if (keyboardVisible()) { cancelPlayerOk(); return super.dispatchKeyEvent(event); }
            if (select && !controls.actionsFocused() && !controls.hasPrompt() &&
                    (isPlayerFullscreen() || session.player.hasFocus())) return playerOk(event);
            if (select && controls.actionsFocused()) return super.dispatchKeyEvent(event);
            if (controls.hasPrompt() && direction != null) {
                if (down && !repeatedTooSoon(event)) controls.moveInPrompt(key);
                return true;
            }
            if (isPlayerFullscreen()) {
                if ("up".equals(direction)) {
                    if (down && event.getRepeatCount() == 0) {
                        togglePlayerFullscreen();
                        controls.focusActions();
                    }
                    return true;
                }
                if (session.mediaChannel != null && ("left".equals(direction) || "right".equals(direction))) {
                    if (down && !repeatedTooSoon(event)) mediaCommand("left".equals(direction) ? "back" : "forward");
                    return true;
                }
            } else {
                if ("up".equals(direction) && session.player.hasFocus()) {
                    if (down && event.getRepeatCount() == 0) controls.focusActions();
                    return true;
                }
                if ("down".equals(direction) && controls.toolbar.hasFocus()) {
                    if (down && event.getRepeatCount() == 0) session.player.requestFocus();
                    return true;
                }

            }
            return super.dispatchKeyEvent(event);
        }

        if (keyboardVisible() || home == null || !isHome(Uri.parse(home.getUrl() == null ? "" : home.getUrl()))) {
            return super.dispatchKeyEvent(event);
        }
        if (direction != null) {
            if (down && !repeatedTooSoon(event)) home.evaluateJavascript("window.KitsuTvNavigation?.move('" + direction + "')", null);
            return true;
        }
        if (select) {
            if (up) home.evaluateJavascript("window.KitsuTvNavigation?.point()", this::activateHomeControl);
            return true;
        }
        return super.dispatchKeyEvent(event);
    }

    private void activateHomeControl(String result) {
        if (isFinishing() || session != null || result == null || "null".equals(result) ||
                !isHome(Uri.parse(home.getUrl() == null ? "" : home.getUrl()))) return;
        try {
            JSONArray point = new JSONArray(result);
            double x = point.getDouble(0);
            double y = point.getDouble(1);
            if (!(x > 0 && x < 1 && y > 0 && y < 1)) return;
            long time = SystemClock.uptimeMillis();
            for (int action : new int[]{MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP}) {
                MotionEvent touch = MotionEvent.obtain(time,time,action,
                        (float) x * home.getWidth(), (float) y * home.getHeight(),0);
                touch.setSource(InputDevice.SOURCE_TOUCHSCREEN);
                try { home.dispatchTouchEvent(touch); }
                finally { touch.recycle(); }
            }
        } catch (Exception ignored) { }
    }

    private boolean keyboardVisible() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsets insets = root.getRootWindowInsets();
            return insets != null && insets.isVisible(WindowInsets.Type.ime());
        }
        Rect visible = new Rect();
        root.getWindowVisibleDisplayFrame(visible);
        return getResources().getDisplayMetrics().heightPixels - visible.bottom
                > getResources().getDisplayMetrics().density * 100;
    }

    @Override public void onBackPressed() {
        cancelPlayerOk();
        if (session != null && controls != null && controls.hasPrompt()) {
            dismiss();
        } else if (session != null && isPlayerFullscreen()) {
            togglePlayerFullscreen();
        } else if (session != null) {
            closePlayer();
        } else if (isHome(Uri.parse(home.getUrl() == null ? "" : home.getUrl()))) {
            if (browsingBack) return;
            browsingBack = true;
            home.evaluateJavascript("window.KitsuTvNavigation?.back() === true", result -> {
                browsingBack = false;
                if (!isFinishing() && session == null && !"true".equals(result)) goBackFromHome();
            });
        } else {
            goBackFromHome();
        }
    }

    private void goBackFromHome() {
        if (home.canGoBack()) home.goBack();
        else super.onBackPressed();
    }

    @Override protected void onPause() {
        cancelPlayerOk();
        if (session != null) {
            save(session);
            session.player.onPause();
        }
        home.onPause();
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        if (home != null) home.onResume();
        if (session != null) session.player.onResume();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        home.saveState(state);
        super.onSaveInstanceState(state);
    }

    @Override protected void onDestroy() {
        closePlayer();
        network.shutdownNow();
        ui.removeCallbacksAndMessages(null);
        root.removeView(home);
        home.destroy();
        super.onDestroy();
    }

    private static boolean isHome(Uri uri) {
        String host = Uri.parse(HOME).getHost();
        return "https".equals(uri.getScheme()) && host != null && host.equalsIgnoreCase(uri.getHost()) &&
                uri.getUserInfo() == null && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    private static int legacyLayout() {
        return View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN |
                View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
    }

    private FrameLayout.LayoutParams fill() { return new FrameLayout.LayoutParams(-1, -1); }

    private String asset(String name) throws IOException {
        try (InputStream stream = getAssets().open(name)) {
            return EpisodeService.read(stream, 64 * 1024);
        }
    }
}

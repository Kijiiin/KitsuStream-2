package app.kitsustream.mobile;

import android.net.Uri;
import android.os.Handler;
import android.webkit.*;
import java.util.HashMap;
import java.util.Map;

final class DownloadPreparation {
    private final WebView view;
    private final Handler ui;
    private final Runnable ready, unavailable;
    private boolean closed;
    String playlist;
    final String agent;
    final Map<String,String> headers = new HashMap<>();

    DownloadPreparation(WebView view, Handler ui, Runnable ready, Runnable unavailable) {
        this.view = view;
        this.ui = ui;
        this.ready = ready;
        this.unavailable = unavailable;
        agent = view.getSettings().getUserAgentString();
    }

    void load(String url) {
        PlayerNavigation navigation = new PlayerNavigation(url);
        view.getSettings().setSupportMultipleWindows(true);
        view.getSettings().setMediaPlaybackRequiresUserGesture(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(view, true);
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest request) {
                return request.isForMainFrame() && !navigation.allow(request.getUrl().toString(), request.isRedirect());
            }
            @Override public void onPageCommitVisible(WebView w, String address) { navigation.commit(address); }
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String path = uri.getPath();
                if ("https".equals(uri.getScheme()) && path != null && (path.contains("/playlist/") || path.endsWith(".m3u8"))) {
                    ui.post(() -> {
                        if (closed || playlist != null || !navigation.matches(uri.toString())) return;
                        playlist = uri.toString();
                        request.getRequestHeaders().forEach((key,value) -> {
                            if ("Referer".equalsIgnoreCase(key) || "Origin".equalsIgnoreCase(key)) headers.put(key, value);
                        });
                        ui.removeCallbacks(unavailable);
                        ready.run();
                    });
                }
                return null;
            }
        });
        ui.postDelayed(unavailable, 35000);
        view.loadUrl(url);
    }

    void close() {
        closed = true;
        ui.removeCallbacks(unavailable);
        view.stopLoading();
        view.destroy();
    }
}

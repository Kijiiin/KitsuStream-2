package app.kitsustream.mobile;

import android.app.Activity;
import android.app.PictureInPictureParams;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Insets;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.os.SystemClock;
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
    private LinearLayout playerPanel;
    private View fullscreenView;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private JavaScriptReplyProxy homeChannel;
    private PlayerControls controls;
    private PlaybackData.Outbox outbox;
    private Session session;
    private String completionOwner;
    private String mediaScript;
    private boolean bridgesAvailable;
    private boolean pipSupported;
    private boolean pipChromeHidden;

    private static final class Session {
        final WebView player;
        final Tracking tracking;
        final long startAt;
        CinemaControls cinema;
        JavaScriptReplyProxy mediaChannel;
        boolean providerMode,expanded;
        android.widget.Button restoreCinema;
        FrameLayout stage;
        final String token=UUID.randomUUID().toString();
        AnimeEpisode anime, animeNext;
        android.app.Dialog audio;
        final PipPlayback pip = new PipPlayback();
        PipControls pipControls;
        JavaScriptReplyProxy pipChannel;
        boolean resumeReady;
        String frame;
        double duration;
        long lastSeen;
        long position;
        long lastSaved;
        long lastWrite = SystemClock.elapsedRealtime();
        String requestId;
        String markStatus;
        Next next;
        boolean completed;
        boolean advanceAfterSave, ended;

        Session(WebView player, Tracking tracking, long startAt) {
            this.player = player;
            this.tracking = tracking;
            this.startAt = startAt;
            resumeReady = startAt <= 0;
        }
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        LocalDownloads.initialize(this);
        DownloadService.restorePaused(this);
        pipSupported = getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE);
        getWindow().setBackgroundDrawable(new ColorDrawable(PlayerControls.BACKGROUND));
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        else getWindow().getDecorView().setSystemUiVisibility(legacyLayout());
        root = new FrameLayout(this);
        root.setBackgroundColor(PlayerControls.BACKGROUND);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (pipChromeHidden || fullscreenView != null || (session!=null && session.expanded)) {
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
            if (session != null) updatePictureInPictureParams();
        });
        setContentView(root);

        outbox = new PlaybackData.Outbox(this);
        home = newWebView();
        allowOnlyHttps(home, true, null);
        home.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onCreateWindow(WebView view, boolean dialog, boolean userGesture, Message message) {
                if (!userGesture || !isHome(Uri.parse(view.getUrl() == null ? "" : view.getUrl()))) return false;
                WebView popup = newWebView();
                popup.setWebViewClient(new WebViewClient() {
                    @Override public boolean shouldOverrideUrlLoading(WebView unused, WebResourceRequest request) {
                        String url = request.getUrl().toString();
                        ui.post(() -> {
                            popup.destroy();
                            if (https(url)) openPlayer(url, null, 0, false);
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
                WebViewCompat.addDocumentStartJavaScript(home, asset("kitsu-bridge.js") + "\n" + asset("update-button.js"), Collections.singleton(HOME));
            } catch (IOException error) {
                bridgesAvailable = false;
            }
        }
        if (!bridgesAvailable) {
            Toast.makeText(this, "Aggiorna Android System WebView per usare salvataggio e ripresa.", Toast.LENGTH_LONG).show();
        }
        root.addView(home, fill());
        root.requestApplyInsets();
        if (HOME.endsWith(".example.invalid")) {
            home.loadDataWithBaseURL(null, "<meta name='viewport' content='width=device-width, initial-scale=1'>"
                    + "<body style='background:#14111d;color:#fbf5ff;font:16px sans-serif;padding:24px'>"
                    + "<h1>KitsuStream Mobile</h1><p>Imposta l’indirizzo Vercel del progetto mobile prima di compilare l’app.</p></body>",
                    "text/html", "UTF-8", null);
        } else if (state == null || home.restoreState(state) == null) {
            android.net.ConnectivityManager cm = getSystemService(android.net.ConnectivityManager.class);
            if (cm != null && cm.getActiveNetwork() == null) {
                showOfflineHome();
                if (state == null) openDownloads();
            } else home.loadUrl(HOME);
        }
    }

    private LinearLayout offlineHome;

    private void openDownloads() {
        startActivity(new android.content.Intent(this, DownloadsActivity.class));
    }

    private void showOfflineHome() {
        if (offlineHome != null || isFinishing()) return;
        offlineHome = new LinearLayout(this);
        offlineHome.setOrientation(LinearLayout.VERTICAL);
        offlineHome.setGravity(android.view.Gravity.CENTER);
        offlineHome.setBackgroundColor(PlayerControls.BACKGROUND);
        android.widget.TextView message = new android.widget.TextView(this);
        message.setText("Il catalogo non è raggiungibile");
        message.setTextSize(20);
        offlineHome.addView(message);
        android.widget.Button library = new android.widget.Button(this);
        library.setText("Scaricati");
        library.setOnClickListener(v -> openDownloads());
        offlineHome.addView(library);
        android.widget.Button retry = new android.widget.Button(this);
        retry.setText("Riprova online");
        retry.setOnClickListener(v -> {
            root.removeView(offlineHome);
            offlineHome = null;
            home.loadUrl(HOME);
        });
        offlineHome.addView(retry);
        android.widget.Button updates = new android.widget.Button(this);
        updates.setText("Aggiornamenti");
        updates.setOnClickListener(v -> openUpdates());
        offlineHome.addView(updates);
        root.addView(offlineHome, fill());
    }

    private WebView newWebView() {
        WebView view = new WebView(this);
        view.setBackgroundColor(PlayerControls.BACKGROUND);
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

    private void allowOnlyHttps(WebView view, boolean isSite, PlayerNavigation playerNavigation) {
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView source, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                String url = request.getUrl().toString();
                if (!https(url)) return true;
                if (isSite && !isHome(request.getUrl())) {
                    openPlayer(url, null, 0, false);
                    return true;
                }
                return playerNavigation != null && !playerNavigation.allow(url, request.isRedirect());
            }

            @Override public void onPageStarted(WebView active, String url, android.graphics.Bitmap image) {
                if (active == home) {
                    homeChannel = null;
                    completionOwner = null;
                    refreshControls();
                } else {
                    if (session != null && active == session.player && session.pip.clear(null)) {
                        session.pipChannel=null;
                        updatePictureInPictureParams();
                    }
                    if (playerNavigation != null && !playerNavigation.matches(url)) active.stopLoading();
                }
            }

            @Override public void onReceivedError(WebView active, WebResourceRequest request, android.webkit.WebResourceError error) {
                if (active == home && request.isForMainFrame() && isHome(request.getUrl())) showOfflineHome();
            }

            @Override public void onPageCommitVisible(WebView active, String url) {
                if (playerNavigation != null) playerNavigation.commit(url);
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
                case "animePlay":
                    if (session != null) throw new IllegalStateException();
                    AnimeEpisode anime = new AnimeEpisode(args.getJSONObject(0),completionOwner);
                    playAnime(anime,anime.data.optLong("resume",0));
                    break;
                case "animeNext":
                    if(session!=null && session.anime!=null && session.token.equals(args.optString(0))){
                        AnimeEpisode candidate=new AnimeEpisode(args.getJSONObject(1),completionOwner);
                        if(session.anime.precedes(candidate)){
                            session.animeNext=candidate;
                            refreshControls();
                            if(session.ended&&session.cinema.autoEnabled())advance();
                        }
                    }
                    break;
                case "animeSaved":
                    if(session!=null && session.anime!=null && args.getString(0).equals(session.requestId)){
                        session.requestId=null;
                        session.completed=args.optBoolean(1);
                        boolean advance=session.advanceAfterSave;
                        session.advanceAfterSave=false;
                        session.markStatus=session.completed?null:"Riprova il salvataggio";
                        refreshControls();
                        if(advance && session.completed)advance();
                    }
                    break;
                case "openDownloads":
                    openDownloads();
                    break;
                case "openUpdates":
                    if (session == null && !isFinishing()) openUpdates();
                    break;
                case "updateState":
                    value = updateBadge();
                    break;
                case "offlinePlay":
                    launchOffline(args.getJSONObject(0),reply,id);
                    return;
                case "downloadStatus":
                    JSONObject lookup=args.getJSONObject(0);
                    final long queryId=id;
                    network.execute(()->{
                        try {
                            JSONObject state=LocalDownloads.status(this,lookup);
                            ui.post(()->sendDownloadResult(reply,queryId,state,null));
                            if("tv".equals(lookup.optString("kind")))EpisodeService.cacheSeasonLengths(this,lookup.optInt("tmdbId"));
                        } catch(Exception e){ui.post(()->sendDownloadResult(reply,queryId,null,"Impossibile leggere i download."));}
                    });
                    return;
                case "download":
                    prepareDownload(args.getJSONObject(0), reply, id);
                    return;
                case "open":
                    JSONObject options = args.getJSONObject(0);
                    String url = options.getString("url");
                    if (!https(url) || session != null) throw new IllegalStateException("Impossibile aprire il player.");
                    openPlayer(url, Tracking.parse(options.optJSONObject("tracking")), Math.max(0, options.optLong("startAt")), true);
                    break;
                case "read":
                    value = outbox.read(args.getString(0));flushOffline();
                    break;
                case "ack":
                    outbox.acknowledge(args.getString(0), args.getString(1), args.getString(2));
                    break;
                case "finishOwner":
                    String owner = args.isNull(0) ? null : args.optString(0);
                    completionOwner = owner != null && !owner.isEmpty() && owner.length() <= 128 ? owner : null;
                    offlineState().edit().putString("owner",completionOwner).apply();
                    flushOffline();refreshControls();
                    break;
                case "finishResult":
                    if(!offlineResult(args.getString(0),args.getJSONObject(1)))finishResult(args.getString(0), args.getJSONObject(1));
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

    private void playAnime(AnimeEpisode anime,long start){
        openPlayer(anime.url(),null,Math.max(0,start),true,anime);
    }

    private void openPlayer(String url, Tracking tracking, long startAt, boolean playbackLink) {
        openPlayer(url,tracking,startAt,playbackLink,null);
    }

    private void openPlayer(String url, Tracking tracking, long startAt, boolean playbackLink,AnimeEpisode anime) {
        if (session != null || !https(url)) return;
        WebView player = newWebView();
        // Route new-window requests to WebChromeClient, whose default denies them.
        // WebView otherwise treats them as navigation in the current player.
        player.getSettings().setSupportMultipleWindows(true);
        player.getSettings().setMediaPlaybackRequiresUserGesture(false);
        Session current = new Session(player, tracking, startAt);
        session = current;
        current.anime=anime;
        if(pipSupported)current.pipControls=new PipControls(this,command->pipCommand(current,command));
        if(anime!=null)current.completed=anime.data.optBoolean("watched");
        allowOnlyHttps(player, false, playbackLink ? new PlayerNavigation(url) : null);
        player.setWebChromeClient(new WebChromeClient() {
            @Override public void onShowCustomView(View view, CustomViewCallback callback) {
                if (session != current || fullscreenView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                fullscreenView = view;
                fullscreenCallback = callback;
                controls.toolbar.setVisibility(View.GONE);
                root.addView(view, fill());
                setFullscreen(true);
                updatePictureInPictureParams();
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

        controls = new PlayerControls(this, this::confirm, this::advance);

        playerPanel = new LinearLayout(this);
        playerPanel.setOrientation(LinearLayout.VERTICAL);
        playerPanel.setBackgroundColor(PlayerControls.BACKGROUND);
        playerPanel.addView(controls.toolbar, new LinearLayout.LayoutParams(-1, -2));
        current.stage=new FrameLayout(this);
        playerPanel.addView(current.stage,new LinearLayout.LayoutParams(-1,0,1));
        current.stage.addView(player,fill());
        boolean series=anime!=null?anime.series():tracking!=null && tracking.isEpisode();
        String title=anime!=null?anime.data.optString("title"):tracking==null?"":tracking.target.optString("title");
        String subtitle=series?(anime!=null?"Episodio "+anime.data.optString("n"):
                "Stagione "+tracking.season+" · Episodio "+tracking.episode):"";
        current.cinema=new CinemaControls(this,title,subtitle,
                new CinemaControls.Actions(){
                    public void toggle(){cinemaCommand(current,"toggle",0);}
                    public void seek(double s){cinemaCommand(current,"position",s);}
                    public void tracks(){cinemaCommand(current,"tracks",0);}
                },null,()->expandCinema(current,!current.expanded));
        current.cinema.series(series);
        current.stage.addView(current.cinema,fill());
        current.cinema.setVisibility(View.GONE);
        current.restoreCinema=new android.widget.Button(this);
        current.restoreCinema.setText("Torna a Cinema");current.restoreCinema.setAllCaps(false);
        current.restoreCinema.setOnClickListener(v->{current.providerMode=false;cinemaCommand(current,"controls",0);current.restoreCinema.setVisibility(View.GONE);
            current.cinema.setVisibility(View.VISIBLE);current.cinema.showControls(true);});
        controls.toolbar.addView(current.restoreCinema);current.restoreCinema.setVisibility(View.GONE);
        root.addView(playerPanel, fill());
        if(isInPictureInPictureMode())setPipChromeHidden(true);
        player.addOnLayoutChangeListener((view, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom) -> {
            if (session == current) updatePictureInPictureParams();
        });
        updatePictureInPictureParams();
        refreshControls();
        if(anime!=null && series)emit("animePrepare",object("token",current.token,"item",anime.data));
        if (tracking != null && tracking.isEpisode()) {
            network.execute(() -> {
                Next result = EpisodeService.next(tracking);
                ui.post(() -> {
                    if (session != current || result == null || current.next != null) return;
                    current.next = result;
                    if(current.ended && current.cinema.autoEnabled()){ advance(); return; }
                    refreshControls();
                });
            });
        }
        if(tracking!=null && series)network.execute(()->{
            try{
                JSONArray eps=EpisodeService.fetch(HOME+"/api/tmdb/tv/"+tracking.id+"/season/"+tracking.season).getJSONArray("episodes");
                for(int i=0;i<eps.length();i++){
                    JSONObject ep=eps.getJSONObject(i);
                    if(ep.optInt("episode_number")!=tracking.episode)continue;
                    String name=ep.optString("name","");
                    if(!name.isEmpty())ui.post(()->{if(session==current)current.cinema.episodeTitle(title+"   ·   S"+tracking.season+" E"+tracking.episode,name);});
                    break;
                }
            }catch(Exception ignored){}
        });
        player.loadUrl(url);
    }

    private DownloadPreparation preparing;
    private JavaScriptReplyProxy downloadReply;
    private long downloadId;
    private String downloadTitle;
    private String downloadKey;
    private void launchOffline(JSONObject request, JavaScriptReplyProxy reply, long id) {
        network.execute(()->{
            try {
                java.util.List<Uri> copies=LocalDownloads.playable(this,request);
                if(copies.isEmpty())throw new java.io.FileNotFoundException();
                String title=request.getString("title");
                if("tv".equals(request.optString("kind"))) title+=String.format(java.util.Locale.ROOT,
                        " · S%02dE%02d",request.getInt("season"),request.getInt("episode"));
                final String label=title;
                String[] names=new String[copies.size()];
                for(int i=0;i<names.length;i++){
                    String name="Copia "+(i+1);
                    try(android.database.Cursor row=getContentResolver().query(copies.get(i),new String[]{"_display_name","_size"},null,null,null)){
                        if(row!=null && row.moveToFirst())name=row.getString(0)+" · "+android.text.format.Formatter.formatShortFileSize(this,row.getLong(1));
                    }catch(RuntimeException ignored){}
                    names[i]=name;
                }
                ui.post(()->{
                    if(isFinishing() || isDestroyed())return;
                    java.util.function.IntConsumer play=index->{
                        android.content.Intent intent=new android.content.Intent(this,OfflinePlayerActivity.class);
                        intent.setData(copies.get(index)).putExtra("title",label).putExtra("target",request.toString());
                        startActivity(intent);
                    };
                    if(copies.size()==1)play.accept(0);
                    else new android.app.AlertDialog.Builder(this).setTitle("Scegli la copia da guardare")
                            .setItems(names,(dialog,index)->play.accept(index)).setNegativeButton("Annulla",null).show();
                    sendDownloadResult(reply,id,null,null);
                });
            }catch(Exception e){ui.post(()->{
                sendDownloadResult(reply,id,null,"File non disponibile sul telefono.");
                downloadChanged.run();
            });}
        });
    }

    private void sendDownloadResult(JavaScriptReplyProxy reply,long id,JSONObject state,String error){
        try {reply.postMessage(object("id",id,"value",state,"error",error).toString());}
        catch(RuntimeException ignored){}
    }
    private final Runnable downloadChanged=()->{
        if(DownloadService.status==null) emit("downloads",new JSONObject());
    };

    private void prepareDownload(JSONObject request, JavaScriptReplyProxy reply, long id) throws Exception {
        if (preparing != null || DownloadService.status != null) {
            reply.postMessage(object("id", id, "error", "È già in corso un download.").toString());
            return;
        }
        String url = request.getString("url");
        if (!https(url)) throw new IllegalArgumentException();
        String title = request.getString("title").replaceAll("[^\\p{L}\\p{N} ._-]", "_").trim();
        downloadTitle = title.isEmpty() ? "KitsuStream" : title.substring(0, Math.min(title.length(), 120));
        downloadKey=LocalDownloads.key(request);
        downloadReply = reply;
        downloadId = id;
        preparing = new DownloadPreparation(newWebView(), ui, this::readyToDownload, () -> endPreparation("Video non disponibile per il download."));
        preparing.load(url);
    }

    private DownloadSheet sheet;
    private void readyToDownload() {
        DownloadPreparation current=preparing;
        network.execute(()->{
            try {
                TrackMenu menu=VideoExport.inventory(current.playlist,current.agent,current.headers);
                ui.post(()->{
                    if(preparing!=current || isFinishing() || isDestroyed())return;
                    sheet=new DownloadSheet(this,menu,downloadTitle,
                        downloadTitle.matches("(?s).* S[0-9]+E[0-9]+$"),this::chooseFolder,
                        this::confirmDownload,()->endPreparation(null));
                    sheet.show();
                });
            }catch(Exception e){ui.post(()->{if(preparing==current)endPreparation("Tracce non disponibili.");});}
        });
    }

    private void confirmDownload(){
        if(sheet.tree!=null || Build.VERSION.SDK_INT>=29){startPreparedDownload(sheet.tree);return;}
        android.content.Intent pick=new android.content.Intent(android.content.Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(android.content.Intent.CATEGORY_OPENABLE).setType(sheet.mime())
            .putExtra(android.content.Intent.EXTRA_TITLE, downloadTitle+"."+sheet.format);
        try {startActivityForResult(pick,786);}
        catch(RuntimeException e){Toast.makeText(this,"Selettore file non disponibile",Toast.LENGTH_LONG).show();}
    }

    private void chooseFolder(){
        if(sheet.tree!=null && Build.VERSION.SDK_INT>=29){
            new android.app.AlertDialog.Builder(this).setTitle("Salva in")
                .setItems(new String[]{"Download","Scegli un’altra cartella"},(dialog,i)->{
                    if(i==0)sheet.setTree(null);else openFolderPicker();
                }).show();
        }else openFolderPicker();
    }

    private void openFolderPicker(){
        android.content.Intent pick=new android.content.Intent(android.content.Intent.ACTION_OPEN_DOCUMENT_TREE)
            .addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION | android.content.Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
                      android.content.Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        if(sheet.tree!=null)pick.putExtra(android.provider.DocumentsContract.EXTRA_INITIAL_URI,sheet.tree);
        try {startActivityForResult(pick,784);}
        catch(RuntimeException e){Toast.makeText(this,"Selettore cartelle non disponibile",Toast.LENGTH_LONG).show();}
    }

    @Override protected void onActivityResult(int code,int result,android.content.Intent data){
        super.onActivityResult(code,result,data);
        if(code==786 && result==RESULT_OK && sheet!=null && data!=null && data.getData()!=null){
            int flags=data.getFlags() & (android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION | android.content.Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            try {
                if((flags & android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)!=0)
                    getContentResolver().takePersistableUriPermission(data.getData(),android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION | android.content.Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                else getContentResolver().takePersistableUriPermission(data.getData(),android.content.Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            }
            catch(SecurityException ignored){}
            startPreparedDownload(data.getData());return;
        }
        if(code!=784 || sheet==null || result!=RESULT_OK || data==null || data.getData()==null)return;
        try{
            int flags=data.getFlags() & (android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION | android.content.Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            if((flags & android.content.Intent.FLAG_GRANT_WRITE_URI_PERMISSION)==0)throw new SecurityException();
            getContentResolver().takePersistableUriPermission(data.getData(),android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION | android.content.Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            sheet.setTree(data.getData());
        }catch(SecurityException e){Toast.makeText(this,"Cartella non scrivibile",Toast.LENGTH_LONG).show();}
    }
    private void startPreparedDownload(Uri destination) {
        try {
            DownloadService.start(this, preparing.playlist, preparing.agent, preparing.headers, downloadTitle, downloadKey, destination,
                    new java.util.ArrayList<>(sheet.selectedAudio),new java.util.ArrayList<>(sheet.selectedSubs),sheet.format,sheet.height);
        } catch (RuntimeException error) {
            endPreparation("Impossibile avviare il download.");
            return;
        }
        endPreparation(null);
        Toast.makeText(this, "Download avviato", Toast.LENGTH_SHORT).show();
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 785);
        }
    }

    private void endPreparation(String error) {
        if (preparing == null) return;
        if(sheet!=null){sheet.dismiss();sheet=null;}
        preparing.close();
        preparing = null;
        try {
            downloadReply.postMessage(object("id", downloadId, "error", error).toString());
        } catch (RuntimeException ignored) { }
        downloadReply = null;
    }
    private void expandCinema(Session c,boolean expand){
        if(session!=c)return;
        c.expanded=expand;c.cinema.fullscreenLabel(expand);
        controls.toolbar.setVisibility(expand||pipChromeHidden?View.GONE:View.VISIBLE);
        setFullscreen(expand);
    }
    private void pipCommand(Session current,PipControls.Command command){
        String action=command.seconds!=0?"skip":command==PipControls.Command.PLAY?"play":"pause";
        sendPlayerCommand(current,current.pipChannel,action,command.seconds);
    }

    private void cinemaCommand(Session c,String command,double value){
        sendPlayerCommand(c,c.mediaChannel,command,value);
    }

    private void sendPlayerCommand(Session c,JavaScriptReplyProxy channel,String command,double value){
        if(c!=session || channel==null)return;
        try {
            channel.postMessage(object("cinema",command,"value",value).toString());
        } catch(RuntimeException disconnected) {
            if(channel==c.mediaChannel){
                c.mediaChannel=null;
                c.cinema.setVisibility(View.GONE);
            }
            if(channel==c.pipChannel){
                c.pipChannel=null;
                c.pip.clear(null);
                updatePictureInPictureParams();
            }
        }
    }
    private void streamTracks(Session c,JSONObject data){
        if(c.audio!=null&&c.audio.isShowing())return;
        JSONArray audio=data.optJSONArray("audio"),subs=data.optJSONArray("subs");
        AudioPanel panel=new AudioPanel(this);
        if(c.anime!=null){
            AnimeEpisode episode=c.anime;
            panel.add("Versione",episode.labels(),episode.index,i->{
                if(session!=c || i==episode.index)return;
                try{
                    AnimeEpisode other=episode.variant(i);
                    if(c.audio!=null)c.audio.dismiss();
                    long position=c.resumeReady?c.position:c.startAt;
                    other.data.put("watched",c.completed);
                    boolean expanded=c.expanded;
                    boolean pending=c.cinema.fullscreenPending();
                    closePlayer();playAnime(other,position);
                    if(session!=null){
                        if(expanded)expandCinema(session,true);
                        else session.cinema.restoreFullscreenPending(pending);
                    }
                }catch(Exception ignored){Toast.makeText(this,"Versione non disponibile",Toast.LENGTH_SHORT).show();}
            });
            if(!"ita".equals(episode.lang())&&(subs==null||subs.length()<2))panel.notice("Sottotitoli italiani inclusi nel video");
        }else if(audio!=null)panel.add("Audio",labels(audio),data.optInt("audioIndex",-1),i->cinemaCommand(c,"audio",i));
        if(subs!=null&&subs.length()>1){
            String[] names=labels(subs);
            if("Off".equalsIgnoreCase(names[0]))names[0]="Disattivati";
            panel.add("Sottotitoli",names,data.optInt("subIndex",-1),i->cinemaCommand(c,"subs",i));
        }
        panel.original(()->{
            if(c!=session)return;
            expandCinema(c,false);c.providerMode=true;cinemaCommand(c,"controls",1);
            c.cinema.setVisibility(View.GONE);c.restoreCinema.setVisibility(View.VISIBLE);
        });
        c.audio=panel.show();
        c.audio.setOnDismissListener(d->{if(session==c)c.cinema.showControls(true);});
    }
    private static String[] labels(JSONArray list){
        String[] result=new String[list.length()];
        for(int i=0;i<result.length;i++)result[i]=list.optString(i);
        return result;
    }
    private void sample(Session current, String message, JavaScriptReplyProxy reply) {
        if (message == null || message.length() > 12000) return;
        try {
            JSONObject sample = new JSONObject(message);
            String frame = sample.getString("frame");
            if (frame.isEmpty() || frame.length() > 80) return;
            if(sample.optBoolean("playBlocked") && frame.equals(current.frame)){
                expandCinema(current,false);current.providerMode=true;cinemaCommand(current,"controls",1);
                current.cinema.setVisibility(View.GONE);current.restoreCinema.setVisibility(View.VISIBLE);
                Toast.makeText(this,"Avvia il video, poi tocca Torna a Cinema",Toast.LENGTH_LONG).show();return;
            }
            if(sample.optBoolean("cinemaTracks")){
                if(frame.equals(current.frame) && current.mediaChannel!=null)streamTracks(current,sample);
                return;
            }
            if (sample.optBoolean("inactive")) {
                if(frame.equals(current.frame)){current.mediaChannel=null;current.player.setKeepScreenOn(false);current.cinema.setVisibility(View.GONE);}
                if (current.pip.clear(frame)) {
                    current.pipChannel=null;
                    updatePictureInPictureParams();
                }
                return;
            }
            double duration = sample.getDouble("duration");
            double seconds = sample.getDouble("seconds");
            if (!Double.isFinite(duration) || duration <= 0 ||
                    !Double.isFinite(seconds) || seconds < 0 || seconds > duration + 2) return;
            long time = SystemClock.elapsedRealtime();
            boolean pipChanged=current.pip.update(frame, duration, sample.optBoolean("playing"),
                    sample.optInt("width"), sample.optInt("height"), time);
            if(current.pip.matches(frame))current.pipChannel=reply;
            if(pipChanged)updatePictureInPictureParams();
            double minimum=current.anime!=null?1:current.tracking!=null&&current.tracking.isEpisode()?90:300;
            if (duration < minimum) return;
            if (current.frame != null && !current.frame.equals(frame) && time - current.lastSeen < 2500 &&
                    duration <= current.duration) return;
            current.frame = frame;
            current.mediaChannel=reply;
            if(!pipChromeHidden && !isInPictureInPictureMode() && fullscreenView==null &&
                    !current.providerMode && current.cinema!=null){
                if(current.cinema.getVisibility()!=View.VISIBLE)cinemaCommand(current,"controls",0);
                current.cinema.setVisibility(View.VISIBLE);
                current.cinema.update(seconds,duration,sample.optBoolean("playing") &&
                        !sample.optBoolean("paused") && !sample.optBoolean("ended"));
            }
            current.player.setKeepScreenOn(sample.optBoolean("playing"));
            current.duration = duration;
            current.lastSeen = time;
            if (!current.resumeReady) {
                if (seconds >= current.startAt - 2 || duration <= current.startAt+1) current.resumeReady = true;
                else if (seconds <= 12 && duration > current.startAt + 1) {
                    reply.postMessage(object("seek", current.startAt).toString());
                }
            }
            if (!current.resumeReady || !sample.optBoolean("started")) return;
            current.position = (long) seconds;
            boolean ended=sample.optBoolean("ended");
            boolean edge=ended && !current.ended;
            current.ended=ended;
            if(edge && current.cinema.autoEnabled() && (current.next!=null || current.animeNext!=null)){
                advance();
                return;
            }
            if (sample.optBoolean("justPaused") || time - current.lastWrite >= 15000) save(current);
        } catch (Exception ignored) { }
    }

    private void save(Session current) {
        if(current.anime!=null){
            if(current.position>0 && current.position!=current.lastSaved && !current.completed && current.requestId==null){
                emit("animeProgress",object("item",current.anime.data,"seconds",current.position));
                current.lastSaved=current.position;current.lastWrite=SystemClock.elapsedRealtime();
            }
            return;
        }
        if (current.tracking == null || current.position < 1 || current.position == current.lastSaved ||
                current.completed || current.requestId != null) return;
        if (outbox.save(current.tracking, current.position)) {
            current.lastSaved = current.position;
            current.lastWrite = SystemClock.elapsedRealtime();
            emit("progress", null);
        }
    }

    private boolean canFinish(Session current) {
        if(current!=null && current.anime!=null)return java.util.Objects.equals(current.anime.owner,completionOwner);
        return current != null && current.tracking != null && current.tracking.owner.equals(completionOwner);
    }

    private void refreshControls() {
        if(session==null||controls==null)return;
        String next=session.animeNext!=null?"Episodio "+session.animeNext.data.optString("n"):
                session.next==null?null:session.next.label();
        controls.update(canFinish(session),session.completed,session.requestId!=null,session.markStatus,next);
    }

    private void confirm() {
        Session current = session;
        if (!canFinish(current) || current.completed || current.requestId != null || homeChannel == null) return;
        current.requestId = UUID.randomUUID().toString();
        String id = current.requestId;
        current.markStatus = "Salvataggio…";
        refreshControls();
        if(current.anime!=null)emit("animeProgress",object("item",current.anime.data,"requestId",id,"seconds",0));
        else emit("finish", object("requestId", id, "owner", current.tracking.owner, "target", current.tracking.target));
        ui.postDelayed(() -> {
            if (session == current && id.equals(current.requestId)) {
                current.requestId=null;
                current.advanceAfterSave=false;
                current.markStatus="Riprova il salvataggio";
                refreshControls();
            }
        }, 15000);
    }

    private android.content.SharedPreferences offlineState(){return getSharedPreferences("offline-watched",0);}
    private String pendingOffline;
    private long retryOfflineAt;
    private void flushOffline(){
        if(homeChannel==null || completionOwner==null || SystemClock.elapsedRealtime()<retryOfflineAt)return;
        for(java.util.Map.Entry<String,?> item:offlineState().getAll().entrySet()){
            if(!item.getKey().startsWith("queue:"))continue;
            try{
                JSONObject event=new JSONObject((String)item.getValue());
                if(!completionOwner.equals(event.optString("owner")))continue;
                pendingOffline=item.getKey();retryOfflineAt=SystemClock.elapsedRealtime()+60000;
                emit("finish",event);return;
            }catch(org.json.JSONException ignored){}
        }
    }
    private boolean offlineResult(String id,JSONObject result){
        if(!("queue:"+id).equals(pendingOffline))return false;
        if(result.optBoolean("ok")){offlineState().edit().remove(pendingOffline).apply();retryOfflineAt=0;}
        pendingOffline=null;flushOffline();return true;
    }
    private void finishResult(String id, JSONObject result) {
        Session current = session;
        if (!canFinish(current) || current.anime!=null || !id.equals(current.requestId)) return;
        current.requestId = null;
        current.completed = result.optBoolean("ok");
        boolean advance=current.advanceAfterSave;
        current.advanceAfterSave=false;
        if(current.completed)outbox.completed(current.tracking);
        else if(advance){
            save(current);
            Toast.makeText(this,"Salvataggio non riuscito. Riprova con Prossimo episodio.",Toast.LENGTH_LONG).show();
        }
        current.markStatus = current.completed ? null : "Riprova il salvataggio";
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
        if(advance && current.completed)advance();
    }

    private void advance() {
        if (session == null || (session.next == null && session.animeNext==null)) return;
        if (!session.completed) {
            if (!canFinish(session) || homeChannel==null) {
                Toast.makeText(this,"Accedi e verifica la connessione per salvare la visione.",Toast.LENGTH_LONG).show();
                return;
            }
            session.advanceAfterSave=true;
            if(session.requestId==null)confirm();
            return;
        }
        boolean expanded=session.expanded;
        if(session.animeNext!=null){
            AnimeEpisode next=session.animeNext;
            if(!java.util.Objects.equals(next.owner,completionOwner))return;
            closePlayer();playAnime(next,next.data.optLong("resume"));
            if(expanded&&session!=null)expandCinema(session,true);
            return;
        }
        Next next = session.next;
        closePlayer();
        openPlayer(next.url, next.tracking, 0, true);
        if(expanded&&session!=null)expandCinema(session,true);
    }

    private void closePlayer() {
        Session current = session;
        if (current == null) return;
        if(current.pipControls!=null)current.pipControls.close();
        save(current);
        if(current.audio!=null)current.audio.dismiss();
        exitFullscreen();
        root.removeView(playerPanel);
        current.stage.removeView(current.player);
        if(current.expanded)setFullscreen(false);
        session = null;
        controls = null;
        setPipChromeHidden(false);
        updatePictureInPictureParams();
        playerPanel = null;
        current.player.stopLoading();
        current.player.destroy();
        home.requestFocus();
    }

    private void exitFullscreen() {
        if (fullscreenView == null) return;
        View view = fullscreenView;
        WebChromeClient.CustomViewCallback callback = fullscreenCallback;
        fullscreenView = null;
        fullscreenCallback = null;
        root.removeView(view);
        setFullscreen(false);
        if (controls != null) controls.toolbar.setVisibility(pipChromeHidden ? View.GONE : View.VISIBLE);
        updatePictureInPictureParams();
        if (callback != null) callback.onCustomViewHidden();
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

    private PictureInPictureParams pipParams() {
        if(session==null || session.pipControls==null)return PipControls.empty();
        View video=fullscreenView!=null?fullscreenView:session.player;
        return session.pipControls.params(video,session.pip.width(),session.pip.height(),
                session.pip.isPlaying(),session.pipChannel!=null);
    }

    private void updatePictureInPictureParams() {
        if (!pipSupported || isFinishing() || isDestroyed()) return;
        try {
            setPictureInPictureParams(pipParams());
        } catch (IllegalStateException | IllegalArgumentException ignored) {
            // Device or system settings can make PiP unavailable.
        }
    }

    private void setPipChromeHidden(boolean hidden) {
        if (pipChromeHidden == hidden) return;
        pipChromeHidden = hidden;
        if(session!=null && session.cinema!=null && hidden)session.cinema.setVisibility(View.GONE);
        if(hidden && session!=null && session.audio!=null)session.audio.dismiss();
        if (home != null) home.setVisibility(hidden ? View.INVISIBLE : View.VISIBLE);
        if (controls != null) {
            controls.toolbar.setVisibility(hidden || fullscreenView != null || (session!=null && session.expanded) ? View.GONE : View.VISIBLE);
        }
        root.requestApplyInsets();
    }

    @Override protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (Build.VERSION.SDK_INT >= 31 || !pipSupported || session == null || !session.pip.isPlaying()
                || isInPictureInPictureMode()) return;
        try {
            enterPictureInPictureMode(pipParams());
        } catch (IllegalStateException | IllegalArgumentException ignored) {
            // Continue the normal background transition if PiP cannot open.
        }
    }

    @Override public void onPictureInPictureModeChanged(boolean inPip, Configuration configuration) {
        super.onPictureInPictureModeChanged(inPip, configuration);
        setPipChromeHidden(inPip && session != null);
        updatePictureInPictureParams();
    }

    @Override public void onBackPressed() {
        if (fullscreenView != null) exitFullscreen();
        else if(session!=null && session.expanded)expandCinema(session,false);
        else if (session != null) closePlayer();
        else if (home.canGoBack()) home.goBack();
        else super.onBackPressed();
    }

    @Override protected void onPause() {
        if (session != null) save(session);
        home.onPause();
        CookieManager.getInstance().flush();
        super.onPause();
    }

    private void openUpdates() {
        startActivity(new android.content.Intent(this, UpdateActivity.class));
    }

    private JSONObject updateBadge() {
        return object("version", AppUpdates.get(this).availableVersion());
    }

    private final Runnable updateNotice = () -> emit("updates", updateBadge());
    private final Runnable checkUpdates = new Runnable() {
        @Override public void run() {
            AppUpdates.get(MainActivity.this).check(false);
            ui.postDelayed(this, AppUpdates.INTERVAL);
        }
    };

    @Override protected void onStop() {
        ui.removeCallbacks(checkUpdates);
        AppUpdates.get(this).unlisten(updateNotice);
        if (session != null) {
            save(session);
            session.player.onPause();
        }
        if(DownloadService.onChange==downloadChanged)DownloadService.onChange=null;
        super.onStop();
    }

    @Override protected void onStart() {
        super.onStart();
        DownloadService.onChange=downloadChanged;
        AppUpdates.get(this).listen(updateNotice);
        ui.postDelayed(checkUpdates, 6000);
        downloadChanged.run();
        if (session != null) session.player.onResume();
        flushOffline();
    }

    @Override protected void onResume() {
        super.onResume();
        if (home != null) home.onResume();
        if (pipChromeHidden && !isInPictureInPictureMode()) setPipChromeHidden(false);
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        home.saveState(state);
        super.onSaveInstanceState(state);
    }

    @Override protected void onDestroy() {
        AppUpdates.get(this).unlisten(updateNotice);
        endPreparation("Download annullato.");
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

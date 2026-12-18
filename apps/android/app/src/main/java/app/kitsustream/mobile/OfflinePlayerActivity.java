package app.kitsustream.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.PictureInPictureParams;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.*;
import androidx.media3.common.*;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.ui.PlayerView;
import com.arthenica.ffmpegkit.*;
import org.json.*;
import java.util.*;

@androidx.annotation.OptIn(markerClass=androidx.media3.common.util.UnstableApi.class)
public final class OfflinePlayerActivity extends Activity {
    private JSONObject target;
    private String owner, watchedKey, resumeIdentity, resumeUri;
    private OfflineResume resume;
    private long nextCheckpoint;
    private boolean suppressCheckpoint;
    private void savePoint(){
        if(player!=null && !suppressCheckpoint && player.getPlaybackState()==Player.STATE_READY){
            resume.save(resumeIdentity,resumeUri,player.getCurrentPosition());
        }
    }
    private void clearPoint(){
        suppressCheckpoint=true;
        resume.save(resumeIdentity,resumeUri,0);
    }
    private DownloadsActivity.Entry following;
    static android.content.Intent intent(android.content.Context c,DownloadsActivity.Entry item){
        android.content.Intent intent=new android.content.Intent(c,OfflinePlayerActivity.class).setData(item.uri)
                .putExtra("title",item.label).putExtra("series",item.series)
                .putExtra("season",item.season).putExtra("episode",item.episode);
        JSONObject data=item.target();
        if(data!=null)intent.putExtra("target",data.toString());
        return intent;
    }
    private android.content.SharedPreferences watched(){return getSharedPreferences("offline-watched",0);}
    private void setupActions(Uri file){
        try{
            target=new JSONObject(getIntent().getStringExtra("target"));
            if("tv".equals(target.optString("kind")))cinema.episodeTitle(target.optString("title"),
                    "Stagione "+target.optInt("season")+" · Episodio "+target.optInt("episode"));
            if(!target.has("poster"))target.put("poster",JSONObject.NULL);
        }catch(Exception ignored){}
        owner=watched().getString("owner","");
        String identity=target==null?null:LocalDownloads.key(target);
        resumeIdentity=identity;
        resumeUri=file.toString();
        resume=new OfflineResume(this,owner);
        watchedKey="seen:"+owner+":"+(identity==null?file.toString():identity);
        actionBar=cinema.offlineActions(this::confirmWatched,this::openFollowing);
        layout.addView(actionBar,0,new LinearLayout.LayoutParams(-1,-2));
        refreshWatched();
        int season=target==null?getIntent().getIntExtra("season",-1):target.optInt("season",-1);
        int ep=target==null?getIntent().getIntExtra("episode",-1):target.optInt("episode",-1);
        if(season<0 || ep<1)return;
        cinema.series(true);
        String series=target==null?getIntent().getStringExtra("series"):target.optString("title");
        int id=target==null?0:target.optInt("tmdbId");
        new Thread(()->{
            Map<String,DownloadsActivity.Entry> all=new LinkedHashMap<>();
            DownloadsActivity.scanFiles(this,getSharedPreferences("library-folders",0).getAll().keySet(),all);
            int last=getSharedPreferences("offline-seasons",0).getInt(id+"/"+season,0);
            int wantedSeason=last==ep?season+1:season,wantedEpisode=last==ep?1:ep+1;
            for(DownloadsActivity.Entry item:all.values()){
                JSONObject known=item.target();
                boolean same=id>0 && known!=null?known.optInt("tmdbId")==id && "tv".equals(known.optString("kind")):
                        series!=null && series.equalsIgnoreCase(item.series);
                if(same && item.season==wantedSeason && item.episode==wantedEpisode && LocalDownloads.available(getContentResolver(),item.uri)){
                    runOnUiThread(()->{
                        if(isDestroyed() || isFinishing())return;
                        following=item;cinema.next.setText("Prossimo episodio · S"+item.season+" E"+item.episode);
                        cinema.next.setVisibility(View.VISIBLE);
                        if(player!=null && player.getPlaybackState()==Player.STATE_ENDED && cinema.autoEnabled())openFollowing();
                    });break;
                }
            }
        },"KitsuNextDownload").start();
    }
    private void openFollowing(){
        if(following==null || isFinishing())return;
        if(!LocalDownloads.available(getContentResolver(),following.uri)){
            following=null;cinema.next.setVisibility(View.GONE);
            Toast.makeText(this,"Il file non è più disponibile",Toast.LENGTH_SHORT).show();return;
        }
        android.content.Intent next=intent(this,following);
        if(following.target()==null && target!=null){
            try{
                JSONObject data=new JSONObject(target.toString()).put("season",following.season).put("episode",following.episode);
                next.putExtra("target",data.toString());
            }catch(org.json.JSONException ignored){}
        }
        if(!storeWatched())return;
        startActivity(next);finish();
    }
    private void refreshWatched(){
        boolean seen=watched().getBoolean(watchedKey,false);
        cinema.watched.setEnabled(!seen);cinema.watched.setText(seen?"✓ Segnato come visto":"Segna come visto");
        cinema.watched.setContentDescription(cinema.watched.getText());
    }
    private void confirmWatched(){
        boolean sync=target!=null && !owner.isEmpty() && owner.equals(watched().getString("owner",""));
        picker=new AlertDialog.Builder(this).setTitle("Segnare come visto?")
                .setMessage(sync?"La visione si sincronizzerà con il tuo account quando aprirai KitsuStream online.":"La visione verrà salvata su questo telefono.")
                .setNegativeButton("Annulla",null).setPositiveButton("Segna come visto",(dialog,which)->{
                    storeWatched();
                }).show();
    }
    private boolean storeWatched(){
        if(!watched().getBoolean(watchedKey,false)){
            android.content.SharedPreferences.Editor edit=watched().edit().putBoolean(watchedKey,true);
            if(target!=null && !owner.isEmpty() && owner.equals(watched().getString("owner",""))){
                String request=UUID.randomUUID().toString();
                edit.putString("queue:"+request,PlaybackData.object("requestId",request,"owner",owner,"target",target).toString());
            }
            if(!edit.commit()){
                Toast.makeText(this,"Salvataggio non riuscito",Toast.LENGTH_LONG).show();
                return false;
            }
        }
        clearPoint();refreshWatched();
        return true;

    }
    private boolean expanded;
    private PipControls pipControls;
    private LinearLayout layout,actionBar;
    private void fullscreen(boolean value){
        expanded=value;
        actionBar.setVisibility(value||isInPictureInPictureMode()?View.GONE:View.VISIBLE);
        cinema.fullscreenLabel(value);
        if(android.os.Build.VERSION.SDK_INT>=30){
            android.view.WindowInsetsController bars=getWindow().getInsetsController();
            if(bars!=null){
                bars.setSystemBarsBehavior(android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                if(value)bars.hide(android.view.WindowInsets.Type.systemBars());
                else bars.show(android.view.WindowInsets.Type.systemBars());
            }
        }else getWindow().getDecorView().setSystemUiVisibility(value?View.SYSTEM_UI_FLAG_FULLSCREEN|View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY:View.SYSTEM_UI_FLAG_VISIBLE);
        layout.requestApplyInsets();
    }
    @Override public void onBackPressed(){if(expanded)fullscreen(false);else super.onBackPressed();}
    private ExoPlayer player;
    private PlayerView surface;
    private CinemaControls cinema;
    private void resumeVideo(){
        if(player==null)return;
        if(player.getPlaybackState()==Player.STATE_ENDED){suppressCheckpoint=false;player.seekTo(0);}
        player.play();
    }

    private void pipCommand(PipControls.Command command){
        if(player==null)return;
        if(command==PipControls.Command.PAUSE)player.pause();
        else if(command==PipControls.Command.PLAY)resumeVideo();
        else {
            long to=Math.max(0,player.getCurrentPosition()+command.seconds*1000L);
            long duration=player.getDuration();
            player.seekTo(duration>0?Math.min(duration,to):to);
        }
    }

    private PictureInPictureParams pipParams(){
        if(player==null || pipControls==null)return PipControls.empty();
        VideoSize size=player.getVideoSize();
        return pipControls.params(surface,Math.round(size.width*size.pixelWidthHeightRatio),size.height,
                player.isPlaying(),player.getPlaybackState()!=Player.STATE_IDLE);
    }

    private void updatePip(){
        if(pipControls==null || isFinishing() || isDestroyed())return;
        try {setPictureInPictureParams(pipParams());}
        catch(IllegalStateException|IllegalArgumentException ignored){/* PiP unavailable on this device. */}
    }

    @Override protected void onUserLeaveHint(){
        super.onUserLeaveHint();
        if(android.os.Build.VERSION.SDK_INT>=31 || pipControls==null || player==null ||
                !player.isPlaying() || isInPictureInPictureMode() || isFinishing())return;
        try {enterPictureInPictureMode(pipParams());}
        catch(IllegalStateException|IllegalArgumentException ignored){/* Continue in the background. */}
    }

    @Override public void onPictureInPictureModeChanged(boolean inPip,Configuration configuration){
        super.onPictureInPictureModeChanged(inPip,configuration);
        if(cinema==null || actionBar==null)return;
        if(inPip && picker!=null)picker.dismiss();
        cinema.setVisibility(inPip?View.GONE:View.VISIBLE);
        actionBar.setVisibility(inPip||expanded?View.GONE:View.VISIBLE);
        if(!inPip)cinema.showControls(true);
        updatePip();
    }
    private final android.os.Handler timer=new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable refresh=new Runnable(){public void run(){
        if(player==null)return;
        if(!isInPictureInPictureMode())cinema.update(player.getCurrentPosition()/1000.0,
                Math.max(0,player.getDuration())/1000.0,player.isPlaying());
        long now=android.os.SystemClock.elapsedRealtime();
        if(player.isPlaying() && now>=nextCheckpoint){savePoint();nextCheckpoint=now+5000;}
        timer.postDelayed(this,450);
    }};
    private long position;
    private boolean playing=true;
    private String chosenAudio, chosenText;
    private boolean restoreChoices;
    private final Map<Integer,List<String>> names=new HashMap<>();
    private android.app.Dialog picker;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        Uri file=getIntent().getData();
        if(file==null || !"content".equals(file.getScheme())){finish();return;}
        if(state!=null){
            position=state.getLong("position");
            playing=state.getBoolean("playing",true);
            chosenAudio=state.getString("audio");
            chosenText=state.getString("text");
        }
        FrameLayout root=new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        layout=new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setOnApplyWindowInsetsListener((v,insets)->{
            v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets;
        });
        setContentView(layout);
        layout.addView(root,new LinearLayout.LayoutParams(-1,0,1));
        surface=new PlayerView(this);
        surface.setShowSubtitleButton(false);
        surface.setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING);
        root.addView(surface,new FrameLayout.LayoutParams(-1,-1));
        surface.setUseController(false);
        String series=getIntent().getStringExtra("series");
        int number=getIntent().getIntExtra("episode",0);
        String label=getIntent().getStringExtra("title");
        String detail=number>0?"Stagione "+getIntent().getIntExtra("season",1)+" · Episodio "+number:"";
        cinema=new CinemaControls(this,number>0&&series!=null?series:label,detail,new CinemaControls.Actions(){
            public void toggle(){if(player!=null){if(player.getPlayWhenReady())player.pause();else resumeVideo();}}
            public void seek(double seconds){if(player!=null)player.seekTo((long)(seconds*1000));}
            public void tracks(){
                AudioPanel panel=new AudioPanel(OfflinePlayerActivity.this);
                choose(panel,C.TRACK_TYPE_AUDIO);
                choose(panel,C.TRACK_TYPE_TEXT);
                picker=panel.show();
            }
        },null,()->fullscreen(!expanded));
        root.addView(cinema,new FrameLayout.LayoutParams(-1,-1));
        setupActions(file);
        if(getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)){
            pipControls=new PipControls(this,this::pipCommand);
            surface.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->updatePip());
        }
        if(isInPictureInPictureMode()){
            cinema.setVisibility(View.GONE);
            actionBar.setVisibility(View.GONE);
        }
        if(state==null)position=resume.read(resumeIdentity,resumeUri);
        else suppressCheckpoint=state.getBoolean("suppressCheckpoint");
        if(state!=null){
            fullscreen(state.getBoolean("expanded"));
            cinema.restoreFullscreenPending(state.getBoolean("fullscreenPending"));
        }
        if(!BuildConfig.MOBILE_COMPAT)new Thread(()->readNames(file),"KitsuTrackNames").start();
    }

    // Track names preserve labels such as English [CC] and Chinese (Traditional).
    private void readNames(Uri file){
        try{
            String input=FFmpegKitConfig.getSafParameterForRead(this,file);
            FFprobeSession result=FFprobeKit.executeWithArguments(new String[]{"-v","error","-show_entries",
                    "stream=codec_type:stream_tags=handler_name,title","-of","json",input});
            JSONArray streams=new JSONObject(result.getOutput()).getJSONArray("streams");
            Map<Integer,List<String>> labels=new HashMap<>();
            for(int i=0;i<streams.length();i++){
                JSONObject stream=streams.getJSONObject(i);
                String type=stream.optString("codec_type");
                int kind="audio".equals(type)?C.TRACK_TYPE_AUDIO:C.TRACK_TYPE_TEXT;
                if(!"audio".equals(type) && !"subtitle".equals(type))continue;
                JSONObject tags=stream.optJSONObject("tags");
                labels.computeIfAbsent(kind,k->new ArrayList<>()).add(tags==null?"":tags.optString("title",tags.optString("handler_name")));
            }
            runOnUiThread(()->{if(!isDestroyed())names.putAll(labels);});
        }catch(Exception ignored){/* Language codes are available directly from the player. */}
    }

    @Override protected void onStart(){
        super.onStart();
        if(isFinishing())return;
        restoreChoices=true;
        player=new ExoPlayer.Builder(this).build();
        player.setAudioAttributes(new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(),true);
        surface.setPlayer(player);
        player.addListener(new Player.Listener(){
            @Override public void onEvents(Player source,Player.Events events){
                if(events.containsAny(Player.EVENT_IS_PLAYING_CHANGED,Player.EVENT_VIDEO_SIZE_CHANGED,
                        Player.EVENT_PLAYBACK_STATE_CHANGED))updatePip();
            }
            @Override public void onIsPlayingChanged(boolean active){
                surface.setKeepScreenOn(active);
                if(active&&!isInPictureInPictureMode())cinema.onPlaybackStarted();
                if(!active)savePoint();
            }
            @Override public void onPlaybackStateChanged(int state){
                if(state==Player.STATE_ENDED){
                    clearPoint();
                    if(cinema.autoEnabled() && following!=null)openFollowing();
                }
            }
            @Override public void onTracksChanged(Tracks tracks){


                if(restoreChoices && !tracks.getGroups().isEmpty()){
                    restoreChoices=false;
                    restore(C.TRACK_TYPE_AUDIO,chosenAudio);
                    restore(C.TRACK_TYPE_TEXT,chosenText);
                }
            }
            @Override public void onPlayerError(PlaybackException error){
                new AlertDialog.Builder(OfflinePlayerActivity.this).setTitle("Riproduzione offline")
                    .setMessage("Impossibile leggere questo video. Controlla che il file sia ancora disponibile.")
                    .setPositiveButton("Torna alla scheda",(d,w)->finish()).show();
            }
        });
        player.setMediaItem(new MediaItem.Builder().setUri(getIntent().getData()).build());
        player.seekTo(position);player.setPlayWhenReady(playing);player.prepare();timer.post(refresh);
    }
    private static final class Choice{
        final Tracks.Group group; final int index; final String label,key;
        Choice(Tracks.Group g,int i,String name){group=g;index=i;label=name;key=g.getTrackFormat(i).id+"|"+g.getTrackFormat(i).language+"|"+i;}
    }
    private List<Choice> options(int type){
        List<Choice> out=new ArrayList<>();
        if(player==null)return out;
        List<String> fileNames=names.get(type);int ordinal=0;
        for(Tracks.Group g:player.getCurrentTracks().getGroups()){
            if(g.getType()!=type)continue;
            for(int i=0;i<g.length;i++,ordinal++){
                if(!g.isTrackSupported(i))continue;
                Format f=g.getTrackFormat(i);
                String name=fileNames!=null && ordinal<fileNames.size()?fileNames.get(ordinal):"";
                if(name.isEmpty() || name.endsWith("Handler")) name=f.label==null?"":f.label;
                if(name.isEmpty() && f.language!=null)name=Locale.forLanguageTag(f.language).getDisplayLanguage(Locale.ITALIAN);
                if(name.isEmpty())name="Traccia "+(ordinal+1);
                out.add(new Choice(g,i,name));
            }
        }
        return out;
    }
    private void apply(int type,Choice choice){
        TrackSelectionParameters.Builder params=player.getTrackSelectionParameters().buildUpon()
                .clearOverridesOfType(type).setTrackTypeDisabled(type,choice==null);
        if(choice!=null)params.setOverrideForType(new TrackSelectionOverride(choice.group.getMediaTrackGroup(),choice.index));
        player.setTrackSelectionParameters(params.build());
    }
    private void restore(int type,String key){
        if(key==null)return;
        if(type==C.TRACK_TYPE_TEXT && key.isEmpty()){apply(type,null);return;}
        for(Choice choice:options(type))if(choice.key.equals(key)){apply(type,choice);break;}
    }
    private void choose(AudioPanel panel,int type){
        List<Choice> entries=options(type);
        if(entries.isEmpty())return;
        boolean text=type==C.TRACK_TYPE_TEXT;
        List<String> labels=new ArrayList<>();int checked=text?0:-1;
        if(text)labels.add("Disattivati");
        for(Choice option:entries){
            if(option.group.isTrackSelected(option.index))checked=labels.size();
            labels.add(option.label);
        }
        panel.add(text?"Sottotitoli":"Audio",labels.toArray(new String[0]),checked,which->{
            if(player==null)return;
            Choice selected=text && which==0?null:entries.get(which-(text?1:0));
            apply(type,selected);
            if(text)chosenText=selected==null?"":selected.key;else chosenAudio=selected.key;
        });
    }
    @Override protected void onSaveInstanceState(Bundle out){
        super.onSaveInstanceState(out);
        out.putBoolean("suppressCheckpoint",suppressCheckpoint);
        out.putBoolean("expanded",expanded);
        out.putBoolean("fullscreenPending",cinema.fullscreenPending());
        out.putLong("position",player==null?position:player.getCurrentPosition());
        out.putBoolean("playing",player==null?playing:player.getPlayWhenReady());
        out.putString("audio",chosenAudio);out.putString("text",chosenText);
    }
    @Override protected void onPause(){savePoint();super.onPause();}
    @Override protected void onStop(){
        timer.removeCallbacks(refresh);
        if(picker!=null){picker.dismiss();picker=null;}
        if(player!=null){
            savePoint();
            position=player.getPlaybackState()==Player.STATE_ENDED?0:player.getCurrentPosition();playing=player.getPlayWhenReady();
            surface.setPlayer(null);player.release();player=null;
            updatePip();
        }
        super.onStop();
    }
    @Override protected void onDestroy(){
        if(pipControls!=null)pipControls.close();
        super.onDestroy();
    }
}

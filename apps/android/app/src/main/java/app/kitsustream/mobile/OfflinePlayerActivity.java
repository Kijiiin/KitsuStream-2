package app.kitsustream.mobile;

import android.app.Activity;
import android.app.AlertDialog;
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

public final class OfflinePlayerActivity extends Activity {
    private ExoPlayer player;
    private PlayerView surface;
    private Button audio, subtitles;
    private long position;
    private boolean playing=true;
    private String chosenAudio, chosenText;
    private boolean restoreChoices;
    private final Map<Integer,List<String>> names=new HashMap<>();
    private AlertDialog picker;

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
        root.setOnApplyWindowInsetsListener((v,insets)->{
            v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets;
        });
        setContentView(root);
        surface=new PlayerView(this);
        surface.setShowSubtitleButton(false);
        surface.setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING);
        root.addView(surface,new FrameLayout.LayoutParams(-1,-1));
        LinearLayout bar=new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(0xe021192b);
        root.addView(bar,new FrameLayout.LayoutParams(-1,-2,Gravity.TOP));
        Button back=button("‹",v->finish());
        back.setContentDescription("Torna alla scheda");
        bar.addView(back,dp(48),dp(48));
        TextView title=new TextView(this);
        title.setText(getIntent().getStringExtra("title"));title.setTextColor(Color.WHITE);
        title.setMaxLines(2);title.setEllipsize(android.text.TextUtils.TruncateAt.END);
        bar.addView(title,new LinearLayout.LayoutParams(0,ViewGroup.LayoutParams.WRAP_CONTENT,1));
        audio=button("Audio",v->choose(C.TRACK_TYPE_AUDIO));
        subtitles=button("Sottotitoli",v->choose(C.TRACK_TYPE_TEXT));
        audio.setEnabled(false);subtitles.setEnabled(false);
        bar.addView(audio);bar.addView(subtitles);
        surface.setControllerVisibilityListener((PlayerView.ControllerVisibilityListener)bar::setVisibility);
        new Thread(()->readNames(file),"KitsuTrackNames").start();
    }

    private Button button(String text,View.OnClickListener action){
        Button b=new Button(this,null,android.R.attr.borderlessButtonStyle);
        b.setMinWidth(0);b.setMinimumWidth(0);b.setPadding(dp(8),0,dp(8),0);
        b.setText(text);b.setAllCaps(false);b.setTextSize(14);b.setOnClickListener(action);
        return b;
    }
    private int dp(int value){return Math.round(value*getResources().getDisplayMetrics().density);}

    // MP4 handler names preserve labels such as English [CC] and Chinese (Traditional).
    private void readNames(Uri file){
        try{
            String input=FFmpegKitConfig.getSafParameterForRead(this,file);
            FFprobeSession result=FFprobeKit.executeWithArguments(new String[]{"-v","error","-show_entries",
                    "stream=codec_type:stream_tags=handler_name","-of","json",input});
            JSONArray streams=new JSONObject(result.getOutput()).getJSONArray("streams");
            Map<Integer,List<String>> labels=new HashMap<>();
            for(int i=0;i<streams.length();i++){
                JSONObject stream=streams.getJSONObject(i);
                String type=stream.optString("codec_type");
                int kind="audio".equals(type)?C.TRACK_TYPE_AUDIO:C.TRACK_TYPE_TEXT;
                if(!"audio".equals(type) && !"subtitle".equals(type))continue;
                JSONObject tags=stream.optJSONObject("tags");
                labels.computeIfAbsent(kind,k->new ArrayList<>()).add(tags==null?"":tags.optString("handler_name"));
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
            @Override public void onIsPlayingChanged(boolean active){surface.setKeepScreenOn(active);}
            @Override public void onTracksChanged(Tracks tracks){
                audio.setEnabled(!options(C.TRACK_TYPE_AUDIO).isEmpty());
                subtitles.setEnabled(!options(C.TRACK_TYPE_TEXT).isEmpty());
                if(restoreChoices && !tracks.getGroups().isEmpty()){
                    restoreChoices=false;
                    restore(C.TRACK_TYPE_AUDIO,chosenAudio);
                    restore(C.TRACK_TYPE_TEXT,chosenText);
                }
            }
            @Override public void onPlayerError(PlaybackException error){
                new AlertDialog.Builder(OfflinePlayerActivity.this).setTitle("Riproduzione offline")
                    .setMessage("Impossibile leggere questo MP4. Controlla che il file sia ancora disponibile.")
                    .setPositiveButton("Torna alla scheda",(d,w)->finish()).show();
            }
        });
        player.setMediaItem(new MediaItem.Builder().setUri(getIntent().getData()).setMimeType(MimeTypes.VIDEO_MP4).build());
        player.seekTo(position);player.setPlayWhenReady(playing);player.prepare();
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
    private void choose(int type){
        List<Choice> entries=options(type);
        if(entries.isEmpty())return;
        boolean text=type==C.TRACK_TYPE_TEXT;
        List<String> labels=new ArrayList<>();int checked=text?0:-1;
        if(text)labels.add("Disattivati");
        for(Choice option:entries){
            if(option.group.isTrackSelected(option.index))checked=labels.size();
            labels.add(option.label);
        }
        picker=new AlertDialog.Builder(this).setTitle(text?"Sottotitoli":"Audio")
                .setSingleChoiceItems(labels.toArray(new String[0]),checked,(dialog,which)->{
                    if(player!=null){
                        Choice selected=text && which==0?null:entries.get(which-(text?1:0));
                        apply(type,selected);
                        if(text)chosenText=selected==null?"":selected.key;else chosenAudio=selected.key;
                    }
                    dialog.dismiss();
                }).setNegativeButton("Chiudi",null).show();
    }
    @Override protected void onSaveInstanceState(Bundle out){
        super.onSaveInstanceState(out);
        out.putLong("position",player==null?position:player.getCurrentPosition());
        out.putBoolean("playing",player==null?playing:player.getPlayWhenReady());
        out.putString("audio",chosenAudio);out.putString("text",chosenText);
    }
    @Override protected void onStop(){
        if(picker!=null){picker.dismiss();picker=null;}
        if(player!=null){
            position=player.getCurrentPosition();playing=player.getPlayWhenReady();
            surface.setPlayer(null);player.release();player=null;
        }
        super.onStop();
    }
}

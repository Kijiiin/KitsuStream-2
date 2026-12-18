package app.kitsustream.mobile;

import androidx.webkit.JavaScriptReplyProxy;
import org.json.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;
import static app.kitsustream.mobile.PlaybackData.object;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.concurrent.ExecutorService;

/** Keep WebView/network I/O isolated, and exercise the real activity's resume/finish transitions. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk=34,qualifiers="w390dp-h844dp-port-mdpi")
public class PlaybackFlowTest {
    private MainActivity activity;
    private static class Bridge extends JavaScriptReplyProxy {
        JSONObject finish,progress,latestCommand;
        @Override public void postMessage(String raw) {
            try{
                JSONObject message=new JSONObject(raw);
                if(message.has("cinema"))latestCommand=message;
                if("finish".equals(message.optString("event")))finish=message.getJSONObject("value");
                if("animeProgress".equals(message.optString("event")))progress=message.getJSONObject("value");
            }catch(JSONException bad){throw new AssertionError(bad);}
        }
        @Override public void postMessage(byte[] bytes){throw new AssertionError();}
    }
    private final Bridge bridge=new Bridge();
    private Object field(Object host,String name,Object... value)throws Exception{
        Field f=host.getClass().getDeclaredField(name);f.setAccessible(true);
        if(value.length>0)f.set(host,value[0]);
        return f.get(host);
    }
    private void invoke(String name,Object... params)throws Exception{
        for(Method m:MainActivity.class.getDeclaredMethods()){
            if(m.getName().equals(name)&&m.getParameterCount()==params.length){
                m.setAccessible(true);m.invoke(activity,params);return;
            }
        }
        fail(name);
    }
    @Before public void init()throws Exception{
        activity=Robolectric.buildActivity(MainActivity.class).setup().get();
        field(activity,"completionOwner","alice");field(activity,"homeChannel",bridge);
        field(activity,"bridgesAvailable",false);
        // Keep the worker occupied, supply deterministic next-episode data below.
        ((ExecutorService)field(activity,"network")).execute(()->{
            try{Thread.sleep(15000);}catch(InterruptedException ignored){}
        });
    }
    @After public void close()throws Exception{
        if(activity!=null)((ExecutorService)field(activity,"network")).shutdownNow();
    }
    private Object start(boolean auto)throws Exception{
        PlaybackData.Tracking t=PlaybackData.Tracking.parse(object("owner","alice","target",
            object("kind","tv","title","Serie","season",1,"episode",1,"tmdbId",42)));
        activity.getSharedPreferences("cinema",0).edit().putBoolean("autoNext",auto).apply();
        invoke("openPlayer","https://example.test/1",t,0L,true);
        Object s=field(activity,"session");
        field(s,"next",new PlaybackData.Next("https://example.test/2",t.at(1,2)));
        invoke("refreshControls");
        sample(s,84,false);
        assertEquals(1,queue().length());
        return s;
    }
    private void sample(Object s,int seconds,boolean ended)throws Exception{
        invoke("sample",s,object("frame","mock","duration",1200,"seconds",seconds,"started",true,"justPaused",true,"paused",ended,"ended",ended).toString(),bridge);
    }
    private JSONArray queue()throws Exception{
        return ((PlaybackData.Outbox)field(activity,"outbox")).read("alice");
    }
    private void finish(boolean ok)throws Exception{
        assertNotNull(bridge.finish);
        assertEquals("alice",bridge.finish.getString("owner"));
        assertEquals(1,bridge.finish.getJSONObject("target").getInt("episode"));
        invoke("finishResult",bridge.finish.getString("requestId"),object("ok",ok));
    }
    @Test public void manualNextWaitsForAckAndClearsProgress()throws Exception{
        Object old=start(false);
        invoke("advance");assertSame(old,field(activity,"session"));
        finish(true);
        Object next=field(activity,"session");
        assertNotSame(old,next);assertEquals(2,((PlaybackData.Tracking)field(next,"tracking")).episode);
        assertEquals(0,queue().length());
    }
    @Test public void autoNextPreservesFullscreen()throws Exception{
        Object old=start(true);invoke("expandCinema",old,true);
        sample(old,1200,true);finish(true);
        Object next=field(activity,"session");assertNotSame(old,next);
        assertEquals(true,field(next,"expanded"));assertEquals(0,queue().length());
    }
    private void playing(Object s,double duration,boolean active)throws Exception{
        invoke("sample",s,object("frame","mock","duration",duration,"seconds",2,
                "started",active,"playing",active,"paused",!active,"ended",false).toString(),bridge);
    }
    private void enableFullscreen(){
        activity.getSharedPreferences("cinema",0).edit().putBoolean("autoFullscreen",true).apply();
    }
    @Test public void movieWaitsForMainVideoAndHonorsBack()throws Exception{
        enableFullscreen();
        PlaybackData.Tracking movie=PlaybackData.Tracking.parse(object("owner","alice","target",
            object("kind","movie","title","Film","tmdbId",23)));
        invoke("openPlayer","https://example.test/film",movie,0L,true);
        Object s=field(activity,"session");
        playing(s,20,true);playing(s,5400,false);
        assertEquals(false,field(s,"expanded"));
        playing(s,5400,true);assertEquals(true,field(s,"expanded"));
        PlayerControls controls=(PlayerControls)field(activity,"controls");
        assertEquals(android.view.View.GONE,controls.toolbar.getVisibility());
        activity.onBackPressed();
        assertSame(s,field(activity,"session"));
        assertEquals(android.view.View.VISIBLE,controls.toolbar.getVisibility());
        playing(s,5400,false);playing(s,5400,true);
        assertEquals(false,field(s,"expanded"));
    }
    @Test public void automaticFullscreenOnEachEpisodeAndAutoNext()throws Exception{
        enableFullscreen();Object old=start(true);
        playing(old,1200,true);assertEquals(true,field(old,"expanded"));
        activity.onBackPressed();
        sample(old,1200,true);finish(true);
        Object next=field(activity,"session");
        assertNotSame(old,next);assertEquals(false,field(next,"expanded"));
        playing(next,1200,true);assertEquals(true,field(next,"expanded"));
    }
    @Test public void animeDefersFullscreenInPipAndKeepsManualExit()throws Exception{
        enableFullscreen();
        JSONObject data=new JSONObject("{owner:'alice',animeId:12,slug:'one-piece',n:1,lang:'ita',series:true,title:'One Piece',variants:[{id:50573,language:'ita'},{id:5987,language:'jpn'}]}");
        AnimeEpisode episode=new AnimeEpisode(data,"alice");
        invoke("playAnime",episode,0L);
        Object s=field(activity,"session");
        invoke("setPipChromeHidden",true);
        playing(s,1500,true);assertEquals(false,field(s,"expanded"));
        invoke("setPipChromeHidden",false);
        playing(s,1500,true);assertEquals(true,field(s,"expanded"));
        activity.onBackPressed();
        assertFalse(((CinemaControls)field(s,"cinema")).fullscreenPending());
        invoke("setPipChromeHidden",true);invoke("setPipChromeHidden",false);
        playing(s,1500,true);assertEquals(false,field(s,"expanded"));
        // A different anime language creates a new WebView for the same episode.
        invoke("streamTracks",s,new JSONObject());
        android.app.Dialog dialog=(android.app.Dialog)field(s,"audio");
        java.util.ArrayList<android.view.View> fields=new java.util.ArrayList<>();
        dialog.getWindow().getDecorView().findViewsWithText(fields,"Italiano",android.view.View.FIND_VIEWS_WITH_TEXT);
        assertFalse(fields.isEmpty());
        fields.get(0).performClick();
        android.widget.PopupMenu popup=org.robolectric.shadows.ShadowPopupMenu.getLatestPopupMenu();
        assertNotNull(popup);
        org.robolectric.Shadows.shadowOf(popup).getOnMenuItemClickListener()
                .onMenuItemClick(popup.getMenu().getItem(1));
        Object switched=field(activity,"session");
        assertNotSame(s,switched);
        assertEquals("jpn",((AnimeEpisode)field(switched,"anime")).lang());
        playing(switched,1500,true);
        assertEquals(false,field(switched,"expanded"));
    }
    @Test public void manualNextRespectsFullscreenPreferenceWithoutAutoNext()throws Exception{
        enableFullscreen();
        Object first=start(false);
        playing(first,1200,true);assertEquals(true,field(first,"expanded"));
        activity.onBackPressed();
        invoke("advance");finish(true);
        Object next=field(activity,"session");
        assertNotSame(first,next);
        assertEquals(false,field(next,"expanded"));
        playing(next,1200,true);assertEquals(true,field(next,"expanded"));
        assertFalse(((CinemaControls)field(next,"cinema")).autoEnabled());
    }
    @Test public void pipControlsKeepTargetingTheEpisode()throws Exception{
        field(activity,"pipSupported",true);
        Object s=start(false);
        playing(s,1200,true);
        PipControls controls=(PipControls)field(s,"pipControls");
        Bridge clip=new Bridge();
        invoke("sample",s,object("frame","clip","duration",20,"seconds",2,"playing",true).toString(),clip);
        activity.enterPictureInPictureMode(new android.app.PictureInPictureParams.Builder().build());
        controls.actions(true,3).get(2).getActionIntent().send();
        org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
        assertNull(clip.latestCommand);
        assertEquals("skip",bridge.latestCommand.getString("cinema"));
        assertEquals(10,bridge.latestCommand.getInt("value"));
        playing(s,1200,false);
        invoke("sample",s,object("frame","clip","duration",20,"seconds",3,"playing",true).toString(),clip);
        assertFalse(((PipPlayback)field(s,"pip")).isPlaying());
        controls.actions(false,3).get(1).getActionIntent().send();
        org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
        assertNull(clip.latestCommand);
        assertEquals("play",bridge.latestCommand.getString("cinema"));
        invoke("sample",s,object("frame","mock","inactive",true).toString(),bridge);
        assertNull(field(s,"pipChannel"));
        invoke("closePlayer");
        assertTrue(controls.actions(true,3).isEmpty());
    }
    @Test public void pipIgnoresUnrelatedClips(){
        PipPlayback pip=new PipPlayback();
        assertTrue(pip.update("episode",1430,true,1280,720,1));
        assertFalse(pip.update("clip",27,true,320,180,1200));
        assertEquals(1280,pip.width());assertEquals(720,pip.height());
        assertFalse(pip.clear("clip"));assertTrue(pip.isPlaying());
        assertTrue(pip.clear("episode"));assertFalse(pip.isPlaying());
    }
    @Test public void endRequiresOptIn()throws Exception{
        Object s=start(false);sample(s,1200,true);assertNull(bridge.finish);assertSame(s,field(activity,"session"));
    }
    @Test public void autoNextPreservesProgressOnFailureAndRetries()throws Exception{
        Object old=start(true);sample(old,1200,true);finish(false);
        assertSame(old,field(activity,"session"));assertEquals(1,queue().length());
        invoke("advance");finish(true);assertNotSame(old,field(activity,"session"));assertEquals(0,queue().length());
    }
    @Test public void animeResumeAndNextUseIndependentStorage()throws Exception{
        JSONObject d=new JSONObject("{owner:'alice',animeId:12,slug:'one-piece',n:1,lang:'ita',series:true,title:'One Piece',variants:[{id:50573,language:'ita'}]}");
        invoke("playAnime",new AnimeEpisode(d,"alice"),0L);
        Object s=field(activity,"session");
        sample(s,140,false);assertEquals(140,bridge.progress.getInt("seconds"));assertEquals(0,queue().length());
        field(s,"animeNext",new AnimeEpisode(new JSONObject(d.toString()).put("n",2),"alice"));
        invoke("advance");assertEquals(0,bridge.progress.getInt("seconds"));assertTrue(bridge.progress.has("requestId"));
    }
}

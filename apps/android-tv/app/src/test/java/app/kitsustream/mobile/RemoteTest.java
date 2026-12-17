package app.kitsustream.mobile;

import android.app.Activity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import org.robolectric.Shadows;
import android.os.Looper;
import java.util.concurrent.TimeUnit;
import org.json.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=34,qualifiers="w960dp-h540dp-land-television-mdpi")
public class RemoteTest {
    Activity host;
    PlayerControls panel;
    double seek=-1;
    int toggles,marks,next,tracks;
    @Before public void init(){
        host=Robolectric.buildActivity(Activity.class).setup().get();
        create();
    }
    private void create(){
        panel=new PlayerControls(host,"Serie","Episodio 1",new PlayerControls.Actions(){
            public void toggle(){toggles++;}
            public void tracks(){tracks++;}
            public void seek(double seconds){seek=seconds;}
        },host::finish);
        panel.actions(()->marks++,()->next++);
        panel.series(true);host.setContentView(panel);
        panel.status(true,false,false,null,true);
        panel.update(100,1200,true);panel.showControls(true);
    }
    private void key(int code){
        assertTrue(panel.remote(new KeyEvent(KeyEvent.ACTION_DOWN,code)));
        assertTrue(panel.remote(new KeyEvent(KeyEvent.ACTION_UP,code)));
    }
    @Test public void hiddenShortcuts(){
        panel.showControls(false);key(23);assertEquals(1,toggles);
        key(22);assertEquals(110,seek,0);
        panel.showControls(false);key(21);assertEquals(100,seek,0);
        panel.remote(new KeyEvent(1000,1000,0,23,0));
        panel.remote(new KeyEvent(1000,1620,0,23,1));
        panel.remote(new KeyEvent(1000,1700,1,23,0));
        assertEquals(185,seek,0);assertEquals(1,toggles);
        assertFalse(panel.remote(new KeyEvent(0,KeyEvent.KEYCODE_VOLUME_UP)));
        assertTrue(panel.back());assertFalse(panel.back());
    }
    @Test public void focusAndAutonext(){
        assertFalse(panel.autoEnabled());key(22);key(22);key(23);
        assertEquals(185,seek,0);key(22);key(23);assertTrue(panel.autoEnabled());
        key(22);key(23);assertEquals(1,tracks);
        create();assertTrue(panel.autoEnabled());panel.series(false);assertFalse(panel.autoEnabled());
        panel.series(true);key(19);key(23);assertEquals(1,next);
        key(21);key(23);assertEquals(1,marks);
    }
    @Test public void autoHideAndRepeatedSeek(){
        Shadows.shadowOf(Looper.getMainLooper()).idleFor(6,TimeUnit.SECONDS);
        assertFalse(panel.back());
        key(22);key(22);key(22);assertEquals(130,seek,0);
        key(21);assertEquals(120,seek,0);
        key(19);key(22);key(23);assertEquals(130,seek,0);
        panel.update(1189,1200,true);key(22);key(23);assertEquals(1200,seek,0);
    }
    private int checkBounds(View view){
        if(view.getVisibility()!=View.VISIBLE)return 0;
        if(view instanceof Button){
            int[] xy=new int[2];view.getLocationInWindow(xy);
            assertTrue(((Button)view).getText().toString(),xy[0]>=0&&xy[0]+view.getWidth()<=960&&view.getWidth()>0);
            return 1;
        }
        int total=0;
        if(view instanceof ViewGroup){
            ViewGroup group=(ViewGroup)view;
            for(int i=0;i<group.getChildCount();i++)total+=checkBounds(group.getChildAt(i));
        }
        return total;
    }
    @Test public void everyButtonFitsTv(){
        panel.measure(View.MeasureSpec.makeMeasureSpec(960,View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(540,View.MeasureSpec.EXACTLY));
        panel.layout(0,0,960,540);
        assertEquals(9,checkBounds(panel));
    }
    @Test public void animeIsolation() throws Exception {
        JSONObject data=new JSONObject("{owner:'alice',animeId:12,slug:'one-piece',n:1,lang:'ita',series:true,title:'One Piece',variants:[{id:50573,language:'ita'},{id:5987,language:'jpn'}]}");
        AnimeEpisode e=new AnimeEpisode(data,"alice");
        assertEquals("https://animeunity.cv/anime/12-one-piece/50573",e.url());
        assertTrue(e.variant(1).url().endsWith("/5987"));
        assertFalse(e.precedes(e.variant(1)));
        assertThrows(IllegalArgumentException.class,()->new AnimeEpisode(data,"bob"));
        assertThrows(IllegalArgumentException.class,()->new AnimeEpisode(data.put("slug","a/../b"),"alice"));
    }
    @Test public void offlineResume(){
        OfflineResume a=new OfflineResume(host,"a"),b=new OfflineResume(host,"b");
        a.save("tv/1/1/1","a",82000);assertEquals(82000,a.read("tv/1/1/1","b"));assertEquals(0,b.read("tv/1/1/1","a"));
        a.save("tv/1/1/1","a",0);assertEquals(0,a.read("tv/1/1/1","b"));
    }
}


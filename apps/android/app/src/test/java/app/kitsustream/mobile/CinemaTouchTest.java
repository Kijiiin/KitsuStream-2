package app.kitsustream.mobile;

import android.app.Activity;
import android.graphics.Rect;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=34,qualifiers="w390dp-h844dp-port-mdpi")
public class CinemaTouchTest {
    private Activity host;
    private CinemaControls controls;
    private double target;
    private int toggles,tracks,full;
    @Before public void init(){
        host=Robolectric.buildActivity(Activity.class).setup().get();
        create();
    }
    private void create(){
        controls=new CinemaControls(host,"Serie","Stagione 1 · Episodio 1",new CinemaControls.Actions(){
            public void toggle(){toggles++;}
            public void seek(double value){target=value;}
            public void tracks(){tracks++;}
        },null,()->full++);
        controls.series(true);
        host.setContentView(controls);controls.update(45,1200,true);
        layout(390,720);
    }
    private void layout(int w,int h){
        int width=View.MeasureSpec.makeMeasureSpec(w,View.MeasureSpec.EXACTLY);
        int height=View.MeasureSpec.makeMeasureSpec(h,View.MeasureSpec.EXACTLY);
        for(int pass=0;pass<2;pass++){controls.measure(width,height);controls.layout(0,0,w,h);}
    }
    private void collect(View view,List<TextView> out){
        if(view.getVisibility()!=View.VISIBLE)return;
        if(view instanceof TextView)out.add((TextView)view);
        if(view instanceof ViewGroup){
            ViewGroup group=(ViewGroup)view;
            for(int i=0;i<group.getChildCount();i++)collect(group.getChildAt(i),out);
        }
    }
    private List<TextView> visible(){
        List<TextView> result=new ArrayList<>();collect(controls,result);return result;
    }
    private TextView named(String text){
        for(TextView v:visible())if(text.equals(v.getText().toString()))return v;
        throw new AssertionError(text);
    }
    @Test public void touchControlsAndBounds(){
        named("+85 s").performClick();assertEquals(130,target,0);
        named("+10").performClick();assertEquals(140,target,0);
        named("−10").performClick();assertEquals(130,target,0);
        controls.update(1190,1200,true);named("+85 s").performClick();assertEquals(1200,target,0);
        controls.update(4,1200,true);named("−10").performClick();assertEquals(0,target,0);
        named("Ⅱ").performClick();assertEquals(1,toggles);
        named("Audio e sottotitoli").performClick();assertEquals(1,tracks);
        named("⛶").performClick();assertEquals(1,full);
    }
    @Test public void titlesAndVisibility(){
        controls.episodeTitle("Serie · S1 E1","La città al tramonto");
        assertTrue(named("La città al tramonto").getTextSize()>named("Serie · S1 E1").getTextSize());
        assertTrue(visible().stream().anyMatch(t->t.getText().toString().matches("Fine alle [0-9]{2}:[0-9]{2}")));
        Shadows.shadowOf(Looper.getMainLooper()).idleFor(5,TimeUnit.SECONDS);assertTrue(visible().isEmpty());
        controls.performClick();assertNotNull(named("+85 s"));
        controls.episodeTitle("Film","");assertNotNull(named("Film"));
        assertTrue(visible().stream().noneMatch(t->t.getText().toString().contains("S1 E1")));
    }
    @Test public void switchRetainedOnlyForSeries(){
        assertFalse(controls.autoEnabled());
        named("AutoNext").performClick();assertTrue(controls.autoEnabled());
        create();assertTrue(controls.autoEnabled());controls.series(false);assertFalse(controls.autoEnabled());
        assertTrue(visible().stream().noneMatch(t->t.getText().toString().equals("AutoNext")));
    }
    @Test public void autoFullscreenIndependentAndRetainedForMovies(){
        assertFalse(controls.autoFullscreenEnabled());
        named("AutoFullscreen").performClick();
        assertTrue(controls.autoFullscreenEnabled());
        assertTrue(named("AutoFullscreen").getContentDescription().toString().endsWith(" attivo"));
        assertFalse(controls.autoEnabled());
        assertEquals(1,full);
        named("AutoNext").performClick();
        controls.update(48,1200,true);
        assertEquals(1,full);
        create();
        assertEquals(2,full);
        controls.series(false);
        assertTrue(controls.autoFullscreenEnabled());
        named("AutoFullscreen").performClick();
        assertFalse(controls.autoFullscreenEnabled());
        create();
        assertEquals(2,full);
        assertTrue(controls.autoEnabled());
    }
    @Test public void fullscreenWaitsForPlayAndRespectsManualExit(){
        controls.update(60,1200,false);
        named("AutoFullscreen").performClick();
        assertEquals(0,full);
        controls.update(61,1200,true);
        assertEquals(1,full);
        controls.fullscreenLabel(true);
        controls.fullscreenLabel(false);
        controls.update(62,1200,false);
        controls.update(82,1200,true);
        layout(844,306);layout(390,720);
        controls.onPlaybackStarted();
        assertEquals(1,full);
        assertTrue(controls.autoFullscreenEnabled());
    }
    private int[] location(View view){
        int[] p=new int[2];view.getLocationInWindow(p);return p;
    }
    private Rect bounds(View view){
        Rect r=new Rect(0,0,view.getWidth(),view.getHeight());
        controls.offsetDescendantRectToMyCoords(view,r);
        return r;
    }
    private Rect transportBounds(){
        Rect row=new Rect();
        for(String text:new String[]{"−10","Ⅱ","+10","+85 s"})row.union(bounds(named(text)));
        return row;
    }
    @Test public void portraitCentersAllFourButtonsOnTheVideo(){
        for(boolean series:new boolean[]{true,false}){
            controls.series(series);
            for(int[] size:new int[][]{{390,760},{320,510},{375,655},{412,790},{768,948}}){
                layout(size[0],size[1]);
                Rect row=transportBounds();
                assertEquals(size[0]/2f,row.exactCenterX(),.5f);
                assertEquals(size[1]/2f,row.exactCenterY(),.5f);
            }
        }
    }
    @Test public void rotationRestoresTheCorrectCenterForEachOrientation(){
        layout(844,390);
        assertEquals(422f,bounds(named("Ⅱ")).exactCenterX(),.5f);
        layout(390,720);
        assertEquals(195f,transportBounds().exactCenterX(),.5f);
        assertEquals(360f,transportBounds().exactCenterY(),.5f);
        layout(844,390);
        assertEquals(422f,bounds(named("Ⅱ")).exactCenterX(),.5f);
    }
    @Test public void shortPortraitWindowsKeepTheButtonsAboveTheTimeline(){
        for(int h:new int[]{320,330,370,400,413,420}){
            layout(320,h);
            Rect buttons=transportBounds();
            assertEquals(160f,buttons.exactCenterX(),.5f);
            Rect time=bounds(named("0:45")),title=bounds(named("Stagione 1 · Episodio 1"));
            String geometry=h+" title="+title+" buttons="+buttons+" time="+time;
            assertTrue(geometry,buttons.bottom<=time.top);
            assertTrue(geometry,buttons.top>=title.bottom);
        }
    }
    @Test public void switchesStaySideBySideAfterRotation(){
        for(int[] size:new int[][]{{320,510},{390,720},{499,710},{500,380},{560,355},{640,315},{844,306},{390,720}}){
            layout(size[0],size[1]);
            TextView left=named("AutoFullscreen"),right=named("AutoNext"),audio=named("Audio e sottotitoli");
            int[] l=location(left),r=location(right),a=location(audio);
            assertEquals(l[1],r[1]);
            assertTrue(l[0]+left.getWidth()<=r[0]);
            assertTrue(a[1]>=r[1]+right.getHeight()||a[0]>=r[0]+right.getWidth());
            assertTrue(a[0]+audio.getWidth()<=location(named("⛶"))[0]);
            assertTrue("switch width "+size[0],left.getWidth()>=120&&right.getWidth()>=88);
            for(TextView label:new TextView[]{left,right,audio,named("+85 s")}){
                assertNotNull(label.getLayout());
                assertTrue(label.getText().toString(),label.getLayout().getWidth()<=label.getWidth());
            }
        }
    }
    @Test public void phoneAndTabletButtonsFit(){
        for(int[] size:new int[][]{{320,510},{390,720},{720,231},{844,306},{768,948}}){
            layout(size[0],size[1]);
            int count=0;
            for(TextView v:visible()){
                if(!(v instanceof Button))continue;
                int[] xy=new int[2];v.getLocationInWindow(xy);
                String label=size[0]+"×"+size[1]+" "+v.getText()+" "+xy[0]+","+xy[1]+" "+v.getWidth()+"×"+v.getHeight();
                assertTrue(label,xy[0]>=0&&xy[1]>=0&&xy[0]+v.getWidth()<=size[0]&&xy[1]+v.getHeight()<=size[1]);
                assertTrue(label,v.getHeight()>=44&&v.getWidth()>=44);count++;
            }
            assertEquals(8,count);
            assertTrue(visible().stream().anyMatch(t->t.getText().toString().startsWith("Fine alle ")));
        }
    }
}

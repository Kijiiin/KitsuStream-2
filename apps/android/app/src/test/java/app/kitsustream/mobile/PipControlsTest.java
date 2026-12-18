package app.kitsustream.mobile;

import android.app.Activity;
import android.app.PendingIntent;
import android.app.PictureInPictureParams;
import android.app.RemoteAction;
import android.os.Looper;
import java.util.ArrayList;
import java.util.List;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;
import static app.kitsustream.mobile.PipControls.Command.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=34)
public class PipControlsTest {
    private Activity activity;
    private PipControls controls;
    private final List<PipControls.Command> received=new ArrayList<>();

    @Before public void init(){
        activity=Robolectric.buildActivity(Activity.class).setup().get();
        controls=new PipControls(activity,received::add);
    }
    @After public void close(){controls.close();}

    private void tap(RemoteAction button)throws Exception{
        button.getActionIntent().send();
        Shadows.shadowOf(Looper.getMainLooper()).idle();
    }

    @Test public void prioritizesPlaybackAndUsesOnlyAvailableSlots(){
        assertTrue(controls.actions(true,0).isEmpty());
        assertEquals("Pausa",controls.actions(true,1).get(0).getTitle());
        assertEquals("Riproduci",controls.actions(false,2).get(0).getTitle());
        List<RemoteAction> three=controls.actions(true,3);
        assertEquals(3,three.size());
        assertEquals("Indietro di 10 secondi",three.get(0).getTitle());
        assertEquals("Pausa",three.get(1).getTitle());
        assertEquals("Avanti di 10 secondi",three.get(2).getTitle());
        assertEquals("Avanti di 85 secondi",controls.actions(false,4).get(3).getTitle());
        for(RemoteAction action:controls.actions(false,4)){
            assertNotNull(action.getIcon().loadDrawable(activity));
            assertTrue(action.getActionIntent().isImmutable());
        }
    }

    @Test public void tapsReachOnlyTheActivePipSession()throws Exception{
        List<RemoteAction> group=controls.actions(true,4);
        tap(group.get(0));assertTrue(received.isEmpty());
        activity.enterPictureInPictureMode(new PictureInPictureParams.Builder().build());
        assertTrue(activity.isInPictureInPictureMode());
        for(RemoteAction action:group)tap(action);
        tap(controls.actions(false,3).get(1));
        assertEquals(java.util.Arrays.asList(BACK,PAUSE,FORWARD,SKIP,PLAY),received);
        controls.close();
        try {tap(group.get(1));}catch(PendingIntent.CanceledException expected){}
        assertEquals(5,received.size());
        assertTrue(controls.actions(true,3).isEmpty());
    }

    @Test public void pausedAndClosedPlayerDoNotAutoEnter(){
        android.view.View v=activity.getWindow().getDecorView();
        assertTrue(controls.params(v,1920,1080,true,true).isAutoEnterEnabled());
        assertFalse(controls.params(v,1920,1080,false,true).isAutoEnterEnabled());
        assertFalse(PipControls.empty().isAutoEnterEnabled());
        assertTrue(PipControls.empty().getActions().isEmpty());
    }
}

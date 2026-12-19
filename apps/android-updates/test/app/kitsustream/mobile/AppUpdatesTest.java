package app.kitsustream.mobile;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.Signature;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.Config;
import java.io.*;
import java.net.URL;
import static org.junit.Assert.*;
import static app.kitsustream.mobile.PlaybackData.object;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=34)
public class AppUpdatesTest {
    private static final String[] VARIANTS={"Android","Android-32bit","Android-TV","Android-TV-32bit"};
    private static final String DIGEST="sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    static JSONObject sample(String version) {
        String tag="v"+version;
        JSONArray list=new JSONArray();
        for(String platform:VARIANTS) {
            String name="KitsuStream-"+platform+"-"+version+".apk";
            list.put(object("name",name,"state","uploaded","size",3,"digest",DIGEST,
                    "browser_download_url",UpdateRelease.PAGE+"/download/"+tag+"/"+name));
        }
        list.put(object("name","KitsuStream-Windows-"+version+"-x64.exe","state","uploaded"));
        return object("tag_name",tag,"draft",false,"prerelease",false,"assets",list);
    }

    static UpdateRelease example() throws Exception {
        return UpdateRelease.select(new JSONArray().put(sample("1.0.1")),"1.0.0",BuildConfig.UPDATE_VARIANT);
    }

    @Test public void fiveAssetsRespectTheBuildVariant() throws Exception {
        JSONArray list=new JSONArray().put(sample("1.0.1"));
        for(String variant:VARIANTS) {
            UpdateRelease r=UpdateRelease.select(list,"1.0.0",variant);
            assertEquals("KitsuStream-"+variant+"-1.0.1.apk",r.name);
            assertTrue(r.url.endsWith("/v1.0.1/"+r.name));
        }
        assertEquals(BuildConfig.APPLICATION_ID.equals("app.kitsustream.tv"),BuildConfig.UPDATE_VARIANT.startsWith("Android-TV"));
        Context app=RuntimeEnvironment.getApplication();
        assertEquals(BuildConfig.UPDATE_VARIANT,app.getPackageManager().getApplicationInfo(
                app.getPackageName(),android.content.pm.PackageManager.GET_META_DATA).metaData.getString(UpdateRelease.META));
    }

    @Test public void ignoresOldNumberingDraftUnrelatedAndCurrentVersions() throws Exception {
        JSONArray list=new JSONArray().put(sample("1.0.0")).put(sample("1.5.0").put("tag_name","1.5.0"))
                .put(sample("2.0.0").put("draft",true)).put(sample("3.0.0").put("prerelease",true))
                .put(sample("0.8.9")).put(sample("4.1.1-beta")).put(sample("1.2.0").put("assets",new JSONArray()));
        assertNull(UpdateRelease.select(list,"1.0.0",BuildConfig.UPDATE_VARIANT));
        list.put(sample("1.10.0")).put(sample("1.9.9")).put(sample("1.0.1"));
        assertEquals("1.10.0",UpdateRelease.select(list,"1.0.0",BuildConfig.UPDATE_VARIANT).version);
    }

    @Test public void rejectsWrongHostsAndBrokenMetadata() throws Exception {
        for(String url:new String[]{"https://github.com.invalid/","http://github.com","https://u@github.com","https://github.com:8001"})
            assertFalse(UpdateRelease.allowed(new URL(url)));
        assertTrue(UpdateRelease.allowed(new URL("https://release-assets.githubusercontent.com/asset")));
        for(String key:new String[]{"size","state","digest","browser_download_url"}){
            JSONObject item=sample("1.0.1");
            item.getJSONArray("assets").getJSONObject(0).put(key,"invalid");
            try{UpdateRelease.select(new JSONArray().put(item),"1.0.0","Android");fail(key);}
            catch(IOException expected){assertNotNull(expected);}
        }
    }

    @Test public void checksLengthAndDigestAndHonorsCancellation() throws Exception {
        UpdateRelease r=example();
        for(String s:new String[]{"","ab","xyz","abc","abcd"}){
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            assertEquals(s.equals("abc"),r.copy(new ByteArrayInputStream(s.getBytes()),out,new UpdateRelease.Transfer(),null));
        }
        UpdateRelease.Transfer t=new UpdateRelease.Transfer();
        assertFalse(r.copy(new ByteArrayInputStream("abc".getBytes()),null,t,n->t.cancelled=true));
    }

    @SuppressWarnings("deprecation")
    private PackageInfo info(int version) {
        PackageInfo apk=new PackageInfo();
        apk.packageName=BuildConfig.APPLICATION_ID;
        apk.setLongVersionCode(version);apk.versionName="1.0.1";
        apk.applicationInfo=new ApplicationInfo();apk.applicationInfo.metaData=new Bundle();
        apk.applicationInfo.metaData.putString(UpdateRelease.META,BuildConfig.UPDATE_VARIANT);
        apk.signatures=new Signature[]{new Signature("abcd")};
        return apk;
    }

    @Test @SuppressWarnings("deprecation") public void verifiesIdentityBeforeCallingAndroid() throws Exception {
        UpdateRelease r=example();
        PackageInfo old=info(8),next=info(9);
        assertTrue(r.matches(old,next));
        assertFalse(r.matches(old,info(8)));
        assertFalse(r.matches(old,info(7)));
        next.packageName="wrong";
        assertFalse(r.matches(old,next));
        next=info(9);next.signatures=new Signature[]{new Signature("ff00")};
        assertFalse(r.matches(old,next));
        next=info(9);next.versionName="1.0.7";
        assertFalse(r.matches(old,next));
        next=info(9);next.applicationInfo.metaData.putString(UpdateRelease.META,"other");
        assertFalse(r.matches(old,next));
        next=info(9);next.applicationInfo.minSdkVersion=99;
        assertFalse(r.matches(old,next));
    }

    static Button find(View v,String label){
        if(v instanceof Button b && label.contentEquals(b.getText()))return b;
        if(v instanceof ViewGroup g)for(int i=0;i<g.getChildCount();i++){
            Button b=find(g.getChildAt(i),label);if(b!=null)return b;
        }
        return null;
    }

    @Test public void localScreenIsFocusableAndOnlySharesAnApkReadOnly() throws Exception {
        Context app=RuntimeEnvironment.getApplication();
        AppUpdates state=AppUpdates.get(app);
        state.phase=AppUpdates.Phase.AVAILABLE;state.release=example();
        UpdateActivity activity=Robolectric.buildActivity(UpdateActivity.class).setup().get();
        View root=activity.getWindow().getDecorView();
        Button main=find(root,"Scarica aggiornamento"),github=find(root,"GitHub  ↗"),later=find(root,"Più tardi");
        assertNotNull(main);assertTrue(main.isFocusable());
        assertEquals(later.getId(),main.getNextFocusDownId());
        assertEquals(github.getId(),later.getNextFocusLeftId());
        assertEquals(main.getId(),github.getNextFocusUpId());
        github.performClick();
        assertEquals(UpdateRelease.PAGE+"/tag/v1.0.1",Shadows.shadowOf(activity).getNextStartedActivity().getDataString());
        File file=new File(app.getCacheDir(),"kitsu-apk/"+state.release.name);
        Intent open=activity.installIntent(file);
        assertEquals("content",open.getScheme());
        assertEquals(app.getPackageName()+".updates",open.getData().getAuthority());
        assertEquals("application/vnd.android.package-archive",open.getType());
        assertEquals(Intent.FLAG_GRANT_READ_URI_PERMISSION,open.getFlags());
        try {activity.installIntent(new File(app.getCacheDir(),"outside.apk"));fail("exposed cache");}
        catch(IllegalArgumentException expected){assertNotNull(expected);}
        later.performClick();assertTrue(activity.isFinishing());
    }

    @Test public void asksForInstallAccessOnlyAfterUserAction() throws Exception {
        AppUpdates state=AppUpdates.get(RuntimeEnvironment.getApplication());
        state.phase=AppUpdates.Phase.READY;state.release=example();
        UpdateActivity activity=Robolectric.buildActivity(UpdateActivity.class).setup().get();
        assertNull(Shadows.shadowOf(activity).getNextStartedActivity());
        find(activity.getWindow().getDecorView(),"Installa aggiornamento").performClick();
        Intent settings=Shadows.shadowOf(activity).getNextStartedActivity();
        assertNotNull(settings);
        assertEquals(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,settings.getAction());
        assertEquals("package:"+BuildConfig.APPLICATION_ID,settings.getDataString());
    }
}

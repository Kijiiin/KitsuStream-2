package app.kitsustream.mobile;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Locale;
import java.util.function.LongConsumer;

final class UpdateRelease {
    static final String PROJECT = "Kijiiin/KitsuStream-2";
    static final String PAGE = "https://github.com/" + PROJECT + "/releases";
    static final String API = "https://api.github.com/repos/" + PROJECT + "/releases?per_page=100";
    static final String META = "app.kitsustream.UPDATE_VARIANT";
    private static final String VERSION = "(0|[1-9][0-9]{0,4})(\\.(0|[1-9][0-9]{0,4})){2}";
    final String version, name, url, hash;
    final long size;

    private UpdateRelease(String version, String name, String url, String hash, long size) {
        this.version=version; this.name=name; this.url=url; this.hash=hash; this.size=size;
    }

    static boolean newer(String a, String b) {
        if (!a.matches(VERSION) || !b.matches(VERSION)) return false;
        String[] x=a.split("\\."), y=b.split("\\.");
        for(int i=0;i<3;i++) {
            int diff=Integer.parseInt(x[i])-Integer.parseInt(y[i]);
            if (diff!=0) return diff>0;
        }
        return false;
    }

    static UpdateRelease select(JSONArray list, String current, String variant) throws IOException {
        UpdateRelease best=null;
        boolean incomplete=false;
        for(int i=0;i<list.length();i++) {
            JSONObject item=list.optJSONObject(i);
            if(item==null || item.optBoolean("draft",true) || item.optBoolean("prerelease",true)) continue;
            String tag=item.optString("tag_name");
            // Tags without a leading v belong to the previous numbering scheme.
            if(!tag.startsWith("v")) continue;
            String v=tag.substring(1);
            if(!newer(v,current) || best!=null && !newer(v,best.version)) continue;
            String name="KitsuStream-"+variant+"-"+v+".apk";
            String url=PAGE+"/download/"+tag+"/"+name;
            JSONArray assets=item.optJSONArray("assets");
            if(assets==null) continue;
            for(int j=0;j<assets.length();j++) {
                JSONObject a=assets.optJSONObject(j);
                if(a==null || !name.equals(a.optString("name"))) continue;
                String digest=a.optString("digest");
                long bytes=a.optLong("size");
                if(!"uploaded".equals(a.optString("state")) || !url.equals(a.optString("browser_download_url")) ||
                   !digest.matches("sha256:[0-9a-f]{64}") || bytes<=0 || bytes>512L*1024*1024) {
                    incomplete=true;
                    continue;
                }
                best=new UpdateRelease(v,name,url,digest.substring(7),bytes);
                break;
            }
        }
        if(best==null && incomplete) throw new IOException("Incomplete release");
        return best;
    }

    static boolean allowed(URL url) {
        String h=url.getHost();
        return "https".equals(url.getProtocol()) && url.getUserInfo()==null &&
            (url.getPort()==-1 || url.getPort()==443) &&
            ("github.com".equals(h) || "release-assets.githubusercontent.com".equals(h) ||
             "objects.githubusercontent.com".equals(h) || "github-releases.githubusercontent.com".equals(h));
    }

    static final class Transfer {
        volatile boolean cancelled;
        volatile HttpURLConnection connection;
        HttpURLConnection open(String address, boolean api) throws IOException {
            URL url=new URL(address);
            for(int i=0;i<=4;i++) {
                if(cancelled || (api ? !API.equals(url.toString()) : !allowed(url))) throw new IOException();
                HttpURLConnection c=(HttpURLConnection)url.openConnection();
                connection=c;
                c.setInstanceFollowRedirects(false);
                c.setUseCaches(false);
                c.setConnectTimeout(15000);
                c.setReadTimeout(30000);
                c.setRequestProperty("User-Agent","KitsuStream-"+BuildConfig.UPDATE_VARIANT);
                c.setRequestProperty("Accept",api?"application/vnd.github+json":"application/octet-stream");
                c.setRequestProperty("Accept-Encoding","identity");
                int code=c.getResponseCode();
                if(code==200) return c;
                String dest=c.getHeaderField("Location");
                c.disconnect();
                if(api || dest==null || !(code==301 || code==302 || code==303 || code==307 || code==308)) throw new IOException();
                url=new URL(url,dest);
            }
            throw new IOException();
        }
        void close() {
            HttpURLConnection c=connection;
            if(c!=null)c.disconnect();
        }
    }

    static UpdateRelease latest() throws Exception {
        Transfer t=new Transfer();
        try (InputStream input=t.open(API,true).getInputStream()) {
            ByteArrayOutputStream body=new ByteArrayOutputStream();
            byte[] buf=new byte[16384];
            int n;
            while((n=input.read(buf))!=-1) {
                if(body.size()+n>8*1024*1024)throw new IOException();
                body.write(buf,0,n);
            }
            return select(new JSONArray(new String(body.toByteArray(),StandardCharsets.UTF_8)),
                    BuildConfig.VERSION_NAME,BuildConfig.UPDATE_VARIANT);
        } finally { t.close(); }
    }

    boolean copy(InputStream input, OutputStream output, Transfer t, LongConsumer progress) throws Exception {
        MessageDigest sha=MessageDigest.getInstance("SHA-256");
        byte[] buffer=new byte[64*1024];
        int n; long total=0;
        while(!t.cancelled && (n=input.read(buffer))!=-1) {
            total+=n;
            if(total>size || t.cancelled)return false;
            sha.update(buffer,0,n);
            if(output!=null)output.write(buffer,0,n);
            if(progress!=null)progress.accept(total);
        }
        if(t.cancelled || total!=size)return false;
        StringBuilder actual=new StringBuilder(64);
        for(byte b:sha.digest())actual.append(String.format(Locale.ROOT,"%02x",b & 255));
        return hash.contentEquals(actual);
    }

    @SuppressWarnings("deprecation")
    private static Signature[] signers(PackageInfo info) {
        if(Build.VERSION.SDK_INT>=28 && info.signingInfo!=null)return info.signingInfo.getApkContentsSigners();
        return info.signatures;
    }

    @SuppressWarnings("deprecation")
    boolean matches(PackageInfo installed,PackageInfo apk) {
        if(apk==null || apk.applicationInfo==null || apk.applicationInfo.metaData==null ||
           !BuildConfig.APPLICATION_ID.equals(apk.packageName) || !version.equals(apk.versionName) ||
           !BuildConfig.UPDATE_VARIANT.equals(apk.applicationInfo.metaData.getString(META)) ||
           apk.applicationInfo.minSdkVersion>Build.VERSION.SDK_INT)return false;
        boolean upgrade=Build.VERSION.SDK_INT>=28 ? apk.getLongVersionCode()>installed.getLongVersionCode()
                : apk.versionCode>installed.versionCode;
        Signature[] known=signers(installed);
        return upgrade && known!=null && known.length>0 && Arrays.equals(known,signers(apk));
    }

    @SuppressWarnings("deprecation")
    boolean valid(Context context,File file) throws Exception {
        if(!file.isFile() || file.length()!=size)return false;
        try(InputStream input=new FileInputStream(file)) {
            if(!copy(input,null,new Transfer(),null))return false;
        }
        PackageManager pm=context.getPackageManager();
        int flags=Build.VERSION.SDK_INT>=28?PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES;
        return matches(pm.getPackageInfo(context.getPackageName(),flags),
                pm.getPackageArchiveInfo(file.getAbsolutePath(),flags|PackageManager.GET_META_DATA));
    }
}

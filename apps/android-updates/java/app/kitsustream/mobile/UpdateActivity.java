package app.kitsustream.mobile;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.widget.*;
import androidx.core.content.FileProvider;
import java.io.File;
import java.util.Locale;

public final class UpdateActivity extends Activity {
    private static final int SETTINGS=62;
    private static final int INK=0xff22162e, ACCENT=0xffe5ccff, WHITE=0xfffaf6ff, MUTED=0xffd3cbdf;
    private static final boolean TV=BuildConfig.UPDATE_VARIANT.startsWith("Android-TV");
    private AppUpdates updates;
    private TextView heading,versions,message;
    private ProgressBar meter;
    private Button primary,later,github;
    private final Runnable changed=this::render;
    private boolean visible;
    private boolean firstRender=true;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        updates=AppUpdates.get(this);
        ScrollView root=new ScrollView(this);
        if(TV)root.setFocusable(false);
        root.setFillViewport(true);
        root.setBackgroundColor(0xff100e18);
        root.setOnApplyWindowInsetsListener((view,insets)->{
            view.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets;
        });
        LinearLayout outer=new LinearLayout(this);
        outer.setGravity(Gravity.CENTER);
        outer.setPadding(dp(13),dp(14),dp(13),dp(14));
        root.addView(outer,new ScrollView.LayoutParams(-1,-2));
        LinearLayout card=new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        int pad=dp(TV?26:19);
        card.setPadding(pad,pad,pad,pad);
        card.setBackground(shape(0xff201a2d,0xff433453,24));
        int w=getResources().getConfiguration().screenWidthDp;
        outer.addView(card,new LinearLayout.LayoutParams(w>(TV?592:464)?dp(TV?556:430):-1,-2));
        TextView brand=text(card,TV?18:16,ACCENT,true);
        brand.setText("KitsuStream  ·  "+(TV?"Android TV":"Android")+
                (BuildConfig.UPDATE_VARIANT.endsWith("32bit")?"  ·  32 bit":"  ·  64 bit"));
        heading=text(card,TV?26:23,WHITE,true);
        heading.setPadding(0,dp(22),0,dp(8));
        heading.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        versions=text(card,15,ACCENT,true);
        meter=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
        meter.setProgressTintList(ColorStateList.valueOf(ACCENT));
        meter.setMax(100);
        meter.setContentDescription("Download aggiornamento");
        card.addView(meter,new LinearLayout.LayoutParams(-1,dp(22)));
        message=text(card,TV?17:15,MUTED,false);
        message.setPadding(0,dp(12),0,dp(16));
        message.setMinLines(2);
        primary=button(card,true);
        primary.setOnClickListener(v->action());
        LinearLayout row=new LinearLayout(this);
        card.addView(row,new LinearLayout.LayoutParams(-1,-2));
        github=button(row,false);
        github.setText("GitHub  ↗");
        github.setOnClickListener(v->openGitHub());
        later=button(row,false);
        later.setOnClickListener(v->finish());
        primary.setNextFocusDownId(later.getId());
        github.setNextFocusRightId(later.getId());
        later.setNextFocusLeftId(github.getId());
        github.setNextFocusUpId(primary.getId());
        later.setNextFocusUpId(primary.getId());
        setContentView(root);
        if(updates.phase==AppUpdates.Phase.IDLE || updates.phase==AppUpdates.Phase.CURRENT ||
                updates.phase==AppUpdates.Phase.ERROR)updates.check(true);
    }

    @Override protected void onStart(){
        super.onStart();
        visible=true;
        updates.listen(changed);
    }
    @Override protected void onStop(){
        visible=false;
        updates.unlisten(changed);
        super.onStop();
    }

    private void render() {
        String next=updates.availableVersion();
        String body="",title="",label="";
        boolean downloading=updates.phase==AppUpdates.Phase.DOWNLOADING;
        boolean waiting=updates.phase==AppUpdates.Phase.CHECKING || updates.phase==AppUpdates.Phase.VERIFYING;
        switch(updates.phase) {
            case IDLE, CHECKING -> {
                title="Controllo aggiornamenti…";label="Attendi";
                body="Verifico le release su GitHub.";
            }
            case CURRENT -> {
                title="KitsuStream è aggiornato";label="Controlla di nuovo";
                body="Hai la versione più recente. Il prossimo controllo sarà automatico.";
            }
            case AVAILABLE -> {
                title="Aggiornamento disponibile";label="Scarica aggiornamento";
                body="Il download da GitHub è di "+mb(updates.release.size)+". Puoi continuare a usare l’app.";
            }
            case DOWNLOADING -> {
                title="Download in corso";label="Annulla download";
                int p=(int)(updates.bytes*100/updates.release.size);
                meter.setProgress(p);
                body=mb(updates.bytes)+" di "+mb(updates.release.size)+"   ·   "+p+"%\nPuoi nascondere questa schermata.";
            }
            case READY -> {
                title="Aggiornamento pronto";label="Installa aggiornamento";
                body="File verificato. Conferma l’aggiornamento nella schermata di Android.";
            }
            case VERIFYING -> {
                title="Verifica del file…";label="Attendi";
                body="Controllo firma, versione e compatibilità.";
            }
            case ERROR -> {title="Controllo non riuscito";label="Riprova";}
        }
        heading.setText(title);
        versions.setText("Installata  "+BuildConfig.VERSION_NAME+
                (next.isEmpty() || updates.phase==AppUpdates.Phase.ERROR?"":"     Disponibile  "+next));
        message.setText(updates.message.isEmpty()?body:updates.message);
        meter.setVisibility(downloading?View.VISIBLE:View.GONE);
        meter.setIndeterminate(false);
        primary.setText(label);
        boolean wasMain=primary.isFocused();
        primary.setEnabled(!waiting);
        primary.setAlpha(waiting?.62f:1f);
        later.setText(downloading?"Nascondi":next.isEmpty()?"Chiudi":"Più tardi");
        if(TV && (firstRender || getCurrentFocus()==null || wasMain && waiting))
            (waiting?later:primary).requestFocus();
        firstRender=false;
    }

    private void action() {
        switch(updates.phase) {
            case AVAILABLE -> updates.download();
            case DOWNLOADING -> updates.cancel();
            case READY -> install();
            case CURRENT,ERROR,IDLE -> updates.check(true);
            default -> { }
        }
    }

    private void install() {
        if(DownloadService.status!=null){
            message.setText("Termina o metti in pausa il download del video prima di aggiornare.");
            return;
        }
        if(!getPackageManager().canRequestPackageInstalls()){
            message.setText("Consenti a KitsuStream di installare app, poi torna qui per confermare.");
            Intent access=new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+getPackageName()));
            try {startActivityForResult(access,SETTINGS);}
            catch(RuntimeException missing){
                try {startActivityForResult(new Intent(Settings.ACTION_SECURITY_SETTINGS),SETTINGS);}
                catch(RuntimeException ignored){message.setText("Apri le impostazioni del dispositivo e consenti le installazioni da KitsuStream.");}
            }
            return;
        }
        updates.prepareInstall(file->{
            if(!visible || isDestroyed() || isFinishing())return;
            try {startActivity(installIntent(file));}
            catch(RuntimeException unavailable){message.setText("Android non riesce ad aprire l’installer. Controlla le autorizzazioni.");}
        });
    }

    Intent installIntent(File file) {
        Uri uri=FileProvider.getUriForFile(this,getPackageName()+".updates",file);
        Intent intent=new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri,"application/vnd.android.package-archive");
        intent.setClipData(ClipData.newRawUri("KitsuStream",uri));
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        return intent;
    }

    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        if(request==SETTINGS && updates.phase==AppUpdates.Phase.READY){
            if(getPackageManager().canRequestPackageInstalls())install();
            else message.setText("Autorizzazione non concessa. Scegli Installa per riprovare.");
        }
    }

    private void openGitHub() {
        String v=updates.availableVersion();
        try {startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(UpdateRelease.PAGE+(v.isEmpty()?"":"/tag/v"+v))));}
        catch(RuntimeException e) {message.setText("Release disponibili su github.com/"+UpdateRelease.PROJECT+"/releases");}
    }
    private static String mb(long bytes){return String.format(Locale.ITALY,"%.1f MB",bytes/1e6);}
    private int dp(int d){return Math.round(getResources().getDisplayMetrics().density*d);}
    private TextView text(LinearLayout parent,int sp,int color,boolean bold){
        TextView t=new TextView(this);
        t.setTextSize(sp);t.setTextColor(color);
        if(bold)t.setTypeface(Typeface.DEFAULT_BOLD);
        parent.addView(t,new LinearLayout.LayoutParams(-1,-2));
        return t;
    }
    private GradientDrawable shape(int color,int border,int radius) {
        GradientDrawable bg=new GradientDrawable();
        bg.setColor(color);bg.setStroke(dp(1),border);bg.setCornerRadius(dp(radius));
        return bg;
    }
    private Button button(LinearLayout parent,boolean main) {
        Button b=new Button(this);
        b.setId(View.generateViewId());
        b.setAllCaps(false);b.setTextSize(TV?17:15);
        b.setTypeface(Typeface.DEFAULT_BOLD);b.setFocusable(true);
        if(TV)b.setFocusableInTouchMode(true);
        b.setMinWidth(0);b.setMinimumWidth(0);
        b.setPadding(dp(8),dp(8),dp(8),dp(8));
        b.setMinHeight(dp(TV?54:50));
        int[][] states={{android.R.attr.state_pressed},{android.R.attr.state_focused},{}};
        StateListDrawable bg=new StateListDrawable();
        bg.addState(states[0],shape(0xffffd6bd,WHITE,14));
        bg.addState(states[1],shape(0xffffc29e,WHITE,14));
        bg.addState(states[2],shape(main?ACCENT:0xff312640,main?ACCENT:0xff524260,14));
        b.setBackground(bg);
        b.setTextColor(new ColorStateList(states,new int[]{INK,INK,main?INK:WHITE}));
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(main?-1:0,-2,main?0:1);
        lp.topMargin=dp(8);
        if(!main && parent.getChildCount()>0)lp.setMarginStart(dp(10));
        parent.addView(b,lp);
        return b;
    }
}

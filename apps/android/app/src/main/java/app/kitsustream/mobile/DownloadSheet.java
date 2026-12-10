package app.kitsustream.mobile;

import android.app.*;
import android.content.*;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.*;
import android.net.Uri;
import android.os.Build;
import android.provider.DocumentsContract;
import android.view.*;
import android.widget.*;
import java.util.*;

final class DownloadSheet {
    private final Activity host;
    private final Dialog dialog;
    private final LinearLayout body;
    private final Map<String,String> audio, subs;
    final Set<String> selectedAudio, selectedSubs;
    private final Button confirm, subtitleButton, folder;
    private final Runnable changeFolder;
    private static final int PAPER=0xff201a2a, INK=0xfff9f2ff, SOFT=0xffd5c2e5;
    Uri tree;

    DownloadSheet(Activity host, TrackMenu menu, String title, boolean episode, Runnable choose, Runnable submit, Runnable cancel) {
        this.host=host;
        changeFolder=choose;
        audio=menu.labels(true); subs=menu.labels(false);
        selectedAudio=new LinkedHashSet<>(audio.keySet());
        selectedSubs=new LinkedHashSet<>(subs.keySet());
        tree=remembered(host);
        dialog=new Dialog(host);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        body=new LinearLayout(host);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(20),dp(14),dp(20),dp(20));
        GradientDrawable surface=new GradientDrawable();
        surface.setCornerRadius(dp(20));surface.setColor(PAPER);
        body.setBackground(surface);
        LinearLayout heading=new LinearLayout(host);
        TextView headingText=label(episode?"Scarica episodio":"Scarica film",22);
        headingText.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        heading.addView(headingText,new LinearLayout.LayoutParams(0,-2,1));
        Button close=button("×",cancel);
        close.setContentDescription("Chiudi");heading.addView(close,new LinearLayout.LayoutParams(dp(48),dp(48)));
        body.addView(heading);body.addView(label(title,16));
        section("Audio");
        confirm=button(episode?"Scarica episodio":"Scarica film",submit);
        for(Map.Entry<String,String> entry:audio.entrySet()){
            CheckBox check=new CheckBox(host);check.setText(entry.getValue());check.setTextColor(INK);
            check.setChecked(true);check.setMinHeight(dp(44));body.addView(check);
            check.setOnCheckedChangeListener((v,checked)->{
                if(checked)selectedAudio.add(entry.getKey());else selectedAudio.remove(entry.getKey());
                confirm.setEnabled(!selectedAudio.isEmpty());
            });
        }
        section("Sottotitoli");
        subtitleButton=button("",this::editSubs);body.addView(subtitleButton);refreshSubs();
        section("Salva in");
        folder=button("",changeFolder);body.addView(folder);refreshFolder();
        confirm.setTextColor(0xff291739);confirm.setBackgroundTintList(android.content.res.ColorStateList.valueOf(0xffe6c6ff));
        LinearLayout.LayoutParams btn=new LinearLayout.LayoutParams(-1,dp(52));btn.topMargin=dp(12);body.addView(confirm,btn);
        ScrollView scroll=new ScrollView(host);scroll.addView(body);dialog.setContentView(scroll);
        dialog.setOnCancelListener(d->cancel.run());
    }

    private static Uri remembered(Activity host){
        String saved=host.getSharedPreferences("download-folder",0).getString("tree",null);
        if(saved==null)return null;
        for(UriPermission grant:host.getContentResolver().getPersistedUriPermissions())
            if(grant.isWritePermission() && saved.equals(grant.getUri().toString())) return grant.getUri();
        return null;
    }
    void setTree(Uri value){
        Uri old=tree;
        tree=value;
        host.getSharedPreferences("download-folder",0).edit().putString("tree",value==null?null:value.toString()).apply();
        if(old!=null && !old.equals(value)) try {
            host.getContentResolver().releasePersistableUriPermission(old,Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        } catch(SecurityException ignored){}
        refreshFolder();
    }
    private void refreshFolder(){
        String name=Build.VERSION.SDK_INT>=29?"Download":"Scegli al salvataggio";
        if(tree!=null){
            String id=DocumentsContract.getTreeDocumentId(tree);
            name=id;
            try(Cursor c=host.getContentResolver().query(DocumentsContract.buildDocumentUriUsingTree(tree,id),
                    new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME},null,null,null)){
                if(c!=null && c.moveToFirst())name=c.getString(0);
            }catch(RuntimeException ignored){}
        }
        folder.setText(name+"   ·   Cambia");confirm.setEnabled(!selectedAudio.isEmpty());
    }
    private void editSubs(){
        String[] keys=subs.keySet().toArray(new String[0]);
        String[] names=subs.values().toArray(new String[0]);
        boolean[] enabled=new boolean[keys.length];
        for(int i=0;i<keys.length;i++)enabled[i]=selectedSubs.contains(keys[i]);
        AlertDialog picker=new AlertDialog.Builder(host).setTitle("Sottotitoli")
                .setMultiChoiceItems(names,enabled,(dialog,i,on)->enabled[i]=on)
                .setNegativeButton("Nessuno",null).setNeutralButton("Tutti",null)
                .setPositiveButton("Applica",(dialog,w)->{
                    selectedSubs.clear();
                    for(int i=0;i<keys.length;i++)if(enabled[i])selectedSubs.add(keys[i]);
                    refreshSubs();
                }).create();
        picker.show();
        picker.getButton(-2).setOnClickListener(v->selectAll(picker,enabled,false));
        picker.getButton(-3).setOnClickListener(v->selectAll(picker,enabled,true));
    }
    private static void selectAll(AlertDialog picker,boolean[] checked,boolean value){
        Arrays.fill(checked,value);
        for(int i=0;i<checked.length;i++)picker.getListView().setItemChecked(i,value);
    }
    private void refreshSubs(){
        subtitleButton.setEnabled(!subs.isEmpty());
        subtitleButton.setText(subs.isEmpty()?"Nessuno disponibile":selectedSubs.size()+" di "+subs.size()+"   ·   Modifica");
    }
    void show(){
        Window window=dialog.getWindow();
        window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));window.setGravity(Gravity.BOTTOM);
        window.setWindowAnimations(android.R.style.Animation_InputMethod);
        dialog.show();window.setLayout(-1,-2);
    }
    void dismiss(){dialog.dismiss();}
    private int dp(int value){return Math.round(value*host.getResources().getDisplayMetrics().density);}
    private TextView label(String text,int size){TextView v=new TextView(host);v.setText(text);v.setTextSize(size);v.setTextColor(INK);return v;}
    private void section(String text){TextView v=label(text,15);v.setTypeface(Typeface.DEFAULT,Typeface.BOLD);v.setTextColor(SOFT);v.setPadding(0,dp(12),0,dp(3));body.addView(v);}
    private Button button(String text,Runnable action){Button b=new Button(host);b.setText(text);b.setAllCaps(false);b.setOnClickListener(v->action.run());return b;}
}

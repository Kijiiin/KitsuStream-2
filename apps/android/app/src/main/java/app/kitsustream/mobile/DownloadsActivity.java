package app.kitsustream.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.view.View;
import android.view.ViewGroup;
import android.widget.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.regex.*;

public final class DownloadsActivity extends Activity {
    private static final int PICK_FOLDER = 81;
    private static final Pattern EPISODE = Pattern.compile("(?i)^(.*?)\\s*[ ._-]*S(\\d+)E(\\d+)(?: \\(\\d+\\))?$");
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final ArrayList<Entry> entries = new ArrayList<>();
    private ArrayAdapter<Entry> adapter;
    private TextView status;
    private Button folders;
    private Future<?> scan;
    private int generation;

    static final class Entry {
        final Uri uri;
        final String label,identity,series;
        final int season,episode;
        Entry(Uri uri, String name, String identity) {
            this.uri = uri;this.identity=identity;
            String title = name.replaceFirst("(?i)\\.mp4$", "");
            Matcher ep = EPISODE.matcher(title);
            boolean numbered=ep.matches();
            String[] fields=identity.split("/");
            season=fields.length==4?number(fields[2]):numbered?number(ep.group(2)):-1;
            episode=fields.length==4?number(fields[3]):numbered?number(ep.group(3)):-1;
            series=numbered?ep.group(1).trim():title;
            if (numbered) {
                label = ep.group(1) + " · S" + ep.group(2) + " E" + ep.group(3);
            } else if (identity.startsWith("tv/") && identity.split("/").length == 4) {
                String[] parts = identity.split("/");
                label = title + " · S" + parts[2] + " E" + parts[3];
            } else label = title;
        }
        private static int number(String value){try{return Integer.parseInt(value);}catch(NumberFormatException e){return -1;}}
        org.json.JSONObject target(){
            String[] fields=identity.split("/");
            if(fields.length<2 || number(fields[1])<=0)return null;
            return PlaybackData.object("kind",fields[0],"tmdbId",number(fields[1]),"title",series,"season",season,"episode",episode);
        }
        public String toString() { return label; }
    }

    private SharedPreferences settings() { return getSharedPreferences("library-folders", MODE_PRIVATE); }
    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private Button button(LinearLayout row, String label, View.OnClickListener action) {
        Button b = new Button(this);
        b.setAllCaps(false); b.setText(label); b.setOnClickListener(action);
        row.addView(b); return b;
    }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setBackgroundColor(0xff17131c);
        page.setOnApplyWindowInsetsListener((v,i)->{
            v.setPadding(dp(16)+i.getSystemWindowInsetLeft(),dp(12)+i.getSystemWindowInsetTop(),
                    dp(16)+i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom()); return i;
        });
        setContentView(page);
        LinearLayout header = new LinearLayout(this); header.setGravity(android.view.Gravity.CENTER_VERTICAL); page.addView(header);
        button(header,"‹",v->finish()).setContentDescription("Indietro");
        TextView title = new TextView(this); title.setText("Scaricati"); title.setTextColor(-1); title.setTextSize(28); header.addView(title);
        LinearLayout actions = new LinearLayout(this); page.addView(actions);
        button(actions,"Scegli cartella",v->pick());
        folders = button(actions,"Cartelle",v->manage());
        status = new TextView(this); status.setPadding(0,dp(12),0,dp(8)); page.addView(status);
        ListView list = new ListView(this); page.addView(list,new LinearLayout.LayoutParams(-1,0,1));
        adapter = new ArrayAdapter<>(this,android.R.layout.simple_list_item_1,entries);
        list.setAdapter(adapter);
        list.setOnItemClickListener((parent,view,index,id)->{
            Entry item = entries.get(index);
            if(!LocalDownloads.available(this.getContentResolver(),item.uri)){
                Toast.makeText(this,"File non disponibile",Toast.LENGTH_SHORT).show(); refresh(); return;
            }
            startActivity(OfflinePlayerActivity.intent(this,item));
        });
    }
    private void pick() {
        Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        picker.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(picker,PICK_FOLDER);
    }
    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        if(request!=PICK_FOLDER || result!=RESULT_OK || data==null || data.getData()==null)return;
        Uri tree = data.getData();
        try {
            getContentResolver().takePersistableUriPermission(tree,Intent.FLAG_GRANT_READ_URI_PERMISSION);
            String name = DocumentsContract.getTreeDocumentId(tree);
            settings().edit().putString(tree.toString(),name).apply();
        } catch(RuntimeException e) { Toast.makeText(this,"Accesso alla cartella non disponibile",Toast.LENGTH_LONG).show(); }
    }
    private void manage() {
        ArrayList<String> keys = new ArrayList<>(settings().getAll().keySet());
        Collections.sort(keys);
        String[] names = new String[keys.size()];
        for(int i=0;i<names.length;i++)names[i]=settings().getString(keys.get(i),"Cartella");
        new AlertDialog.Builder(this).setTitle("Cartelle analizzate")
            .setItems(names,(d,i)->new AlertDialog.Builder(this).setTitle("Escludere questa cartella?")
                .setMessage(names[i]).setNegativeButton("Annulla",null)
                .setPositiveButton("Escludi",(dialog,which)->{settings().edit().remove(keys.get(i)).apply();refresh();}).show())
            .setPositiveButton("Aggiorna",(d,i)->refresh()).setNegativeButton("Chiudi",null).show();
    }
    @Override protected void onResume() { super.onResume(); refresh(); }
    @Override protected void onDestroy() { generation++; worker.shutdownNow(); super.onDestroy(); }
    private void refresh() {
        int token = ++generation;
        if(scan!=null)scan.cancel(true);
        Set<String> trees = new HashSet<>(settings().getAll().keySet());
        folders.setEnabled(!trees.isEmpty());
        status.setText("Ricerca dei file sul telefono…");
        scan = worker.submit(()->{
            Map<String,Entry> found = new LinkedHashMap<>();
            boolean partial=scanFiles(this,trees,found);
            ArrayList<Entry> sorted=new ArrayList<>(found.values());
            sorted.sort(Comparator.comparing(e->e.label,String.CASE_INSENSITIVE_ORDER));
            final boolean missing=partial;
            runOnUiThread(()->{
                if(token!=generation || isDestroyed())return;
                entries.clear(); entries.addAll(sorted); adapter.notifyDataSetChanged();
                String message=entries.isEmpty()?"Nessun video. Scegli la cartella dove hai salvato gli MP4.":entries.size()+" video sul telefono";
                status.setText(missing?message+" · Una cartella non è accessibile. Selezionala di nuovo.":message);
            });
        });
    }
    static boolean scanFiles(android.content.Context context,Set<String> trees,Map<String,Entry> found){
            Map<String,?> records = context.getSharedPreferences("offline-files-v1",0).getAll();
            for(Map.Entry<String,?> record:records.entrySet()){
                if(Thread.currentThread().isInterrupted())return false;
                if(!record.getKey().startsWith("uri:"))continue;
                Uri uri=Uri.parse(record.getKey().substring(4));
                try(Cursor c=context.getContentResolver().query(uri,new String[]{"_display_name","_size"},null,null,null)){
                    if(c!=null && c.moveToFirst() && (c.isNull(1)||c.getLong(1)!=0))add(context,found,uri,c.getString(0),String.valueOf(record.getValue()));
                }catch(RuntimeException ignored){}
            }
            // Older versions could create unindexed app-owned MP4s in public Downloads.
            if(android.os.Build.VERSION.SDK_INT>=30){
                Uri base=android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                try(Cursor c=context.getContentResolver().query(base,new String[]{"_id","_display_name"},
                        "owner_package_name=? AND is_pending=0 AND _size>0",new String[]{context.getPackageName()},null)){
                    while(c!=null && c.moveToNext())add(context,found,android.content.ContentUris.withAppendedId(base,c.getLong(0)),c.getString(1),"");
                }catch(RuntimeException ignored){}
            }
            boolean partial=false;
            for(String tree:trees){
                if(Thread.currentThread().isInterrupted())return false;
                partial |= !walk(context,Uri.parse(tree),found);
            }
        return partial;
    }
    private static boolean walk(android.content.Context context,Uri tree, Map<String,Entry> found){
        ArrayDeque<String> pending=new ArrayDeque<>();
        Set<String> visited=new HashSet<>();
        pending.add(DocumentsContract.getTreeDocumentId(tree));
        boolean complete=true;
        while(!pending.isEmpty() && !Thread.currentThread().isInterrupted()){
            String id=pending.removeFirst();
            if(!visited.add(id))continue;
            Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(tree,id);
            try(Cursor c=context.getContentResolver().query(children,new String[]{Document.COLUMN_DOCUMENT_ID,Document.COLUMN_DISPLAY_NAME,
                    Document.COLUMN_MIME_TYPE,Document.COLUMN_SIZE},null,null,null)){
                if(c==null){complete=false;continue;}
                while(c.moveToNext()){
                    if(Thread.currentThread().isInterrupted())return false;
                    if(Document.MIME_TYPE_DIR.equals(c.getString(2)))pending.addLast(c.getString(0));
                    else if(c.isNull(3)||c.getLong(3)!=0)add(context,found,DocumentsContract.buildDocumentUriUsingTree(tree,c.getString(0)),c.getString(1),"");
                }
            }catch(RuntimeException ignored){complete=false;}
        }
        return complete;
    }
    private static void add(android.content.Context context,Map<String,Entry> found,Uri uri,String name,String identity){
        if(name==null || !name.toLowerCase(Locale.ROOT).endsWith(".mp4"))return;
        Uri canonical=uri;
        if(DocumentsContract.isDocumentUri(context,uri)){
            if(android.os.Build.VERSION.SDK_INT>=29){
                try{Uri media=android.provider.MediaStore.getMediaUri(context,uri);if(media!=null)canonical=media;}catch(RuntimeException ignored){}
            }
            if(canonical.equals(uri))canonical=DocumentsContract.buildDocumentUri(uri.getAuthority(),DocumentsContract.getDocumentId(uri));
        }
        String id=canonical.toString();
        if("media".equals(canonical.getAuthority()) && canonical.getPathSegments().size()>=3){
            String volume=canonical.getPathSegments().get(0);
            id="media/"+("external".equals(volume)?"external_primary":volume)+"/"+canonical.getLastPathSegment();
        }
        found.putIfAbsent(id,new Entry(uri,name,identity));
    }
}

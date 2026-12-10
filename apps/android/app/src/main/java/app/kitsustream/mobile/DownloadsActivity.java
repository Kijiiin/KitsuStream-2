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
    private OfflineCatalog catalog;
    private LinearLayout page,body;
    private String selected;
    private boolean partial;
    private final Map<String,List<Entry>> groups=new LinkedHashMap<>();
    private final android.util.LruCache<String,android.graphics.Bitmap> images=new android.util.LruCache<>(12);
    private final Set<String> collapsed=new HashSet<>();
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
        catalog=new OfflineCatalog(this);
        selected=state==null?null:state.getString("selected");
        page=new LinearLayout(this);page.setOrientation(LinearLayout.VERTICAL);page.setBackgroundColor(0xff14111d);
        page.setOnApplyWindowInsetsListener((v,i)->{
            v.setPadding(dp(16)+i.getSystemWindowInsetLeft(),dp(12)+i.getSystemWindowInsetTop(),
                    dp(16)+i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());return i;
        });
        setContentView(page);
        render();
    }
    private TextView text(String value,int size,boolean bold){
        TextView t=new TextView(this);t.setText(value);t.setTextSize(size);t.setTextColor(bold?0xfffbf5ff:0xffd5c7de);
        if(bold)t.setTypeface(android.graphics.Typeface.DEFAULT,1);return t;
    }
    private void regroup(){
        groups.clear();
        for(Entry item:entries){String key=catalog.key(item);groups.computeIfAbsent(key,k->new ArrayList<>()).add(item);}
    }
    private static String name(org.json.JSONObject d,String fallback){
        String n=d.optString("title",d.optString("name",""));return n.isEmpty()?fallback:n;
    }
    private void render(){
        page.removeAllViews();
        LinearLayout nav=new LinearLayout(this);nav.setGravity(android.view.Gravity.CENTER_VERTICAL);page.addView(nav);
        button(nav,"‹",v->back()).setContentDescription(selected==null?"Indietro":"Torna a Scaricati");
        nav.addView(text("KitsuStream",20,true));body=new LinearLayout(this);body.setOrientation(1);
        if(selected!=null && groups.containsKey(selected)){
            ScrollView scroll=new ScrollView(this);scroll.addView(body);page.addView(scroll);detail(groups.get(selected));return;
        }
        page.addView(text("Scaricati",31,true));
        LinearLayout actions=new LinearLayout(this);page.addView(actions);
        button(actions,"Scegli cartella",v->pick());folders=button(actions,"Cartelle",v->manage());
        folders.setEnabled(!settings().getAll().isEmpty());
        status=text("",14,false);page.addView(status);
        int films=0;
        for(List<Entry> g:groups.values())if(OfflineCatalog.kind(g.get(0)).equals("movie"))films++;
        String counts=films+" film · "+(groups.size()-films)+" serie TV";
        status.setText((groups.isEmpty()?"Nessun video. Scegli la cartella degli MP4.":counts)+(partial?" · Verifica l’accesso alle cartelle.":""));
        GridView grid=new GridView(this);grid.setNumColumns(2);grid.setHorizontalSpacing(dp(12));grid.setVerticalSpacing(dp(14));
        grid.setPadding(0,dp(12),0,dp(12));page.addView(grid,new LinearLayout.LayoutParams(-1,0,1));
        List<String> keys=new ArrayList<>(groups.keySet());
        grid.setAdapter(new BaseAdapter(){
            public int getCount(){return keys.size();} public Object getItem(int i){return keys.get(i);} public long getItemId(int i){return i;}
            public View getView(int i,View unused,ViewGroup parent){
                String key=keys.get(i);List<Entry> list=groups.get(key);Entry first=list.get(0);org.json.JSONObject data=catalog.cached(key);
                LinearLayout card=new LinearLayout(DownloadsActivity.this);card.setOrientation(1);
                int width=(parent.getWidth()-dp(12))/2;if(width<=0)width=dp(150);
                card.addView(poster(key,name(data,first.series)),-1,width*3/2);
                card.addView(text(name(data,first.series),16,true));int count=episodeCount(list);
                card.addView(text(first.episode>0?"Serie TV · "+count+(count==1?" episodio":" episodi"):"Film",13,false));
                return card;
            }
        });
        grid.setOnItemClickListener((parent,view,index,id)->{selected=keys.get(index);render();});
    }
    private View poster(String key,String name){
        android.graphics.Bitmap image=images.get(key);
        if(image==null && OfflineCatalog.known(key)){
            image=android.graphics.BitmapFactory.decodeFile(catalog.poster(key).getPath());
            if(image!=null)images.put(key,image);
        }
        if(image==null){TextView tile=text(name,18,true);tile.setBackgroundColor(0xff30243f);tile.setPadding(dp(10),0,dp(10),dp(12));tile.setGravity(android.view.Gravity.BOTTOM);return tile;}
        ImageView view=new ImageView(this);view.setScaleType(ImageView.ScaleType.CENTER_CROP);view.setImageBitmap(image);
        android.graphics.drawable.GradientDrawable outline=new android.graphics.drawable.GradientDrawable();outline.setColor(0xff20192d);outline.setCornerRadius(dp(12));
        view.setBackground(outline);view.setClipToOutline(true);view.setContentDescription("Locandina di "+name);return view;
    }
    private static int episodeCount(List<Entry> list){
        Set<String> distinct=new HashSet<>();for(Entry e:list)distinct.add(e.season+"/"+e.episode);return distinct.size();
    }
    private long savedPoint(Entry item){
        String key=catalog.key(item);
        String identity=OfflineCatalog.known(key)?key+(item.episode>0?"/"+item.season+"/"+item.episode:""):null;
        String owner=getSharedPreferences("offline-watched",0).getString("owner","");
        return new OfflineResume(this,owner).read(identity,item.uri.toString());
    }
    private String playbackLabel(List<Entry> copies){
        for(Entry item:copies){long point=savedPoint(item);if(point>0)return OfflineResume.label(point);}
        return "Guarda offline";
    }
    private void detail(List<Entry> files){
        Entry first=files.get(0);String key=selected;boolean tv=OfflineCatalog.kind(first).equals("tv");
        org.json.JSONObject data=catalog.cached(key);String title=name(data,first.series);
        LinearLayout hero=new LinearLayout(this);hero.setGravity(android.view.Gravity.CENTER_VERTICAL);hero.setPadding(0,dp(12),0,dp(14));body.addView(hero);
        hero.addView(poster(key,title),dp(100),dp(150));LinearLayout info=new LinearLayout(this);info.setOrientation(1);info.setPadding(dp(12),0,0,0);hero.addView(info);
        info.addView(text(tv?"Serie TV":"Film",14,false));info.addView(text(title,25,true));
        List<String> meta=new ArrayList<>();String date=data.optString(tv?"first_air_date":"release_date","");
        if(date.length()>=4)meta.add(date.substring(0,4));int minutes=data.optInt("runtime");
        if(minutes>0)meta.add(minutes+" min");
        org.json.JSONArray genres=data.optJSONArray("genres");if(genres!=null && genres.length()>0)meta.add(genres.optJSONObject(0).optString("name"));
        if(!meta.isEmpty())info.addView(text(android.text.TextUtils.join(" · ",meta),14,false));
        if(!tv){
            Button play=button(body,"▶  "+playbackLabel(files),v->playCopies(files));
            play.setBackgroundTintList(android.content.res.ColorStateList.valueOf(0xffe5ccff));play.setTextColor(0xff27163a);
            String overview=data.optString("overview");if(!overview.isEmpty())body.addView(text(overview,15,false));
        }else{
            TreeMap<Integer,TreeMap<Integer,List<Entry>>> seasons=new TreeMap<>();
            for(Entry e:files)seasons.computeIfAbsent(e.season,k->new TreeMap<>()).computeIfAbsent(e.episode,k->new ArrayList<>()).add(e);
            if(seasons.size()>1){
                int total=data.optInt("number_of_episodes");int have=episodeCount(files);
                body.addView(text(total>=have?have+" episodi su "+total+" scaricati · "+(total-have)+" mancanti":have+" episodi scaricati",17,true));
            }
            for(Map.Entry<Integer,TreeMap<Integer,List<Entry>>> s:seasons.entrySet()){
                int season=s.getKey(),count=s.getValue().size(),total=0;
                org.json.JSONArray seasonData=data.optJSONArray("seasons");
                for(int i=0;seasonData!=null && i<seasonData.length();i++){
                    org.json.JSONObject item=seasonData.optJSONObject(i);if(item!=null && item.optInt("season_number",-1)==season)total=item.optInt("episode_count");
                }
                String label=season==0?"Speciali":"Stagione "+season;
                String section=key+"/"+season;
                Button heading=button(body,label+" · "+count+(total>=count?" su "+total:"")+" scaricati",v->{
                    if(!collapsed.add(section))collapsed.remove(section);render();});
                heading.setGravity(android.view.Gravity.START|android.view.Gravity.CENTER_VERTICAL);
                if(total>=count){
                    ProgressBar progress=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
                    progress.setMax(total);progress.setProgress(count);progress.setProgressTintList(android.content.res.ColorStateList.valueOf(0xffe5ccff));body.addView(progress);
                    body.addView(text(count==total?"Stagione completa":"Mancano "+(total-count)+" episodi",13,false));
                }
                if(collapsed.contains(section))continue;
                for(Map.Entry<Integer,List<Entry>> episode:s.getValue().entrySet()){
                    String n=catalog.episodeName(key,season,episode.getKey());String desc="E"+String.format(Locale.ROOT,"%02d",episode.getKey())+(n.isEmpty()?"":"  ·  "+n);
                    String action=playbackLabel(episode.getValue());
                    String row=action.equals("Guarda offline")?desc:desc+"\n"+action;
                    Button b=button(body,"▶   "+row,v->playCopies(episode.getValue()));b.setGravity(android.view.Gravity.START|android.view.Gravity.CENTER_VERTICAL);
                    b.setContentDescription(action+" · "+desc);
                }
            }
        }
        if(!OfflineCatalog.known(key))button(body,"Associa al catalogo",v->match(first));
    }
    private void match(Entry entry){
        String old=selected;
        worker.execute(()->{
            try{
                org.json.JSONArray hits=catalog.search(entry);String[] names=new String[hits.length()];
                for(int i=0;i<names.length;i++){org.json.JSONObject h=hits.getJSONObject(i);names[i]=name(h,entry.series)+" · "+h.optString("release_date",h.optString("first_air_date",""));}
                runOnUiThread(()->{
                    if(isDestroyed() || !old.equals(selected))return;
                    if(names.length==0){Toast.makeText(this,"Nessun titolo trovato",0).show();return;}
                    new AlertDialog.Builder(this).setTitle("Scegli il titolo").setItems(names,(d,i)->{
                        catalog.associate(entry,hits.optJSONObject(i).optInt("id"));selected=catalog.key(entry);refresh();}).setNegativeButton("Annulla",null).show();
                });
            }catch(Exception e){runOnUiThread(()->{if(!isDestroyed())Toast.makeText(this,"Collegati a Internet per cercare il titolo",0).show();});}
        });
    }
    private void playCopies(List<Entry> copies){
        if(copies.size()==1){play(copies.get(0));return;}
        String[] names=new String[copies.size()];for(int i=0;i<names.length;i++)names[i]="Copia "+(i+1)+" · "+copies.get(i).uri.getLastPathSegment()+" · "+OfflineResume.label(savedPoint(copies.get(i)));
        new AlertDialog.Builder(this).setTitle("Quale copia vuoi guardare?").setItems(names,(d,i)->play(copies.get(i))).show();
    }
    private void play(Entry e){
        if(!LocalDownloads.available(getContentResolver(),e.uri)){Toast.makeText(this,"File non disponibile",0).show();refresh();return;}
        String match=catalog.key(e);
        if(e.identity.isEmpty() && OfflineCatalog.known(match)){
            String identity=e.episode>0?match+"/"+e.season+"/"+e.episode:match;
            LocalDownloads.record(this,identity,e.uri);
            e=new Entry(e.uri,e.series+(e.episode>0?" S"+e.season+"E"+e.episode:"")+".mp4",identity);
        }
        startActivity(OfflinePlayerActivity.intent(this,e));
    }
    private void back(){if(selected!=null){selected=null;render();}else finish();}
    @Override public void onBackPressed(){back();}
    @Override protected void onSaveInstanceState(Bundle state){super.onSaveInstanceState(state);state.putString("selected",selected);}    private void pick() {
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
        if(selected==null)status.setText("Ricerca dei file sul telefono…");
        scan = worker.submit(()->{
            Map<String,Entry> found = new LinkedHashMap<>();
            boolean partial=scanFiles(this,trees,found);
            ArrayList<Entry> sorted=new ArrayList<>(found.values());
            sorted.sort(Comparator.comparing(e->e.label,String.CASE_INSENSITIVE_ORDER));
            final boolean missing=partial;
            runOnUiThread(()->{
                if(token!=generation || isDestroyed())return;
                entries.clear();entries.addAll(sorted);this.partial=missing;regroup();
                if(selected!=null && !groups.containsKey(selected))selected=null;
                render();
            });
            Set<String> prepared=new HashSet<>();
            android.net.ConnectivityManager cm=getSystemService(android.net.ConnectivityManager.class);
            if(cm==null || cm.getActiveNetwork()==null)return;
            for(Entry item:sorted){
                if(Thread.currentThread().isInterrupted())return;
                String key=catalog.key(item);
                if(!prepared.add(key+"/"+item.season))continue;
                if(catalog.prepare(key,item.season))runOnUiThread(()->{
                    if(token==generation && !isDestroyed()){images.remove(key);render();}
                });
            }
        });
    }    static boolean scanFiles(android.content.Context context,Set<String> trees,Map<String,Entry> found){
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

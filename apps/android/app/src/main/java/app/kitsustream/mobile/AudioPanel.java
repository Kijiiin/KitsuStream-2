package app.kitsustream.mobile;

import android.app.*;
import android.graphics.drawable.GradientDrawable;
import android.view.*;
import android.widget.*;
import java.util.function.IntConsumer;

final class AudioPanel {
    private final Activity host;
    private final Dialog dialog;
    private final LinearLayout box;
    private int count;

    AudioPanel(Activity host){
        this.host=host;
        dialog=new Dialog(host);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        ScrollView scroll=new ScrollView(host);
        box=new LinearLayout(host);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(17),dp(12),dp(17),dp(17));
        box.setBackground(bg(0xfb211a2f,19));
        scroll.addView(box);
        dialog.setContentView(scroll);
        LinearLayout row=new LinearLayout(host);
        row.setGravity(Gravity.CENTER_VERTICAL);
        TextView title=text("Audio e sottotitoli",17);
        title.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        row.addView(title,new LinearLayout.LayoutParams(0,-2,1));
        TextView close=text("×",24);
        close.setGravity(Gravity.CENTER);close.setContentDescription("Chiudi");
        close.setOnClickListener(v->dialog.dismiss());
        row.addView(close,dp(44),dp(44));box.addView(row);
    }
    private int dp(int n){return Math.round(n*host.getResources().getDisplayMetrics().density);}
    private GradientDrawable bg(int color,int radius){
        GradientDrawable g=new GradientDrawable();g.setColor(color);
        g.setCornerRadius(dp(radius));g.setStroke(dp(1),0xff635079);return g;
    }
    private TextView text(String value,int size){
        TextView t=new TextView(host);t.setText(value);t.setTextSize(size);t.setTextColor(0xfffbf5ff);return t;
    }
    void add(String name,String[] labels,int checked,IntConsumer select){
        if(labels.length==0)return;
        count++;
        TextView label=text(name,14);label.setTextColor(0xffdccfea);
        label.setPadding(0,dp(8),0,dp(5));box.addView(label);
        Button field=new Button(host);field.setAllCaps(false);field.setTextColor(0xffffffff);
        field.setBackground(bg(0xff30243f,10));field.setGravity(Gravity.CENTER_VERTICAL|Gravity.START);
        field.setPadding(dp(12),0,dp(12),0);
        field.setText(checked>=0 && checked<labels.length?labels[checked]:"Seleziona");
        field.setCompoundDrawablesWithIntrinsicBounds(0,0,android.R.drawable.arrow_down_float,0);
        field.setOnClickListener(v->{
            PopupMenu popup=new PopupMenu(host,field);
            for(int i=0;i<labels.length;i++)popup.getMenu().add(0,i,i,labels[i]);
            popup.setOnMenuItemClickListener(item->{
                int i=item.getItemId();select.accept(i);field.setText(labels[i]);return true;
            });
            popup.show();
        });
        box.addView(field,-1,dp(46));
    }
    void notice(String value){
        TextView t=text(value,14);t.setPadding(0,dp(9),0,dp(4));t.setTextColor(CinemaControls.ACCENT);box.addView(t);
    }
    void original(Runnable action){
        TextView link=text("Comandi del player originale",14);
        link.setTextColor(CinemaControls.ACCENT);link.setGravity(Gravity.CENTER);
        link.setOnClickListener(v->{dialog.dismiss();action.run();});box.addView(link,-1,dp(44));
    }
    Dialog show(){
        if(count==0)box.addView(text("Nessuna traccia selezionabile",14));
        Window w=dialog.getWindow();
        w.setBackgroundDrawableResource(android.R.color.transparent);
        w.setGravity(Gravity.END|Gravity.BOTTOM);
        View root=host.getWindow().getDecorView();
        WindowManager.LayoutParams p=w.getAttributes();
        p.x=dp(12);p.y=root.getHeight()<dp(480)?dp(8):dp(80);p.dimAmount=.15f;
        w.setAttributes(p);
        w.setLayout(Math.min(dp(380),root.getWidth()-dp(24)),-2);
        dialog.show();return dialog;
    }
}

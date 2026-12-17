package app.kitsustream.mobile;

import android.app.Activity;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.os.SystemClock;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.widget.*;
import java.util.Locale;
import java.text.SimpleDateFormat;
import java.util.Date;

/** One focus surface for WebView and downloaded video. The video always fills the stage. */
final class PlayerControls extends FrameLayout {
    static final int BACKGROUND=0xff15122e, ACCENT=0xffffba91, INK=0xff211c45;
    interface Actions { void toggle(); void seek(double seconds); void tracks(); }
    private final Actions media;
    private final SharedPreferences prefs;
    private final LinearLayout panel,transport,choice;
    final Button watched,next;
    private final Button play,auto;
    private final TextView clock,position,heading;
    private final ProgressBar seek;
    private final Runnable hide=()->showControls(false);
    private final SimpleDateFormat hour=new SimpleDateFormat("HH:mm",Locale.ITALY);
    private boolean running,episode,seeking;
    private long lastMove;
    private double seconds,length;
    private int keyHeld=-1;
    private boolean longPress;
    private int dp(int value){return Math.round(value*getResources().getDisplayMetrics().density);}

    static void decorate(TextView v){
        int[][] states={{-android.R.attr.state_enabled},{android.R.attr.state_focused},{android.R.attr.state_pressed},{}};
        v.setTextColor(new ColorStateList(states,new int[]{0xffa097ae,INK,INK,0xfffcf8ff}));
        StateListDrawable style=new StateListDrawable();
        for(int i=0;i<states.length;i++){
            GradientDrawable bg=new GradientDrawable();
            bg.setCornerRadius(10*v.getResources().getDisplayMetrics().density);
            bg.setColor(new int[]{0x662a2338,ACCENT,0xffffffff,0xef30284d}[i]);
            style.addState(states[i],bg);
        }
        v.setBackground(style);v.setFocusable(true);v.setFocusableInTouchMode(true);
    }
    private TextView text(String label,int size,boolean bold){
        TextView t=new TextView(getContext());t.setText(label);t.setTextColor(Color.WHITE);
        t.setTextSize(size);t.setSingleLine(true);t.setEllipsize(TextUtils.TruncateAt.END);
        if(bold)t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }
    private LinearLayout row(){
        LinearLayout row=new LinearLayout(getContext());row.setGravity(Gravity.CENTER_VERTICAL|Gravity.END);
        panel.addView(row,new LinearLayout.LayoutParams(-1,-2));return row;
    }
    private Button button(LinearLayout row,String label,Runnable click){
        Button b=new Button(getContext());decorate(b);b.setText(label);b.setAllCaps(false);
        b.setSingleLine();b.setTextSize(15);b.setMinWidth(0);b.setMinimumWidth(0);b.setPadding(dp(13),0,dp(13),0);
        b.setOnClickListener(v->{schedule();click.run();});
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-2,dp(42));lp.setMargins(dp(4),dp(3),dp(4),dp(3));
        row.addView(b,lp);return b;
    }
    PlayerControls(Activity host,String title,String subtitle,Actions actions,Runnable exit){
        super(host);media=actions;prefs=host.getSharedPreferences("tv-player",0);
        panel=new LinearLayout(host);panel.setOrientation(LinearLayout.VERTICAL);
        panel.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0,0xcc100d1c,0xfa14111d}));
        panel.setPadding(dp(32),dp(48),dp(32),dp(22));
        addView(panel,new LayoutParams(-1,-2,Gravity.BOTTOM));
        if(!subtitle.isEmpty())panel.addView(text(title,15,false));
        heading=text(subtitle.isEmpty()?title:subtitle,26,true);panel.addView(heading);
        choice=row();
        clock=text("",19,true);clock.setTextColor(ACCENT);
        choice.addView(clock,new LinearLayout.LayoutParams(0,-2,1));
        watched=button(choice,"Segna come visto",()->{});
        next=button(choice,"Prossimo episodio",()->{});
        next.setVisibility(GONE);
        LinearLayout progress=row();
        seek=new ProgressBar(host,null,android.R.attr.progressBarStyleHorizontal);
        seek.setMax(10000);seek.setProgressTintList(ColorStateList.valueOf(ACCENT));
        progress.addView(seek,new LinearLayout.LayoutParams(0,dp(14),1));
        position=text("",14,false);position.setPadding(dp(14),0,0,0);progress.addView(position);
        transport=row();
        button(transport,"Esci",exit);
        button(transport,"−10 s",()->skip(-10));
        play=button(transport,"Riproduci",media::toggle);
        button(transport,"+10 s",()->skip(10));
        button(transport,"+85 s",()->skip(85));
        transport.addView(new View(host),new LinearLayout.LayoutParams(0,1,1));
        auto=button(transport,"",()->{prefs.edit().putBoolean("autonext",!autoEnabled()).apply();switchLabel();});
        button(transport,"Audio e sottotitoli",media::tracks);
        series(false);
    }
    void title(String name){if(name!=null&&!name.isEmpty())heading.setText(name);}
    void actions(Runnable mark,Runnable advance){
        watched.setOnClickListener(v->{schedule();mark.run();});
        next.setOnClickListener(v->{schedule();advance.run();});
    }
    void status(boolean allowed,boolean completed,boolean pending,String status,boolean hasNext){
        watched.setVisibility(allowed?VISIBLE:GONE);watched.setEnabled(!completed&&!pending);
        watched.setText(completed?"✓ Visto":status!=null?status:"Segna come visto");
        next.setVisibility(hasNext?VISIBLE:GONE);next.setEnabled(!pending);
        if(visible()&&!panel.hasFocus())play.requestFocus();
    }
    void series(boolean enabled){episode=enabled;auto.setVisibility(enabled?VISIBLE:GONE);switchLabel();}
    boolean autoEnabled(){return episode&&prefs.getBoolean("autonext",false);}
    private void switchLabel(){auto.setText(autoEnabled()?"AutoNext  ●":"AutoNext  ○");auto.setContentDescription(autoEnabled()?"AutoNext attivo":"AutoNext disattivato");}
    private static String time(double t){
        long n=(long)Math.max(0,t);
        return n>=3600?String.format(Locale.ROOT,"%d:%02d:%02d",n/3600,n/60%60,n%60):String.format(Locale.ROOT,"%02d:%02d",n/60,n%60);
    }
    void update(double at,double duration,boolean active){
        seconds=at;length=duration;
        if(active!=running){running=active;play.setText(active?"Pausa":"Riproduci");if(active)schedule();else showControls(true);}
        if(visible())drawTime();
    }
    private void drawTime(){
        if(length<=0)return;
        seek.setProgress((int)(seconds*10000/length));
        position.setText(time(seconds)+"  /  "+time(length));
        clock.setText("Fine alle "+hour.format(new Date(System.currentTimeMillis()+(long)((length-seconds)*1000))));
    }
    private boolean visible(){return panel.getVisibility()==VISIBLE;}
    private void schedule(){removeCallbacks(hide);if(running&&visible())postDelayed(hide,5000);}
    void showControls(boolean on){
        boolean resetFocus=!visible()||seeking;
        seeking=false;
        panel.setVisibility(on?VISIBLE:GONE);
        if(on){if(resetFocus||!panel.hasFocus())play.requestFocus();drawTime();}
        schedule();
    }
    boolean back(){if(!visible())return false;showControls(false);return true;}
    private void skip(int by){
        if(length<=0)return;
        seconds=Math.max(0,Math.min(length,seconds+by));media.seek(seconds);showControls(true);
    }
    private void move(int code){
        if(!visible()||seeking){
            if(code==KeyEvent.KEYCODE_DPAD_LEFT||code==KeyEvent.KEYCODE_DPAD_RIGHT){
                skip(code==KeyEvent.KEYCODE_DPAD_LEFT?-10:10);
                seeking=true;
            }
            else showControls(true);
            return;
        }
        schedule();
        View active=panel.findFocus();
        if(active==null){play.requestFocus();return;}
        if(code==KeyEvent.KEYCODE_DPAD_UP){
            if(next.isShown()&&next.isEnabled())next.requestFocus();
            else if(watched.isShown()&&watched.isEnabled())watched.requestFocus();
            return;
        }
        if(code==KeyEvent.KEYCODE_DPAD_DOWN){
            if(choice.hasFocus())play.requestFocus();else showControls(false);
            return;
        }
        LinearLayout row=choice.hasFocus()?choice:transport;
        int step=code==KeyEvent.KEYCODE_DPAD_LEFT?-1:1;
        for(int i=row.indexOfChild(active)+step;i>=0&&i<row.getChildCount();i+=step){
            View target=row.getChildAt(i);
            if(target.isShown()&&target.isEnabled()&&target.isFocusable()){target.requestFocus();return;}
        }
    }
    boolean remote(KeyEvent e){
        int k=e.getKeyCode();boolean down=e.getAction()==KeyEvent.ACTION_DOWN;
        if(k==KeyEvent.KEYCODE_ENTER||k==KeyEvent.KEYCODE_DPAD_CENTER||k==KeyEvent.KEYCODE_NUMPAD_ENTER||k==KeyEvent.KEYCODE_BUTTON_A){
            if(down){
                if(e.getRepeatCount()==0){seeking=false;keyHeld=k;longPress=false;removeCallbacks(hide);}
                if(keyHeld==k&&!longPress&&e.getEventTime()-e.getDownTime()>=600){longPress=true;skip(85);}
            }else if(keyHeld==k){
                keyHeld=-1;
                if(!e.isCanceled()&&!longPress){
                    if(e.getEventTime()-e.getDownTime()>=600)skip(85);
                    else if(visible()&&panel.hasFocus())panel.findFocus().performClick();
                    else media.toggle();
                }
                schedule();
            }
            return true;
        }
        if(k>=KeyEvent.KEYCODE_DPAD_UP&&k<=KeyEvent.KEYCODE_DPAD_RIGHT){
            long now=SystemClock.uptimeMillis();
            if(down&&(e.getRepeatCount()==0||now-lastMove>=120)){lastMove=now;move(k);}
            return true;
        }
        boolean first=down&&e.getRepeatCount()==0;
        switch(k){
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:case KeyEvent.KEYCODE_HEADSETHOOK:if(first)media.toggle();break;
            case KeyEvent.KEYCODE_MEDIA_PLAY:if(first&&!running)media.toggle();break;
            case KeyEvent.KEYCODE_MEDIA_PAUSE:if(first&&running)media.toggle();break;
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:if(first)skip(10);break;
            case KeyEvent.KEYCODE_MEDIA_REWIND:if(first)skip(-10);break;
            case KeyEvent.KEYCODE_MEDIA_NEXT:if(first&&next.getVisibility()==VISIBLE&&next.isEnabled())next.performClick();break;
            case KeyEvent.KEYCODE_CAPTIONS:if(first)media.tracks();break;
            default:return false;
        }
        return true;
    }
    @Override protected void onDetachedFromWindow(){removeCallbacks(hide);super.onDetachedFromWindow();}
}

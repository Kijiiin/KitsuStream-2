package app.kitsustream.mobile;

import android.app.Activity;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.text.TextUtils;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.widget.*;
import java.util.Locale;

/** Transport shared by local Media3 and the streaming session. All times are seconds. */
final class CinemaControls extends FrameLayout {
    interface Actions {
        void toggle();
        void seek(double seconds);
        void tracks();
    }
    static final int ACCENT=0xffe5ccff, INK=0xff27163a, PANEL=0xff20192d;
    private final FrameLayout chrome;
    private Button fullscreenButton, auto;
    private boolean series;
    void series(boolean enabled){
        series=enabled;
        auto.setVisibility(series?VISIBLE:GONE);
        updateSwitch();
    }
    boolean autoEnabled(){
        return series && getContext().getSharedPreferences("cinema",0).getBoolean("autoNext",false);
    }
    private void updateSwitch(){
        boolean on=autoEnabled();
        auto.setContentDescription("AutoNext "+(on?"attivo":"disattivato"));
        auto.setCompoundDrawablesWithIntrinsicBounds(null,null,new Icon(true,on),null);
    }
    private final class Icon extends android.graphics.drawable.Drawable {
        final boolean toggle,on;
        Icon(boolean toggle,boolean on){this.toggle=toggle;this.on=on;}
        public int getIntrinsicWidth(){return dp(toggle?30:22);}
        public int getIntrinsicHeight(){return dp(22);}
        public int getOpacity(){return android.graphics.PixelFormat.TRANSLUCENT;}
        public void setAlpha(int a){}
        public void setColorFilter(android.graphics.ColorFilter f){}
        public void draw(android.graphics.Canvas c){
            android.graphics.Paint p=new android.graphics.Paint(1);
            c.save();c.translate(getBounds().left,getBounds().top);
            c.scale(getResources().getDisplayMetrics().density,getResources().getDisplayMetrics().density);
            p.setColor(ACCENT);
            if(toggle){
                if(!on)p.setColor(0xff71687e);
                c.drawRoundRect(0,2,30,20,9,9,p);
                p.setColor(on?INK:0xffffffff);
                c.drawCircle(on?21:9,11,6,p);
            }else{
                p.setStyle(android.graphics.Paint.Style.STROKE);p.setStrokeWidth(1.8f);
                p.setStrokeCap(android.graphics.Paint.Cap.ROUND);
                c.drawRoundRect(1,3,21,19,3,3,p);
                c.drawLines(new float[]{5,11,7,11,11,11,17,11,5,15,11,15,15,15,17,15},p);
            }
            c.restore();
        }
    }
    Button watched,next;
    private final Button play;
    private final TextView elapsed,total;
    private final SeekBar bar;
    private final Actions actions;
    private double position,length;
    private boolean running,dragging;
    private final Runnable hide=()->showControls(false);

    CinemaControls(Activity activity,String title,String episode,Actions actions,Runnable back,Runnable fullscreen){
        super(activity);
        this.actions=actions;
        setOnClickListener(v -> showControls(!chromeVisible()));
        setContentDescription("Mostra o nascondi i comandi Cinema");
        chrome=new FrameLayout(activity);
        addView(chrome,new LayoutParams(-1,-1));
        LinearLayout head=column();
        head.setPadding(dp(16),dp(8),dp(16),dp(14));
        head.setBackground(fade(true));
        chrome.addView(head,new LayoutParams(-1,-2,Gravity.TOP));
        LinearLayout top=row();
        TextView brand=text("KitsuStream",17);
        android.text.SpannableString logo=new android.text.SpannableString("KitsuStream");
        logo.setSpan(new android.text.style.ForegroundColorSpan(ACCENT),5,10,0);
        brand.setText(logo);brand.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
        top.addView(brand,new LinearLayout.LayoutParams(0,-2,1));
        if(back!=null)top.addView(button("‹","Torna alla scheda",back,false),dp(44),dp(44));
        head.addView(top);
        if(!episode.isEmpty())head.addView(text(episode,12));
        TextView heading=text(title,22);heading.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
        heading.setSingleLine();heading.setEllipsize(TextUtils.TruncateAt.END);head.addView(heading);
        LinearLayout center=row();center.setGravity(Gravity.CENTER);
        chrome.addView(center,new LayoutParams(-2,-2,Gravity.CENTER));
        center.addView(button("−10","Indietro di 10 secondi",()->seek(position-10),false),dp(52),dp(50));
        play=button("▶","Riproduci",actions::toggle,true);
        LinearLayout.LayoutParams middle=new LinearLayout.LayoutParams(dp(62),dp(62));
        middle.setMargins(dp(14),0,dp(14),0);center.addView(play,middle);
        center.addView(button("+10","Avanti di 10 secondi",()->seek(position+10),false),dp(52),dp(50));
        LinearLayout foot=column();foot.setPadding(dp(14),dp(8),dp(14),dp(6));foot.setBackground(fade(false));
        chrome.addView(foot,new LayoutParams(-1,-2,Gravity.BOTTOM));
        LinearLayout times=row();elapsed=text("0:00",12);total=text("0:00",12);times.addView(elapsed);
        bar=new SeekBar(activity);bar.setContentDescription("Posizione nel video");bar.setMax(10000);
        bar.setProgressTintList(ColorStateList.valueOf(ACCENT));bar.setThumbTintList(ColorStateList.valueOf(ACCENT));
        times.addView(bar,new LinearLayout.LayoutParams(0,dp(32),1));times.addView(total);foot.addView(times);
        bar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            public void onStartTrackingTouch(SeekBar s){dragging=true;removeCallbacks(hide);}
            public void onStopTrackingTouch(SeekBar s){dragging=false;seek(length*s.getProgress()/10000);}
            public void onProgressChanged(SeekBar s,int value,boolean user){
                if(user){elapsed.setText(clock(length*value/10000));if(!dragging)seek(length*value/10000);}
            }
        });
        LinearLayout buttons=row();buttons.setGravity(Gravity.END);foot.addView(buttons);
        auto=button("AutoNext","AutoNext",()->{
            getContext().getSharedPreferences("cinema",0).edit().putBoolean("autoNext",!autoEnabled()).apply();
            updateSwitch();
        },false);
        series(false);
        Button audio=button("Audio e sottotitoli","Audio e sottotitoli",actions::tracks,false);
        audio.setCompoundDrawablesWithIntrinsicBounds(new Icon(false,false),null,null,null);
        for(Button b:new Button[]{auto,audio}){
            b.setSingleLine();b.setTypeface(Typeface.DEFAULT_BOLD);
            b.setCompoundDrawablePadding(dp(5));
            b.setAutoSizeTextTypeUniformWithConfiguration(9,14,1,android.util.TypedValue.COMPLEX_UNIT_SP);
            ((GradientDrawable)b.getBackground()).setStroke(dp(1),0x1fe5ccff);
            LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-2,dp(44));
            lp.setMarginEnd(dp(5));buttons.addView(b,lp);
        }
        buttons.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{
            int available=r-l-dp(60);
            if(available<=0)return;
            int width=Math.min(dp(128),available*42/100);
            if(auto.getLayoutParams().width!=width){
                auto.getLayoutParams().width=width;
                audio.getLayoutParams().width=Math.min(dp(192),available-width);
                buttons.post(buttons::requestLayout);
            }
        });
        if(fullscreen!=null){
            fullscreenButton=button("⛶","Schermo intero",fullscreen,false);
            buttons.addView(fullscreenButton,dp(48),dp(44));
            enableVideoTaps(fullscreen);
        }
    }

    private void enableVideoTaps(Runnable fullscreen) {
        GestureDetector taps = new GestureDetector(getContext(), new GestureDetector.SimpleOnGestureListener() {
            @Override public boolean onDown(MotionEvent event) {
                schedule();
                return true;
            }

            @Override public boolean onSingleTapConfirmed(MotionEvent event) {
                return isShown() && performClick();
            }

            @Override public boolean onDoubleTap(MotionEvent event) {
                fullscreen.run();
                return true;
            }
        });
        // Child buttons and the seek bar handle their own touches before the video background.
        setOnTouchListener((view, event) -> {
            taps.onTouchEvent(event);
            return true;
        });
    }

    void fullscreenLabel(boolean expanded){fullscreenButton.setContentDescription(expanded?"Esci da schermo intero":"Schermo intero");}
    LinearLayout offlineActions(Runnable mark,Runnable advance){
        LinearLayout row=row();row.setBackgroundColor(PlayerControls.BACKGROUND);
        row.setPadding(dp(10),dp(6),dp(10),dp(8));
        watched=button("Segna come visto","Segna come visto",mark,false);
        next=button("Prossimo episodio","Prossimo episodio",advance,false);
        next.setVisibility(GONE);
        row.addView(watched,new LinearLayout.LayoutParams(0,dp(52),1));
        LinearLayout.LayoutParams nextSize=new LinearLayout.LayoutParams(0,dp(52),1.15f);
        nextSize.setMarginStart(dp(6));row.addView(next,nextSize);return row;
    }
    private boolean chromeVisible(){return chrome.getVisibility()==VISIBLE;}
    private LinearLayout row(){LinearLayout r=new LinearLayout(getContext());r.setGravity(Gravity.CENTER_VERTICAL);return r;}
    private LinearLayout column(){LinearLayout c=new LinearLayout(getContext());c.setOrientation(LinearLayout.VERTICAL);return c;}
    private TextView text(String s,int size){TextView t=new TextView(getContext());t.setText(s);t.setTextSize(size);t.setTextColor(0xfffbf5ff);return t;}
    private Button button(String s,String label,Runnable click,boolean primary){
        Button b=new Button(getContext());b.setAllCaps(false);b.setText(s);b.setTextSize(primary?23:14);
        b.setMinWidth(0);b.setMinimumWidth(0);b.setPadding(dp(8),0,dp(8),0);b.setStateListAnimator(null);
        b.setTextColor(primary?INK:ACCENT);b.setContentDescription(label);
        GradientDrawable bg=new GradientDrawable();bg.setCornerRadius(dp(primary?40:14));
        bg.setColor(primary?ACCENT:0xe820192d);b.setBackground(bg);
        b.setOnClickListener(v->{schedule();click.run();});return b;
    }
    private GradientDrawable fade(boolean top){return new GradientDrawable(top?GradientDrawable.Orientation.TOP_BOTTOM:GradientDrawable.Orientation.BOTTOM_TOP,new int[]{0xea14111d,0x0014111d});}
    private int dp(int n){return Math.round(getResources().getDisplayMetrics().density*n);}
    private static String clock(double seconds){long s=(long)Math.max(0,seconds);return s>=3600?String.format(Locale.ROOT,"%d:%02d:%02d",s/3600,s/60%60,s%60):String.format(Locale.ROOT,"%d:%02d",s/60,s%60);}
    private void seek(double seconds){if(length>0)actions.seek(Math.max(0,Math.min(length,seconds)));schedule();}
    private void schedule(){removeCallbacks(hide);if(running && !dragging && chromeVisible() && !((android.view.accessibility.AccessibilityManager)getContext().getSystemService("accessibility")).isTouchExplorationEnabled())postDelayed(hide,4800);}
    void showControls(boolean visible){chrome.setVisibility(visible?VISIBLE:GONE);schedule();}
    void update(double seconds,double duration,boolean active){
        length=Math.max(0,duration);position=seconds;
        if(!dragging){elapsed.setText(clock(seconds));bar.setProgress(length>0?(int)(seconds*10000/length):0);}
        total.setText(clock(length));bar.setEnabled(length>0);
        if(running!=active){running=active;play.setText(active?"Ⅱ":"▶");play.setContentDescription(active?"Pausa":"Riproduci");showControls(true);}
    }
    @Override protected void onDetachedFromWindow(){removeCallbacks(hide);super.onDetachedFromWindow();}
}

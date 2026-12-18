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
    private Button fullscreenButton, auto, autoFullscreen;
    private final Runnable fullscreen;
    private boolean series,expanded,fullscreenPending;
    void series(boolean enabled){
        series=enabled;
        auto.setVisibility(series?VISIBLE:GONE);
        requestLayout();
        updateSwitch(auto,autoEnabled());
    }
    boolean autoEnabled(){
        return series && getContext().getSharedPreferences("cinema",0).getBoolean("autoNext",false);
    }
    boolean autoFullscreenEnabled(){
        return getContext().getSharedPreferences("cinema",0).getBoolean("autoFullscreen",false);
    }
    private void updateSwitch(Button button,boolean on){
        button.setContentDescription(button.getText()+" "+(on?"attivo":"disattivato"));
        button.setCompoundDrawablesWithIntrinsicBounds(null,null,new Icon(true,on),null);
    }
    private void toggleAutoFullscreen(){
        boolean enabled=!autoFullscreenEnabled();
        getContext().getSharedPreferences("cinema",0).edit().putBoolean("autoFullscreen",enabled).apply();
        updateSwitch(autoFullscreen,enabled);
        fullscreenPending=enabled&&!expanded;
        if(running)onPlaybackStarted();
    }
    // Only the first play of this video can expand it. Back, pauses, seeks and
    // changing audio must not undo the user's choice for the current video.
    void onPlaybackStarted(){
        if(!fullscreenPending||fullscreen==null)return;
        fullscreenPending=false;
        if(!expanded)fullscreen.run();
    }
    boolean fullscreenPending(){return fullscreenPending;}
    void restoreFullscreenPending(boolean pending){
        fullscreenPending=pending&&!expanded&&autoFullscreenEnabled();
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
    private final Button play,audio;
    private final TextView elapsed,total,heading,seriesName,finish,compactFinish;
    private final LinearLayout head,top,center,foot,buttons,switches,options;
    private final View balance;
    private final java.text.SimpleDateFormat hour=new java.text.SimpleDateFormat("HH:mm",Locale.ITALY);
    private long finishMinute=-1;
    private final SeekBar bar;
    private final Actions actions;
    private double position,length;
    private boolean running,dragging;
    private final Runnable hide=()->showControls(false);

    CinemaControls(Activity activity,String title,String episode,Actions actions,Runnable back,Runnable fullscreen){
        super(activity);
        this.actions=actions;
        this.fullscreen=fullscreen;
        setOnClickListener(v -> showControls(!chromeVisible()));
        setContentDescription("Mostra o nascondi i comandi Cinema");
        chrome=new FrameLayout(activity);
        addView(chrome,new LayoutParams(-1,-1));
        head=column();
        head.setPadding(dp(16),dp(8),dp(16),dp(14));
        head.setBackground(fade(true));
        chrome.addView(head,new LayoutParams(-1,-2,Gravity.TOP));
        top=row();
        TextView brand=text("KitsuStream",17);
        android.text.SpannableString logo=new android.text.SpannableString("KitsuStream");
        logo.setSpan(new android.text.style.ForegroundColorSpan(ACCENT),5,10,0);
        brand.setText(logo);brand.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
        top.addView(brand,new LinearLayout.LayoutParams(0,-2,1));
        if(back!=null)top.addView(button("‹","Torna alla scheda",back,false),dp(44),dp(44));
        head.addView(top);
        seriesName=text("",14);
        seriesName.setSingleLine();seriesName.setEllipsize(TextUtils.TruncateAt.END);seriesName.setTextColor(ACCENT);
        head.addView(seriesName);
        heading=text("",22);heading.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
        episodeTitle(title,episode);
        heading.setSingleLine();heading.setEllipsize(TextUtils.TruncateAt.END);head.addView(heading);
        center=row();center.setGravity(Gravity.CENTER);
        balance=new View(activity);center.addView(balance,dp(60),1);
        chrome.addView(center,new LayoutParams(-2,-2,Gravity.CENTER));
        center.addView(button("−10","Indietro di 10 secondi",()->seek(position-10),false),dp(52),dp(50));
        play=button("▶","Riproduci",actions::toggle,true);
        LinearLayout.LayoutParams middle=new LinearLayout.LayoutParams(dp(62),dp(62));
        middle.setMargins(dp(14),0,dp(14),0);center.addView(play,middle);
        center.addView(button("+10","Avanti di 10 secondi",()->seek(position+10),false),dp(52),dp(50));
        Button skip=button("+85 s","Avanti di 85 secondi",()->seek(position+85),false);
        skip.setTypeface(Typeface.DEFAULT_BOLD);skip.setMaxLines(1);
        skip.setAutoSizeTextTypeUniformWithConfiguration(11,14,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        ((GradientDrawable)skip.getBackground()).setStroke(dp(1),0x6ae5ccff);
        LinearLayout.LayoutParams skipSize=new LinearLayout.LayoutParams(dp(56),dp(50));
        skipSize.setMarginStart(dp(4));center.addView(skip,skipSize);
        foot=column();foot.setPadding(dp(14),dp(8),dp(14),dp(6));foot.setBackground(fade(false));
        chrome.addView(foot,new LayoutParams(-1,-2,Gravity.BOTTOM));
        finish=text("",16);finish.setTypeface(Typeface.DEFAULT_BOLD);finish.setTextColor(ACCENT);
        finish.setPadding(dp(2),0,0,dp(2));finish.setSingleLine();
        foot.addView(finish);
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
        buttons=row();buttons.setGravity(Gravity.END|Gravity.CENTER_VERTICAL);foot.addView(buttons);
        compactFinish=text("",15);compactFinish.setTextColor(ACCENT);
        compactFinish.setSingleLine();compactFinish.setTypeface(Typeface.DEFAULT_BOLD);
        buttons.addView(compactFinish,new LinearLayout.LayoutParams(0,-2,1));
        switches=row();options=row();
        buttons.addView(switches,new LinearLayout.LayoutParams(-2,-2));
        buttons.addView(options,new LinearLayout.LayoutParams(-2,-2));
        autoFullscreen=button("AutoFullscreen","AutoFullscreen",this::toggleAutoFullscreen,false);
        autoFullscreen.setVisibility(fullscreen!=null?VISIBLE:GONE);
        fullscreenPending=autoFullscreenEnabled();
        updateSwitch(autoFullscreen,fullscreenPending);
        auto=button("AutoNext","AutoNext",()->{
            getContext().getSharedPreferences("cinema",0).edit().putBoolean("autoNext",!autoEnabled()).apply();
            updateSwitch(auto,autoEnabled());
        },false);
        series(false);
        audio=button("Audio e sottotitoli","Audio e sottotitoli",actions::tracks,false);
        audio.setCompoundDrawablesWithIntrinsicBounds(new Icon(false,false),null,null,null);
        for(Button b:new Button[]{autoFullscreen,auto,audio}){
            // setSingleLine enables horizontal scrolling, so auto-size would
            // measure an unbounded line instead of the available button width.
            b.setMaxLines(1);b.setHorizontallyScrolling(false);b.setTypeface(Typeface.DEFAULT_BOLD);
            b.setCompoundDrawablePadding(dp(5));
            b.setAutoSizeTextTypeUniformWithConfiguration(9,14,1,android.util.TypedValue.COMPLEX_UNIT_SP);
            ((GradientDrawable)b.getBackground()).setStroke(dp(1),0x1fe5ccff);
            LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-2,dp(48));
            (b==audio?options:switches).addView(b,lp);
        }
        if(fullscreen!=null){
            fullscreenButton=button("⛶","Schermo intero",fullscreen,false);
            options.addView(fullscreenButton,dp(48),dp(48));
            enableVideoTaps(fullscreen);
        }
    }

    void episodeTitle(String title,String episode){
        boolean hasEpisode=episode!=null&&!episode.isEmpty();
        seriesName.setText(hasEpisode?title:"");
        seriesName.setVisibility(hasEpisode?VISIBLE:GONE);
        heading.setText(hasEpisode?episode:title);
    }

    @Override protected void onMeasure(int widthSpec,int heightSpec){
        // Keep the tap targets and the timeline apart on short landscape screens.
        int height=MeasureSpec.getSize(heightSpec),width=MeasureSpec.getSize(widthSpec);
        // Keep the switches adjacent. On a phone in portrait, put audio and
        // the manual fullscreen button below them rather than shrinking labels.
        boolean hasFull=fullscreenButton!=null;
        boolean stacked=hasFull&&width<dp(series?500:390);
        boolean inlineTime=width>=dp(560);
        int gap=dp(5), available=Math.max(0,width-2*dp(14));
        buttons.setOrientation(stacked?LinearLayout.VERTICAL:LinearLayout.HORIZONTAL);
        options.setPaddingRelative(!stacked&&(series||hasFull)?gap:0,stacked?gap:0,0,0);
        ((LinearLayout.LayoutParams)autoFullscreen.getLayoutParams()).rightMargin=series?gap:0;
        ((LinearLayout.LayoutParams)audio.getLayoutParams()).rightMargin=hasFull?gap:0;
        int manual=hasFull?dp(48)+gap:0;
        int fullWidth=0,nextWidth=0,audioWidth;
        if(stacked){
            int space=Math.max(0,available-(series?gap:0));
            fullWidth=series?Math.round(space*.56f):space;
            nextWidth=space-fullWidth;
            audioWidth=Math.max(0,available-manual);
        }else{
            int space=Math.max(0,available-manual-(inlineTime?dp(110):0)
                    -(hasFull?gap:0)-(series?gap:0));
            if(hasFull)fullWidth=Math.min(dp(164),Math.round(space*(series?.35f:.47f)));
            if(series)nextWidth=Math.min(dp(128),Math.round((space-fullWidth)*.40f));
            audioWidth=Math.min(dp(192),space-fullWidth-nextWidth);
        }
        autoFullscreen.getLayoutParams().width=fullWidth;
        auto.getLayoutParams().width=nextWidth;
        audio.getLayoutParams().width=audioWidth;
        int extra=stacked?dp(48)+gap:0;
        boolean portrait=height>=width;
        // On nearly square phones leave room for both the title and two rows of buttons.
        boolean compact=height-extra<dp(portrait&&stacked?360:316);
        boolean tiny=height-extra<dp(245);
        // In portrait centre the visible row, including +85 s. The spacer
        // keeps Play at the centre only in the wider landscape layout.
        balance.setVisibility(!portrait&&width>=dp(320)?VISIBLE:GONE);
        top.setVisibility(compact?GONE:VISIBLE);
        head.setVisibility(tiny?GONE:VISIBLE);
        heading.setTextSize(compact?17:22);
        compactFinish.setVisibility(inlineTime?VISIBLE:GONE);
        finish.setVisibility(inlineTime||compact?GONE:VISIBLE);
        LayoutParams pos=(LayoutParams)center.getLayoutParams();
        pos.gravity=tiny?Gravity.TOP|Gravity.CENTER_HORIZONTAL:Gravity.CENTER;
        pos.topMargin=tiny?Math.max(0,(height-extra-dp(156))/2):0;
        pos.bottomMargin=tiny||portrait?0:extra+(compact?dp(30):0);
        super.onMeasure(widthSpec,heightSpec);
        if(portrait&&!tiny){
            // Only lift the row if it would actually overlap the footer in a short window.
            int spaceBelow=(getMeasuredHeight()-center.getMeasuredHeight())/2;
            pos.bottomMargin=Math.max(0,foot.getMeasuredHeight()-spaceBelow);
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

    void fullscreenLabel(boolean expanded){
        this.expanded=expanded;
        fullscreenPending=false;
        fullscreenButton.setContentDescription(expanded?"Esci da schermo intero":"Schermo intero");
    }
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
    private void seek(double seconds){
        if(length>0){
            position=Math.max(0,Math.min(length,seconds));
            actions.seek(position);
        }
        schedule();
    }
    private void schedule(){removeCallbacks(hide);if(running && !dragging && chromeVisible() && !((android.view.accessibility.AccessibilityManager)getContext().getSystemService(android.content.Context.ACCESSIBILITY_SERVICE)).isTouchExplorationEnabled())postDelayed(hide,4800);}
    void showControls(boolean visible){chrome.setVisibility(visible?VISIBLE:GONE);schedule();}
    void update(double seconds,double duration,boolean active){
        if(active)onPlaybackStarted();
        length=Math.max(0,duration);position=seconds;
        if(!dragging){elapsed.setText(clock(seconds));bar.setProgress(length>0?(int)(seconds*10000/length):0);}
        total.setText(clock(length));bar.setEnabled(length>0);
        long end=length>0?(System.currentTimeMillis()+(long)(Math.max(0,length-seconds)*1000))/60000L:0;
        if(end!=finishMinute){
            finishMinute=end;
            finish.setText(end==0?"":"Fine alle "+hour.format(new java.util.Date(end*60000L)));
            compactFinish.setText(finish.getText());
        }
        if(running!=active){running=active;play.setText(active?"Ⅱ":"▶");play.setContentDescription(active?"Pausa":"Riproduci");showControls(true);}
    }
    @Override protected void onDetachedFromWindow(){removeCallbacks(hide);super.onDetachedFromWindow();}
}

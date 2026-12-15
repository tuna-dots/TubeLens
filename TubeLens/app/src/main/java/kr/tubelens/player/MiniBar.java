package kr.tubelens.player;

import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.*;
import android.widget.*;

// The live video is the original watch pane, clipped over this card's black
// viewport. The card itself owns all taps, including in the video rectangle.
@android.annotation.SuppressLint("ViewConstructor")
final class MiniBar extends FrameLayout {
    private final MainActivity host;
    private final ImageButton toggle,close;
    private final TextView title,channel;
    private final LinearLayout row;
    private final View viewport;
    private final Paint line=new Paint();
    private final GradientDrawable surface=new GradientDrawable();
    final Rect slot=new Rect();
    boolean floating;
    private float progress;
    private int lastW,lastH,lastNav;
    private int dp(int n){return host.dp(n);}

    MiniBar(MainActivity host){
        super(host);
        this.host=host;
        setClickable(true);setFocusable(true);
        setClipToOutline(true);setElevation(dp(5));setBackground(surface);
        viewport=new View(host);viewport.setBackgroundColor(Color.BLACK);
        viewport.setOutlineProvider(new ViewOutlineProvider(){
            @Override public void getOutline(View v,Outline o){o.setRoundRect(0,0,v.getWidth(),v.getHeight(),dp(7));}
        });
        viewport.setClipToOutline(true);
        addView(viewport);
        row=new LinearLayout(host);
        row.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout words=new LinearLayout(host);
        words.setOrientation(LinearLayout.VERTICAL);
        title=label(15,"sans-serif-medium");channel=label(12,"sans-serif");
        words.addView(title);words.addView(channel);
        row.addView(words,new LinearLayout.LayoutParams(0,-2,1));
        toggle=button();toggle.setOnClickListener(v->host.toggle());
        close=button();
        close.setImageResource(R.drawable.mini_close);
        close.setOnClickListener(v->host.closeVideo());
        addView(row);
        setVisibility(GONE);scheme(host.dark());
    }
    private TextView label(int sp,String family){
        TextView v=new TextView(host);v.setTextSize(sp);v.setSingleLine(true);
        v.setEllipsize(TextUtils.TruncateAt.END);v.setTypeface(Typeface.create(family,Typeface.NORMAL));
        v.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        return v;
    }
    private ImageButton button(){
        ImageButton b=new ImageButton(host);
        b.setPadding(dp(11),dp(11),dp(11),dp(11));b.setScaleType(ImageView.ScaleType.FIT_CENTER);
        TypedValue a=new TypedValue();
        host.getTheme().resolveAttribute(android.R.attr.selectableItemBackgroundBorderless,a,true);
        b.setBackgroundResource(a.resourceId);
        row.addView(b,new LinearLayout.LayoutParams(dp(48),dp(48)));
        return b;
    }
    void scheme(boolean dark){
        close.setContentDescription(host.getString(R.string.system_closeplayer));
        surface.setColor(dark?0xff1c1c1f:0xfffafafa);
        int fg=dark?Color.WHITE:0xff121215;
        title.setTextColor(fg);channel.setTextColor(dark?0xffbdbdc4:0xff56565d);
        toggle.setColorFilter(fg);close.setColorFilter(fg);
        lastW=0;
    }
    // The destination is computed before the next Android layout pass, so
    // animation frame zero never depends on the previous view's coordinates.
    void place(int w,int h,int nav){
        if(w<=0||h<=0||w==lastW&&h==lastH&&nav==lastNav)return;
        lastW=w;lastH=h;lastNav=nav;
        floating=getResources().getConfiguration().smallestScreenWidthDp>=600&&w>=dp(560)&&h-nav>=dp(340);
        int margin=floating?dp(14):0;
        int width=floating?Math.min(Math.min(dp(398),Math.max(dp(282),Math.round(w*.30f))),Math.round((h-nav-dp(100))*1.45f)):w;
        boolean large=getResources().getConfiguration().fontScale>1.25f;
        int controls=dp(floating?(large?64:54):(large?76:66));
        int frameW=floating?width:Math.max(dp(56),Math.min(dp(94),Math.round(w*.245f)));
        int frameH=Math.round(frameW*9f/16f);
        int height=controls+(floating?frameH:0);
        int bottom=nav+margin;
        int x=floating?0:dp(9),y=floating?0:(height-frameH)/2;
        // The tablet card belongs in the physical right corner. Within the
        // phone strip the thumbnail and labels follow the reading direction.
        boolean rtl=getLayoutDirection()==LAYOUT_DIRECTION_RTL;
        int left=w-width-margin+(rtl?width-frameW-x:x),top=h-height-bottom+y;
        slot.set(left,top,left+frameW,top+frameH);
        LayoutParams box=new LayoutParams(width,height,Gravity.BOTTOM|(rtl?Gravity.START:Gravity.END));
        box.rightMargin=margin;box.bottomMargin=bottom;
        setLayoutParams(box);
        LayoutParams video=new LayoutParams(frameW,frameH,Gravity.TOP|Gravity.START);
        video.setMarginStart(x);video.topMargin=y;viewport.setLayoutParams(video);
        viewport.setClipToOutline(!floating);
        surface.setCornerRadius(floating?dp(14):0);
        row.setLayoutParams(new LayoutParams(-1,controls,Gravity.BOTTOM));
        row.setPaddingRelative(floating?dp(14):x+frameW+dp(11),0,dp(5),dp(2));
        channel.setVisibility(large?GONE:VISIBLE);
        invalidateOutline();
    }
    void update(String name,String artist,boolean playing,long pos,long dur){
        String heading=name.isEmpty()?host.getString(R.string.system_video):name;
        if(!heading.contentEquals(title.getText()))title.setText(heading);
        String description=host.getString(R.string.dist_version,heading,host.getString(R.string.system_openplayer));
        if(!description.equals(getContentDescription()))setContentDescription(description);
        String byline=artist.isEmpty()?host.getString(R.string.system_openplayer):artist;
        if(!byline.contentEquals(channel.getText()))channel.setText(byline);
        String label=playing?host.getString(R.string.system_pause):host.getString(R.string.system_play);
        if(!label.equals(toggle.getContentDescription())){
            toggle.setContentDescription(label);
            toggle.setImageResource(playing?R.drawable.mini_pause:R.drawable.mini_play);
        }
        progress=dur>0?Math.max(0f,Math.min(1f,(float)pos/dur)):0;
        invalidate();
    }
    @Override public boolean performClick(){
        super.performClick();
        host.expand();
        return true;
    }
    @Override protected void dispatchDraw(Canvas c){
        super.dispatchDraw(c);
        int y=floating?slot.height()+dp(2):getHeight();
        line.setColor(host.dark()?0x39ffffff:0x22171719);
        c.drawRect(0,y-dp(2),getWidth(),y,line);
        line.setColor(0xfff3274b);
        c.drawRect(0,y-dp(2),getWidth()*progress,y,line);
    }
}

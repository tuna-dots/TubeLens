package kr.tubelens.player;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.widget.FrameLayout;
import android.widget.ProgressBar;

// An opaque sibling above Gecko's surface while the new watch document is
// being laid out. It uses no screenshots, remote thumbnails or account data.
@android.annotation.SuppressLint("ViewConstructor") // Created by BrowserPane for a live Activity only.
final class WatchPreview extends FrameLayout {
    private final MainActivity host;
    private final ProgressBar spinner;
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Rect frame=new Rect();
    private String target;
    private boolean contentPainted,controlsReady;
    private final Runnable timeout=this::reveal;
    WatchPreview(MainActivity host){
        super(host);
        this.host=host;
        setWillNotDraw(false);
        spinner=new ProgressBar(host);
        spinner.setIndeterminateTintList(android.content.res.ColorStateList.valueOf(0xffed2142));
        int size=host.dp(32);
        addView(spinner,new LayoutParams(size,size));
        setVisibility(GONE);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        setClickable(true);
    }
    void begin(String id){
        if(id==null){clear();return;}
        if(id.equals(target))return;
        clear();
        target=id;
        contentPainted=controlsReady=false;
        setClickable(true);
        setAlpha(1f);
        setVisibility(VISIBLE);
        invalidate();
        // A consent interstitial, unavailable video or missing extension must
        // never become trapped behind a player that cannot signal readiness.
        postDelayed(timeout,7500);
    }
    void contentPainted(){
        contentPainted=true;
        if(controlsReady)reveal();
    }
    void ready(String id,boolean framePresented){
        if(!id.equals(target))return;
        controlsReady=true;
        // A frame from the current player is sufficient on its own. The
        // document paint callback can lag behind video or be absent on SPA routes.
        if(framePresented||contentPainted)reveal();
        else postDelayed(timeout,550);
    }
    void pageFinished(){
        if(target!=null&&contentPainted)postDelayed(timeout,2400);
    }
    void clear(){
        target=null;
        removeCallbacks(timeout);
        animate().cancel();
        setVisibility(GONE);
    }
    private void reveal(){
        if(target==null)return;
        target=null;
        removeCallbacks(timeout);
        if(!isShown()){setVisibility(GONE);return;}
        setClickable(false);
        animate().alpha(0f).setDuration(85).withEndAction(()->setVisibility(GONE)).start();
    }
    @Override protected void onLayout(boolean changed,int left,int top,int right,int bottom){
        MiniMotion.bounds(host,right-left,bottom-top,frame);
        int size=spinner.getMeasuredWidth();
        int x=(frame.width()-size)/2,y=(frame.height()-size)/2;
        spinner.layout(x,y,x+size,y+size);
    }
    @Override protected void onDraw(Canvas canvas){
        super.onDraw(canvas);
        final int w=getWidth(),h=getHeight(),pad=host.dp(16);
        MiniMotion.bounds(host,w,h,frame);
        int videoW=frame.width(),videoH=frame.height(),side=w-videoW;
        canvas.drawColor(host.bg());
        paint.setColor(Color.BLACK);
        canvas.drawRect(0,0,videoW,videoH,paint);
        if(host.fullscreen)return;
        paint.setColor(host.dark()?0xff242426:0xffefeff1);
        int textLeft=Math.max(pad,(videoW-host.dp(740))/2+pad);
        int len=Math.max(0,videoW-2*textLeft);
        int y=videoH+pad;
        line(canvas,textLeft,y,len*.76f,host.dp(15));
        line(canvas,textLeft,y+host.dp(24),len*.47f,host.dp(13));
        int avatarY=y+host.dp(73);
        canvas.drawCircle(textLeft+pad,avatarY,pad,paint);
        line(canvas,textLeft+host.dp(44),avatarY-host.dp(6),len*.32f,host.dp(12));
        if(side>0){
            int x=videoW+pad,thumb=Math.round((side-pad*2)*.54f);
            int th=Math.round(thumb*9f/16f);
            for(int t=host.dp(64);t<h;t+=th+pad){
                line(canvas,x,t,thumb,th);
                line(canvas,x+thumb+pad,t+host.dp(6),side-thumb-pad*3,host.dp(12));
                line(canvas,x+thumb+pad,t+host.dp(29),(side-thumb-pad*3)*.65f,host.dp(10));
            }
        }
    }
    private void line(Canvas c,float x,float y,float w,float h){
        float r=host.dp(5);
        c.drawRoundRect(x,y,x+w,y+h,r,r,paint);
    }
}

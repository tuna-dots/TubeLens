package kr.tubelens.player;

import android.view.MotionEvent;
import android.view.VelocityTracker;
import android.view.ViewConfiguration;
import android.view.WindowInsets;
import android.widget.FrameLayout;

// Observe in the stationary parent, before Android maps the event into the
// scaled Gecko view or the moving card. A tap still goes to its original child.
@android.annotation.SuppressLint("ViewConstructor")
final class PlayerStack extends FrameLayout {
    private enum Mode { NONE, VIDEO, CARD, PULL, SCREEN, SLIDE, LIFT, DRAIN }
    private final MainActivity host;
    private final int slop,maxSpeed;
    private Mode mode=Mode.NONE;
    private float startX,startY;
    private VelocityTracker velocity;

    PlayerStack(MainActivity host){
        super(host);this.host=host;
        ViewConfiguration config=ViewConfiguration.get(host);
        slop=Math.max(host.dp(6),config.getScaledTouchSlop());
        maxSpeed=config.getScaledMaximumFlingVelocity();
        setMotionEventSplittingEnabled(false);
    }
    private void clear(){
        if(velocity!=null){velocity.recycle();velocity=null;}
        mode=Mode.NONE;
    }
    private void cancelChild(MotionEvent event){
        MotionEvent cancel=MotionEvent.obtain(event);
        cancel.setAction(MotionEvent.ACTION_CANCEL);
        try{super.dispatchTouchEvent(cancel);}finally{cancel.recycle();}
    }
    private boolean captured(){
        return mode==Mode.SCREEN||mode==Mode.PULL||mode==Mode.SLIDE||mode==Mode.LIFT;
    }
    // Both the Android drag and the web fallback must ignore the same first contact.
    static int systemEdge(MainActivity host,WindowInsets insets){
        int top=insets==null?0:insets.getInsetsIgnoringVisibility(
                WindowInsets.Type.statusBars()|WindowInsets.Type.displayCutout()).top;
        return Math.max(host.dp(48),top+host.dp(12));
    }
    boolean abort(){
        Mode current=mode;
        boolean owned=captured();
        clear();
        if(owned)mode=Mode.DRAIN;
        if(current==Mode.SCREEN)host.finishScreenDrag(0,0,true);
        if(current==Mode.PULL)host.finishPull(0,0,true);
        if(current==Mode.SLIDE)host.finishSlide(0,0,0,true);
        return owned;
    }
    @Override public boolean dispatchTouchEvent(MotionEvent e){
        int action=e.getActionMasked();
        boolean last=action==MotionEvent.ACTION_UP||action==MotionEvent.ACTION_CANCEL;
        if(action==MotionEvent.ACTION_DOWN){
            if(captured())abort();
            clear();
            startX=e.getX();startY=e.getY();
            if(host.leavingCard()){mode=Mode.DRAIN;return true;}
            if(host.cardAt(startX,startY))mode=Mode.CARD;
            else if((!host.fullscreen||startY>=systemEdge(host,getRootWindowInsets()))
                    &&host.videoAt(startX,startY))mode=Mode.VIDEO;
            if(mode!=Mode.NONE){
                velocity=VelocityTracker.obtain();
                velocity.addMovement(e);
            }
            return super.dispatchTouchEvent(e)||mode!=Mode.NONE;
        }
        if(mode==Mode.NONE)return super.dispatchTouchEvent(e);
        if(mode==Mode.DRAIN){
            if(last)clear();
            return true;
        }
        if(action==MotionEvent.ACTION_CANCEL||action==MotionEvent.ACTION_POINTER_DOWN||e.getPointerCount()!=1){
            if(captured()){abort();if(last)clear();return true;}
            if(mode==Mode.CARD&&!last){
                cancelChild(e);clear();mode=Mode.DRAIN;return true;
            }
            clear();
            return super.dispatchTouchEvent(e);
        }
        velocity.addMovement(e);
        float dx=e.getX()-startX,dy=e.getY()-startY;
        if(!captured()&&Math.max(Math.abs(dx),Math.abs(dy))>slop){
            if(mode==Mode.VIDEO){
                if(Math.abs(dy)<Math.abs(dx)*1.35f||dy<0&&host.fullscreen||!host.videoAt(startX,startY)){
                    clear();return super.dispatchTouchEvent(e);
                }
                cancelChild(e);
                if(dy<0||host.fullscreen){
                    mode=Mode.SCREEN;
                    host.beginScreenDrag();
                }else{
                    mode=Mode.PULL;
                    host.beginPull(startX,startY);
                }
            }else{
                cancelChild(e);
                mode=Math.abs(dx)>Math.abs(dy)*1.12f?Mode.SLIDE:Mode.LIFT;
            }
            getParent().requestDisallowInterceptTouchEvent(true);
        }
        if(!captured()){
            if(last)clear();
            return super.dispatchTouchEvent(e);
        }
        if(mode==Mode.SCREEN)host.screenDragBy(dy);
        else if(mode==Mode.PULL)host.pullBy(dy);
        else if(mode==Mode.SLIDE)host.slideBy(dx);
        if(last){
            velocity.computeCurrentVelocity(1000,maxSpeed);
            float vx=velocity.getXVelocity(),vy=velocity.getYVelocity();
            Mode done=mode;clear();
            if(done==Mode.SCREEN)host.finishScreenDrag(dy,vy,false);
            else if(done==Mode.PULL)host.finishPull(dy,vy,false);
            else if(done==Mode.SLIDE)host.finishSlide(dx,vx,vy,false);
            else if(-dy>=host.dp(38)&&Math.abs(dx)<-dy*.7f)host.expand();
        }
        return true;
    }
}

package kr.tubelens.player;

import android.animation.*;
import android.graphics.*;
import android.view.*;
import android.view.animation.PathInterpolator;

// Scale a single composited Gecko view. The browser keeps its normal viewport
// and media session, even if a transition reverses or the window rotates.
final class MiniMotion {
    private final MainActivity host;
    private final MiniBar bar;
    private final MotionRate rate;
    private final Choreographer frames=Choreographer.getInstance();
    private final Choreographer.FrameCallback frame=this::drawFrame;
    private final Rect source=new Rect(),clip=new Rect();
    private float fraction,radius;
    private float scale,targetX,targetY,travel,anchor=-1,offset,opacity=1,corner;
    private float input,displayed,pullOrigin;
    private long lastFrame,lastInput;
    private boolean following,departing,pendingFrame,zooming,exiting,webZoom;
    private final Rect normal=new Rect();
    private ValueAnimator animator,sideAnimation;
    private BrowserPane view;
    private boolean waitingForLayout,targetLandscape;
    private final Runnable rotationTimeout=this::finishRotation;
    private final View.OnLayoutChangeListener rotationLayout=(pane,l,t,r,b,ol,ot,or,ob)->{
        if(pane==view&&waitingForLayout&&hasShape(r-l,b-t,targetLandscape))finishRotation();
    };
    private final ViewOutlineProvider outline=new ViewOutlineProvider(){
        @Override public void getOutline(View v,Outline o){
            o.setRoundRect(clip,radius);
            o.setAlpha(0);
        }
    };
    MiniMotion(MainActivity host,MiniBar bar){
        this.host=host;this.bar=bar;rate=new MotionRate(host,bar);
    }

    // The same bounds are used for the initial preview and as a fallback
    // before watch.js reports its actual CSS dimensions.
    static void bounds(MainActivity host,int w,int h,Rect out){
        if(host.fullscreen){out.set(0,0,w,h);return;}
        normalBounds(host,w,h,out);
    }
    private static void normalBounds(MainActivity host,int w,int h,Rect out){
        boolean wide=host.getResources().getConfiguration().smallestScreenWidthDp>=600
            &&w>=host.dp(900)&&w>h&&h>=host.dp(300);
        int side=wide?Math.min(host.dp(510),Math.max(host.dp(360),Math.round(w*.34f))):0;
        int videoW=w-side;
        int videoH=Math.max(Math.min(host.dp(182),Math.round(h*.75f)),
            Math.min(Math.round(videoW*9f/16f),Math.round(h*(wide?.70f:.54f))));
        out.set(0,0,videoW,videoH);
    }
    boolean following(){return following||zooming;}
    boolean zooming(){return zooming;}
    boolean departing(){return departing;}
    boolean docked(){return fraction==1f&&animator==null&&sideAnimation==null&&!following;}
    private float density(){return host.getResources().getDisplayMetrics().density;}
    private static void stop(ValueAnimator a){
        if(a==null)return;
        a.removeAllListeners();a.removeAllUpdateListeners();a.cancel();
    }
    private void sample(float distance){
        rate.pulse(view);
        input=distance;
        lastInput=System.nanoTime();
        if(!pendingFrame){
            pendingFrame=true;
            frames.postFrameCallback(frame);
        }
    }
    private void drawFrame(long time){
        pendingFrame=false;
        float dt=lastFrame==0?12f:(time-lastFrame)/1_000_000f;
        lastFrame=time;
        float idle=Math.max(0,(System.nanoTime()-lastInput)/1_000_000f);
        float next=MiniKinetics.follow(displayed,input,dt,idle,density());
        if(next!=displayed)renderSample(next);
        if(next!=input){
            pendingFrame=true;
            frames.postFrameCallback(frame);
        }else lastFrame=0;
    }
    private void renderSample(float distance){
        displayed=distance;
        if(zooming){
            fraction=MiniKinetics.progress(distance,travel);
            renderZoom();
        }else if(following){
            fraction=MiniKinetics.progress(distance,travel);
            render();
        }else shift(distance,1);
    }
    private void stopFrames(boolean flush){
        if(pendingFrame){
            frames.removeFrameCallback(frame);
            pendingFrame=false;
            if(flush&&input!=displayed)renderSample(input);
        }
        lastFrame=0;
        input=displayed=0;
    }
    void cancel(){
        finishRotation();
        stopFrames(false);
        stop(animator);animator=null;
        stop(sideAnimation);sideAnimation=null;
        if(zooming)endZoom(false);
        following=departing=false;
        offset=0;opacity=1;anchor=-1;
        bar.setTranslationX(0);
        if(view!=null)view.setAlpha(1);
    }
    void release(){
        cancel();rate.release();view=null;fraction=0;bar.setAlpha(1);
    }
    private void attach(BrowserPane pane){
        view=pane;
        view.setPivotX(0);view.setPivotY(0);
        view.setOutlineProvider(outline);
        view.setTranslationZ(host.dp(7));
        view.blockContent(true);
    }
    private boolean geometry(){
        int w=view.getWidth(),h=view.getHeight();
        if(w==0||h==0||bar.slot.isEmpty())return false;
        bounds(host,w,h,source);
        view.videoBounds(source);
        if(source.isEmpty())return false;
        Rect dst=bar.slot;
        scale=Math.min(1f,Math.min(dst.width()/(float)source.width(),dst.height()/(float)source.height()));
        targetX=dst.exactCenterX()-source.exactCenterX()*scale;
        targetY=dst.exactCenterY()-source.exactCenterY()*scale;
        corner=host.dp(bar.floating?13:7);
        return true;
    }
    // A fullscreen drag shares the mini player's display clock. Only apply
    // compositor properties while held. Resizing Gecko or changing orientation
    // before release would cancel the pointer stream.
    void grabScreen(BrowserPane pane,int sourceW,int sourceH){
        cancel();attach(pane);
        zooming=true;exiting=host.fullscreen;fraction=0;
        // On tablets Gecko owns both the live transform and the final layout.
        // Never cover a playing video with a still while changing surfaces.
        webZoom=host.getResources().getConfiguration().smallestScreenWidthDp>=600;
        int w=view.getWidth(),h=view.getHeight();
        normalBounds(host,w,h,normal);
        if(!exiting)view.videoBounds(normal);
        if(exiting)source.set(0,0,w,h);else source.set(normal);
        float aspect=sourceW>0&&sourceH>0?sourceW/(float)sourceH:16f/9f;
        float ratio=MiniKinetics.screenRatio(w,h,normal.width(),normal.height(),aspect);
        scale=exiting?1f/ratio:ratio;
        targetX=(exiting?normal.exactCenterX():w*.5f)-source.exactCenterX()*scale;
        targetY=(exiting?normal.exactCenterY():h*.5f)-source.exactCenterY()*scale;
        // A handheld landscape window will usually rotate back to portrait.
        // Let the shrinking frame move down with the swipe until then.
        if(exiting&&w>h&&normal.width()==w){
            scale=Math.max(.66f,Math.min(.82f,scale));
            targetX=w*(1-scale)*.5f;targetY=h*(1-scale)*.82f;
        }
        travel=MiniKinetics.screenTravel(source.height(),density());
        host.screenBackdrop(true);
        view.send("drag",1);
        rate.pulse(view);
    }
    void screenDrag(float dy){
        if(zooming&&animator==null)sample(Math.min(travel,Math.max(0,exiting?dy:-dy)));
    }
    private void applyClip(int width,int height,float cornerRadius){
        if(view.getClipToOutline()&&clip.right==width&&clip.bottom==height&&radius==cornerRadius)return;
        clip.set(0,0,width,height);
        radius=cornerRadius;
        view.setClipToOutline(true);
        view.invalidateOutline();
    }
    private void renderZoom(){
        if(webZoom){view.screenFrame(exiting,fraction);return;}
        float t=fraction,s=1f+(scale-1f)*t;
        float crop=MiniKinetics.smooth(t*1.8f);
        int w=view.getWidth(),h=view.getHeight();
        applyClip(Math.round(w+(source.right-w)*crop),Math.round(h+(source.bottom-h)*crop),0);
        view.setScaleX(s);view.setScaleY(s);
        view.setTranslationX(targetX*t);view.setTranslationY(targetY*t);
    }
    void finishScreen(float dy,float vy,boolean cancelled,boolean button,Runnable commit){
        if(!zooming||animator!=null)return;
        stopFrames(true);
        float toward=exiting?vy:-vy;
        boolean change=button||(!cancelled&&MiniKinetics.switchScreen(exiting?dy:-dy,toward,travel,density()));
        float end=change?1:0,gap=Math.abs(fraction-end);
        Runnable finish=()->{
            // Only entry requests a specific orientation. On exit Android may
            // keep the current orientation indefinitely, even after a portrait start.
            if(change&&!exiting&&!webZoom&&host.visible&&!host.isInMultiWindowMode()&&!host.tools.pip
                    &&ValueAnimator.areAnimatorsEnabled()&&fraction==1f
                    &&hasShape(view.getWidth(),view.getHeight(),!host.landscapeVideo())){
                targetLandscape=host.landscapeVideo();
                waitingForLayout=true;
                zooming=false;
                fraction=0;
                view.addOnLayoutChangeListener(rotationLayout);
                // Only the final visual transform survives the gesture. Never
                // hold input or accessibility while the window manager decides.
                view.blockContent(false);
                view.send("drag",0);
                host.main.postDelayed(rotationTimeout,180);
            }else endZoom(change&&webZoom);
            if(change)commit.run();
        };
        if(gap==0||!host.visible||!ValueAnimator.areAnimatorsEnabled()){finish.run();return;}
        animator=ValueAnimator.ofFloat(fraction,end);
        animator.setDuration(MiniKinetics.settleMillis(gap,travel,change?toward:-toward,density()));
        animator.setInterpolator(new PathInterpolator(.22f,.04f,.16f,1f));
        animator.addUpdateListener(a->{fraction=(float)a.getAnimatedValue();rate.pulse(view);renderZoom();});
        animator.addListener(new AnimatorListenerAdapter(){
            @Override public void onAnimationEnd(Animator a){animator=null;finish.run();}
        });
        animator.start();
    }
    private static boolean hasShape(int w,int h,boolean landscape){
        return w>0&&h>0&&w!=h&&(w>h)==landscape;
    }
    boolean awaitingRotation(){return waitingForLayout;}
    void finishRotation(){
        if(!waitingForLayout)return;
        waitingForLayout=false;
        view.removeOnLayoutChangeListener(rotationLayout);
        host.main.removeCallbacks(rotationTimeout);
        // Configuration changes can arrive before this pane (and its Gecko
        // child) has changed size. Publish fullscreen and size together here.
        host.publishRotatedPane(view);
        endZoom(true);
        host.getWindow().getDecorView().requestApplyInsets();
    }
    private void endZoom(boolean handoff){
        zooming=webZoom=false;fraction=0;
        restoreView();
        if(!handoff)view.send("drag",0);
        host.screenBackdrop(false);
    }
    void abortScreen(){if(zooming)cancel();}
    void grab(BrowserPane pane,float x,float y){
        boolean reversing=animator!=null&&!zooming&&pane==view;
        float grip=reversing?anchor:x;
        cancel();attach(pane);
        following=true;anchor=grip;
        if(!reversing){fraction=0;bar.setAlpha(0);}
        geometry();
        rate.pulse(pane);
        travel=MiniKinetics.travel(y,targetY,scale,density());
        pullOrigin=displayed=input=fraction*travel;
    }
    void pull(float dy){
        if(following)sample(Math.max(0,Math.min(travel,pullOrigin+dy)));
    }
    boolean shouldDock(float dy,float speed){
        return MiniKinetics.shouldDock(dy,speed,travel,density());
    }
    void move(BrowserPane pane,boolean compact,boolean animate,Runnable done){
        move(pane,compact,animate,0f,done);
    }
    void move(BrowserPane pane,boolean compact,boolean animate,float speed,Runnable done){
        boolean direct=following;
        float grip=anchor;
        if(direct)stopFrames(true);
        cancel();
        if(direct)anchor=grip;
        attach(pane);
        float end=compact?1f:0f;
        if(!animate||!ValueAnimator.areAnimatorsEnabled()||fraction==end||bar.slot.isEmpty()||view.getWidth()==0){
            finish(end,done);return;
        }
        rate.pulse(pane);
        place();
        animator=ValueAnimator.ofFloat(fraction,end);
        float gap=Math.abs(end-fraction);
        int ms=direct?MiniKinetics.settleMillis(gap,travel,compact?speed:-speed,density()):
            Math.max(90,Math.round((compact?310:265)*gap));
        animator.setDuration(ms);
        animator.setInterpolator(new PathInterpolator(.22f,.04f,.16f,1f));
        animator.addUpdateListener(a->{fraction=(float)a.getAnimatedValue();rate.pulse(view);render();});
        animator.addListener(new AnimatorListenerAdapter(){
            @Override public void onAnimationEnd(Animator a){
                animator=null;finish(end,done);
            }
        });
        if(compact&&!direct){
            // A button press may need a frame to reattach the hidden feed.
            ValueAnimator pending=animator;
            view.postOnAnimation(()->{if(animator==pending)pending.start();});
        }else animator.start();
    }
    private void restoreView(){
        view.setScaleX(1);view.setScaleY(1);
        view.setTranslationX(0);view.setTranslationY(0);view.setTranslationZ(0);
        view.setClipToOutline(false);
        view.setOutlineProvider(ViewOutlineProvider.BACKGROUND);
        view.blockContent(false);
    }
    private void finish(float end,Runnable done){
        fraction=end;anchor=-1;
        if(end==0){
            restoreView();
            bar.setAlpha(0);
        }else place();
        done.run();
    }
    void place(){
        if(view==null||!geometry())return;
        render();
    }
    private void render(){
        if(fraction==0&&animator==null&&!following){
            bar.setAlpha(0);return;
        }
        int w=view.getWidth(),h=view.getHeight();
        float s=1+(scale-1)*fraction;
        float x=anchor<0?targetX*fraction:MiniKinetics.horizontal(fraction,targetX,anchor,scale);
        // Fold the metadata into the video edge. Keep the actual frame in
        // the same compositor throughout the gesture and settling animation.
        float crop=MiniKinetics.smooth(fraction*3.6f);
        applyClip(Math.round(w+(source.right-w)*crop),Math.round(h+(source.bottom-h)*crop),corner*fraction/s);
        view.setScaleX(s);view.setScaleY(s);
        view.setTranslationX(x+offset);view.setTranslationY(targetY*fraction);
        bar.setAlpha(MiniKinetics.smooth((fraction-.49f)/.47f)*opacity);
    }
    private void shift(float dx,float alpha){
        offset=dx;opacity=alpha;
        bar.setTranslationX(dx);bar.setAlpha(alpha);
        view.setTranslationX(targetX+dx);view.setAlpha(alpha);
    }
    void slide(float dx){
        if(docked())sample(dx);
    }
    void settleSide(int direction,float velocity,Runnable close){
        if(view==null||!docked())return;
        stopFrames(true);
        departing=direction!=0;
        float from=offset;
        float to=departing?MiniKinetics.offscreen(direction,view.getWidth(),bar.getLeft(),bar.getRight(),density()):0;
        if(!ValueAnimator.areAnimatorsEnabled()||Math.abs(to-from)<1){
            if(departing)close.run();else shift(0,1);
            return;
        }
        sideAnimation=ValueAnimator.ofFloat(0f,1f);
        sideAnimation.setDuration(departing?MiniKinetics.flightMillis(to-from,velocity,density()):185);
        sideAnimation.setInterpolator(departing?new PathInterpolator(.25f,.22f,.56f,.91f):new PathInterpolator(.18f,.75f,.2f,1f));
        sideAnimation.addUpdateListener(a->{
            float t=(float)a.getAnimatedValue();
            rate.pulse(view);
            shift(from+(to-from)*t,departing?1f-MiniKinetics.smooth((t-.55f)/.45f):1f);
        });
        sideAnimation.addListener(new AnimatorListenerAdapter(){
            @Override public void onAnimationEnd(Animator a){
                sideAnimation=null;
                if(departing)close.run();else shift(0,1);
            }
        });
        sideAnimation.start();
    }
}

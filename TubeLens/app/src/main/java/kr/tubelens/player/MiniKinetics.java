package kr.tubelens.player;

// Geometry in stack pixels. Speeds are measured in pixels per second.
// No dependency on a particular display density, refresh rate or screen size.
final class MiniKinetics {
    private MiniKinetics(){}
    static float clamp(float f){return Math.max(0f,Math.min(1f,f));}
    static float smooth(float f){
        f=clamp(f);
        return f*f*(3f-2f*f);
    }
    // If the finger started at local y, the transformed point is y*s + ty.
    // Solve for the fraction at which that point reaches the current finger.
    static float travel(float touchY,float finalTop,float scale,float density){
        return Math.max(64f*density,finalTop-touchY*(1f-scale));
    }
    static float progress(float dy,float travel){return clamp(dy/travel);}
    // A short time-based filter bridges sparse input across display frames.
    // Its lag never exceeds one dp, even when the finger changes direction.
    static float follow(float shown,float target,float dtMs,float idleMs,float density){
        float delta=target-shown;
        if(idleMs>=24||Math.abs(delta)<.06f)return target;
        float rest=(float)Math.exp(-Math.max(1f,dtMs)/11f);
        float cap=density*(1-clamp(idleMs/24f));
        return target-Math.copySign(Math.min(cap,Math.abs(delta)*rest),delta);
    }
    static float horizontal(float t,float finalX,float anchor,float scale){
        if(t<=0)return 0;
        if(t>=1)return finalX;
        // Initially shrink around the touch. Ease toward the corner later.
        float grip=anchor*(1f-scale);
        return t*(grip+(finalX-grip)*smooth(t));
    }
    // The desktop layout on a wide tablet and the phone's letterboxed video
    // have different margins. Fit the content once, preserving its aspect.
    static float screenRatio(float w,float h,float normalW,float normalH,float aspect){
        float full=Math.min(w,aspect*h),normal=Math.min(normalW,aspect*normalH);
        // A landscape video in a portrait window already fills its width.
        // Give it a gentle zoom until Android performs the rotation on release.
        return Math.max(1.18f,full/Math.max(1f,normal));
    }
    static float screenTravel(float height,float density){
        return Math.max(102*density,Math.min(270*density,height*.60f));
    }
    static boolean switchScreen(float dy,float speed,float travel,float density){
        if(dy<14*density||speed < -530*density)return false;
        return dy>=Math.min(80*density,travel*.40f)||speed>=680*density;
    }
    static boolean shouldDock(float dy,float vy,float travel,float density){
        if(dy<14f*density || vy < -530f*density)return false;
        float threshold=Math.max(46f*density,Math.min(92f*density,travel*.135f));
        return dy>=threshold || dy>=travel*.44f || vy>=680f*density;
    }
    static int dismissDirection(float dx,float vx,float vy,float width,float density){
        float distance=Math.abs(dx);
        if(distance<12f*density||width<=0)return 0;
        boolean fast=Math.abs(vx)>=680f*density&&Math.abs(vx)>Math.abs(vy)*1.12f;
        if(fast&&dx*vx<0)return 0;
        if(!fast&&distance<Math.min(width*.34f,144f*density))return 0;
        return dx<0?-1:1;
    }
    static float offscreen(int direction,float parentWidth,float left,float right,float density){
        // The tablet card is right-aligned, so a left flick must cover most
        // of the window, not just the width of the card.
        return direction<0?-right-20f*density:parentWidth-left+20f*density;
    }
    static int flightMillis(float distance,float vx,float density){
        float speed=Math.max(2150f*density,Math.abs(vx));
        return Math.round(Math.max(92f,Math.min(235f,1000f*Math.abs(distance)/speed)));
    }
    static int settleMillis(float delta,float travel,float toward,float density){
        float ms=265f*(float)Math.sqrt(clamp(delta));
        if(toward>=550f*density)ms=Math.min(ms,1300f*delta*travel/toward);
        return Math.round(Math.max(94f,ms));
    }
}

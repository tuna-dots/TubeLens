package kr.tubelens.player;

import android.animation.ObjectAnimator;
import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.SweepGradient;
import android.view.View;
import android.view.animation.LinearInterpolator;

/** A noninteractive activity light. Short requests finish before it appears. */
final class TranslationRing extends View {
    private final Paint arc=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final ObjectAnimator spin=ObjectAnimator.ofFloat(this,ROTATION,0f,360f);
    private boolean requested;
    private final Runnable reveal=()->{
        if(!requested||!isAttachedToWindow())return;
        setVisibility(VISIBLE);
        if(ValueAnimator.areAnimatorsEnabled())spin.start();
    };
    TranslationRing(Context context){
        super(context);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        setTranslationZ(10*getResources().getDisplayMetrics().density);
        setVisibility(INVISIBLE);
        arc.setStyle(Paint.Style.STROKE);
        spin.setDuration(950);
        spin.setInterpolator(new LinearInterpolator());
        spin.setRepeatCount(ValueAnimator.INFINITE);
    }
    void active(boolean on){
        if(requested==on)return;
        requested=on;
        if(on)postDelayed(reveal,120);
        else{
            removeCallbacks(reveal);
            spin.cancel();
            setVisibility(INVISIBLE);
        }
    }
    @Override protected void onSizeChanged(int w,int h,int oldW,int oldH){
        arc.setShader(new SweepGradient(w/2f,h/2f,
            new int[]{0x00ff316a,0x22ff316a,0xffff316a,0xffffb7d3,0xffffffff},
            new float[]{0f,.27f,.76f,.95f,1f}));
    }
    @Override protected void onDraw(Canvas canvas){
        float d=getWidth()/26f,x=getWidth()/2f,y=getHeight()/2f;
        arc.setAlpha(38);arc.setStrokeWidth(6*d);canvas.drawCircle(x,y,8*d,arc);
        arc.setAlpha(255);arc.setStrokeWidth(2*d);canvas.drawCircle(x,y,8*d,arc);
    }
    @Override protected void onDetachedFromWindow(){
        active(false);
        super.onDetachedFromWindow();
    }
}

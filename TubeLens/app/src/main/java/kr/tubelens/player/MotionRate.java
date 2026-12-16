package kr.tubelens.player;

import android.os.Build;
import android.os.SystemClock;
import android.view.Display;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;

// A temporary, window-local preference. Do not leave a high refresh rate
// requested for ordinary playback or for a stationary finger.
final class MotionRate {
    private final MainActivity host;
    private final MiniBar card;
    private BrowserPane pane;
    private float before,requested;
    private long last;
    private final Runnable idle=new Runnable(){
        @Override public void run(){
            long remaining=230-(SystemClock.uptimeMillis()-last);
            if(remaining>0)host.main.postDelayed(this,remaining);
            else release();
        }
    };
    MotionRate(MainActivity host,MiniBar bar){this.host=host;card=bar;}
    private void hint(float value){
        if(Build.VERSION.SDK_INT>=35){
            card.setRequestedFrameRate(value);
            pane.setRequestedFrameRate(value);
            pane.browser.setRequestedFrameRate(value);
        }
    }
    void pulse(BrowserPane view){
        last=SystemClock.uptimeMillis();
        if(pane==view)return;
        if(pane!=null)release();
        pane=view;
        // Android 15+ accepts per-view hints. Avoid two window relayouts
        // (request and restore) for every gesture on high-refresh displays.
        if(Build.VERSION.SDK_INT>=35){
            hint(View.REQUESTED_FRAME_RATE_CATEGORY_HIGH);
            host.main.postDelayed(idle,230);
            return;
        }
        Window window=host.getWindow();
        Display display=view.getDisplay();
        WindowManager.LayoutParams params=window.getAttributes();
        if(display!=null&&params.preferredDisplayModeId==0){
            Display.Mode current=display.getMode();
            float fastest=current.getRefreshRate();
            for(Display.Mode mode:display.getSupportedModes()){
                if(mode.getPhysicalWidth()==current.getPhysicalWidth()&&mode.getPhysicalHeight()==current.getPhysicalHeight())
                    fastest=Math.max(fastest,mode.getRefreshRate());
            }
            if(fastest>60.5f&&fastest>params.preferredRefreshRate){
                before=params.preferredRefreshRate;
                requested=fastest;
                params.preferredRefreshRate=fastest;
                window.setAttributes(params);
            }
        }
        host.main.postDelayed(idle,230);
    }
    void release(){
        if(pane==null)return;
        host.main.removeCallbacks(idle);
        if(Build.VERSION.SDK_INT>=35)hint(View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT);
        if(requested!=0){
            Window window=host.getWindow();
            WindowManager.LayoutParams params=window.getAttributes();
            if(params.preferredRefreshRate==requested){
                params.preferredRefreshRate=before;
                window.setAttributes(params);
            }
        }
        requested=0;pane=null;
    }
}

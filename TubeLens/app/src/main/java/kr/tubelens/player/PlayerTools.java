package kr.tubelens.player;

import android.app.AppOpsManager;
import android.app.PictureInPictureParams;
import android.content.pm.PackageManager;
import android.graphics.Rect;
import android.os.Build;
import android.os.SystemClock;
import android.util.Rational;
import org.json.JSONException;
import org.json.JSONObject;

// Lifetime follows the watching activity, including its foreground media service.
// Use elapsed time for the deadline. The active playback service already keeps
// the CPU awake, and the deadline is rechecked after returning from sleep.
final class PlayerTools {
    private final MainActivity host;
    private final boolean pipSupported;
    private boolean home;
    private long deadline;
    private final Runnable expire=this::checkTimer;
    private Boolean lastAuto;
    private Rational lastRatio;
    private final Rect lastRect=new Rect();
    boolean locked,zoomed,pip;

    PlayerTools(MainActivity host){
        this.host=host;
        pipSupported=host.getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE);
        home=host.app.prefs.number("pipHome",0)==1;
    }
    void init(JSONObject msg)throws JSONException{
        msg.put("sleepLeft",Math.max(0,deadline-SystemClock.elapsedRealtime()))
           .put("pipSupported",pipSupported).put("pipHome",home);
    }
    private void send(String op){
        BrowserPane pane=host.watchPane();
        if(pane!=null)pane.send(op,0);
    }
    void timer(int minutes){
        if(minutes!=0&&minutes!=5&&minutes!=10&&minutes!=15&&minutes!=30&&minutes!=45&&minutes!=60&&minutes!=90)return;
        deadline=minutes==0?0:SystemClock.elapsedRealtime()+minutes*60000L;
        checkTimer();
        send("playerTools");
    }
    void checkTimer(){
        host.main.removeCallbacks(expire);
        if(deadline==0)return;
        long remaining=deadline-SystemClock.elapsedRealtime();
        if(remaining>0){host.main.postDelayed(expire,remaining);return;}
        deadline=0;
        host.transport(false);
        send("playerTools");send("timerDone");
    }
    void resetTouch(){
        locked=zoomed=false;
    }
    void close(){
        resetTouch();deadline=0;
        host.main.removeCallbacks(expire);
        update();
    }
    private boolean allowed(){
        if(!pipSupported)return false;
        try{
            AppOpsManager ops=host.getSystemService(AppOpsManager.class);
            int mode=ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_PICTURE_IN_PICTURE,
                android.os.Process.myUid(),host.getPackageName());
            return mode==AppOpsManager.MODE_ALLOWED||mode==AppOpsManager.MODE_DEFAULT;
        }catch(RuntimeException e){return false;}
    }
    void setHome(boolean on){
        if(on&&!allowed()){send("pipUnavailable");return;}
        home=on;
        host.app.prefs.putNumber("pipHome",on?1:0);
        update();send("playerTools");
    }
    private PictureInPictureParams params(boolean auto,boolean force){
        BrowserPane p=host.watchPane();
        Rect rect=new Rect();
        if(p!=null&&!pip){
            if(host.fullscreen)rect.set(0,0,p.getWidth(),p.getHeight());
            else p.videoBounds(rect);
            if(!rect.isEmpty()){
                int[] xy=new int[2];p.getLocationInWindow(xy);rect.offset(xy[0],xy[1]);
            }
        }
        Rational ratio=host.videoRatio();
        if(!force&&lastAuto!=null&&lastAuto==auto&&ratio.equals(lastRatio)&&rect.equals(lastRect))return null;
        PictureInPictureParams.Builder b=new PictureInPictureParams.Builder().setAspectRatio(ratio);
        if(!rect.isEmpty())b.setSourceRectHint(rect);
        if(!force){lastRatio=ratio;lastRect.set(rect);}
        if(Build.VERSION.SDK_INT>=31)b.setAutoEnterEnabled(auto);
        return b.build();
    }
    void update(){
        if(!pipSupported||Build.VERSION.SDK_INT<31||pip||host.isFinishing()||host.isDestroyed())return;
        boolean auto=home&&host.canFloat()&&host.playing;
        if(!auto&&!Boolean.TRUE.equals(lastAuto))return;
        try{
            PictureInPictureParams next=params(auto,false);
            if(next==null)return;
            host.setPictureInPictureParams(next);
            lastAuto=auto;
        }catch(RuntimeException e){lastAuto=null;}
    }
    void leaving(){
        if(Build.VERSION.SDK_INT<31&&home&&host.playing&&host.canFloat())enter();
    }
    void enter(){
        if(pip||!host.canFloat())return;
        try{
            if(allowed()&&host.enterPictureInPictureMode(params(home&&host.playing,true)))return;
        }catch(RuntimeException ignored){}
        send("pipUnavailable");
    }
}

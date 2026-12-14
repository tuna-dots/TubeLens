import test from 'node:test';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

const jdk=name=>process.env.JAVA_HOME?join(process.env.JAVA_HOME,'bin',name):name;
test('native sleep deadline, cancellation, PiP permission and foreground playback gates',()=>{
  const dir=mkdtempSync(join(tmpdir(),'player-tools-'));
  const inputs=[fileURLToPath(new URL('../app/src/main/java/kr/tubelens/player/PlayerTools.java',import.meta.url))];
  function stub(pkg,name,body){
    const path=join(dir,name+'.java');
    writeFileSync(path,'package '+pkg+'; public class '+name+' '+body);
    inputs.push(path);
  }
  try{
    stub('android.os','SystemClock','{ public static long now; public static long elapsedRealtime(){return now;} }');
    stub('android.os','Build','{ public static class VERSION {public static int SDK_INT=31;} }');
    stub('android.os','Process','{ public static int myUid(){return 1;} }');
    stub('android.graphics','Rect','{ public boolean isEmpty(){return true;} public void offset(int x,int y){} public void set(int... a){} public void set(Rect r){} }');
    stub('android.util','Rational','{}');
    stub('android.content.pm','PackageManager','{ public static String FEATURE_PICTURE_IN_PICTURE="pip"; public boolean hasSystemFeature(String s){return true;} }');
    stub('android.app','AppOpsManager',`{
      public static String OPSTR_PICTURE_IN_PICTURE="pip"; public static int MODE_ALLOWED=0,MODE_DEFAULT=3;
      public int mode=1;
      public int unsafeCheckOpNoThrow(String s,int uid,String p){return mode;}
    }`);
    stub('android.app','PictureInPictureParams',`{
      public boolean auto;
      public static class Builder {
        PictureInPictureParams p=new PictureInPictureParams();
        public Builder setAspectRatio(android.util.Rational r){return this;}
        public void setAutoEnterEnabled(boolean on){p.auto=on;}
        public void setSourceRectHint(android.graphics.Rect r){}
        public PictureInPictureParams build(){return p;}
      }
    }`);
    stub('org.json','JSONObject','{ public long left; public JSONObject put(String key,Object value){if(key.equals("sleepLeft"))left=(Long)value;return this;} }');
    stub('org.json','JSONException','extends Exception {}');
    const main=join(dir,'Check.java');
    inputs.push(main);
    writeFileSync(main,`package kr.tubelens.player;
import android.app.*;
import android.os.*;
import org.json.JSONObject;
class BrowserPane {
  String last;
  void send(String op,long value){last=op;}
  int getWidth(){return 0;} int getHeight(){return 0;}
  void videoBounds(android.graphics.Rect r){} void getLocationInWindow(int[] xy){}
}
class MainActivity {
  MainActivity app=this,main=this,prefs=this;
  BrowserPane pane=new BrowserPane();
  AppOpsManager ops=new AppOpsManager();
  boolean fullscreen,playing,available,auto;
  int paused,entered,home;
  Runnable callback;
  long delay;
  android.content.pm.PackageManager getPackageManager(){return new android.content.pm.PackageManager();}
  String getPackageName(){return "fixture";}
  AppOpsManager getSystemService(Class<?> c){return ops;}
  int number(String k,int d){return home;}
  void putNumber(String k,int n){home=n;}
  boolean isFinishing(){return false;} boolean isDestroyed(){return false;}
  android.util.Rational videoRatio(){return new android.util.Rational();}
  boolean canFloat(){return available;}
  BrowserPane watchPane(){return pane;}
  void transport(boolean play){assert !play; paused++;}
  void removeCallbacks(Runnable r){if(callback==r)callback=null;}
  void postDelayed(Runnable r,long ms){assert callback==null;callback=r;delay=ms;}
  void setPictureInPictureParams(PictureInPictureParams p){auto=p.auto;}
  boolean enterPictureInPictureMode(PictureInPictureParams p){entered++;return true;}
}
public class Check {
  public static void main(String[] args)throws Exception{
    MainActivity h=new MainActivity();
    PlayerTools t=new PlayerTools(h);
    SystemClock.now=100;
    t.timer(5); assert h.delay==300000;
    SystemClock.now+=5000;
    t.timer(-1);t.checkTimer();assert h.delay==295000;
    JSONObject msg=new JSONObject();t.init(msg);assert msg.left==295000;
    t.timer(0);assert h.callback==null;
    t.timer(90);assert h.delay==5400000;
    t.timer(10);assert h.delay==600000;
    SystemClock.now+=600001;
    h.callback.run();t.checkTimer();assert h.paused==1&&h.callback==null&&h.pane.last.equals("timerDone");
    t.timer(5);t.close();assert h.callback==null;
    h.available=h.playing=true;
    t.update();assert !h.auto;
    t.setHome(true);t.enter();assert h.home==0&&h.entered==0&&h.pane.last.equals("pipUnavailable");
    h.ops.mode=0;t.setHome(true);assert h.auto;
    h.playing=false;t.update();assert !h.auto;
    h.playing=true;h.available=false;t.update();t.enter();assert !h.auto&&h.entered==0;
    Build.VERSION.SDK_INT=30;t.leaving();assert h.entered==0;
    h.available=true;t.leaving();assert h.entered==1;
    t.setHome(false);t.leaving();assert h.entered==1;
  }
}`);
    execFileSync(jdk('javac'),['-encoding','UTF-8','-d',dir,...inputs]);
    execFileSync(jdk('java'),['-ea','-cp',dir,'kr.tubelens.player.Check']);
  }finally{rmSync(dir,{recursive:true,force:true});}
});

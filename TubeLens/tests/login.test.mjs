import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';

test('login redirects, background verification and blank-page recovery',()=>{
  const scratch=mkdtempSync(join(tmpdir(),'tubelens-login-'));
  const src=fileURLToPath(new URL('../app/src/main/java/kr/tubelens/player/',import.meta.url));
  function run(tool,args){
    const name=tool+(process.platform==='win32'?'.exe':'');
    const bin=process.env.JAVA_HOME?join(process.env.JAVA_HOME,'bin',name):name;
    const result=spawnSync(bin,args,{cwd:scratch,encoding:'utf8',windowsHide:true,timeout:30000});
    assert.ifError(result.error);
    assert.equal(result.status,0,result.stdout+result.stderr);
  }
  try{
    writeFileSync(join(scratch,'LoginTest.java'),`
package kr.tubelens.player;
public class LoginTest implements LoginWatch.Ui {
  int delay,schedules;
  public void clear(){delay=0;}
  public void schedule(int ms){assert delay==0;delay=ms;schedules++;}
  public static void main(String[] args){
    String video=Routes.watch(Routes.parse("https://youtu.be/abcdefghijk?t=36&list=ab&index=4"));
    String feed="https://m.youtube.com/shorts/abcdefghijk?si=tracking&hl=ko#fragment";
    String canonical="https://www.youtube.com/shorts/abcdefghijk";
    for(String link:new String[]{canonical,feed,"https://youtu.be/abcdefghijk?si=test",video}){
      assert canonical.equals(Routes.shortsShareUrl(feed,Routes.sharedVideoId(link,null)));
      assert canonical.equals(Routes.shortsShareUrl(feed,Routes.sharedVideoId(null,"See "+link)));
    }
    assert Routes.shortsShareUrl(feed,Routes.sharedVideoId("https://example.com/",canonical))==null;
    assert Routes.shortsShareUrl(feed,Routes.sharedVideoId(null,null))==null;
    assert Routes.shortsShareUrl(feed,"ABCDEFGHIJK")==null;
    assert Routes.shortsShareUrl(feed,"abcdefghijk?si=extra")==null;
    for(String invalid:new String[]{video,Routes.LOGIN,Routes.HOME,"https://m.youtube.com/shorts/abc",
        "https://m.youtube.com.evil.invalid/shorts/abcdefghijk","https://m.youtube.com/watch?v=abcdefghijk",
        "https://m.youtube.com/shorts/abcdefghijk/extra","https://youtu.be/abcdefghijk"})
      assert Routes.shortsShareUrl(invalid,"abcdefghijk")==null;
    assert Routes.displayUrl(video,"en").equals("https://www.youtube.com/watch?v=abcdefghijk&hl=en&gl=KR&t=36s&list=ab&index=4");
    assert Routes.displayUrl(Routes.HOME,"zh-Hant").contains("hl=zh-TW");
    assert Routes.displayUrl(Routes.HOME,"zh-Hans").contains("hl=zh-CN");
    assert Routes.displayUrl(Routes.LOGIN,"en").equals(Routes.LOGIN);
    assert Routes.displayUrl(video+"&sig=123","en").equals(video+"&sig=123");
    assert Routes.displayUrl(video,"en&bad").equals(video);
    for(String path:new String[]{"signin","signin_redirect","login","logout","accounts","accounts/SetSID","consent/save"}){
      for(String host:new String[]{"m.youtube.com","www.youtube.com","youtube.com"}){
        var u=Routes.parse("https://"+host+"/"+path+"?next=/watch");
        assert Routes.loginDocument(u) && Routes.mobile(u)==null;
      }
    }
    for(String bad:new String[]{"http://accounts.google.com","https://accounts.google.com.evil.invalid",
        "https://accounts.google.com:8443","https://evil.invalid@accounts.google.com",
        "https://youtu.be/login","https://m.youtube.com/watch?next=/signin"})
      assert !Routes.loginDocument(Routes.parse(bad));
    String tail="?continue="+"x".repeat(10000);
    for(String host:new String[]{"www.google.com","www.google.co.kr"}){
      for(String path:new String[]{"SetSID","CheckCookie"}){
        String redirect="https://"+host+"/accounts/"+path+tail;
        assert Routes.parse(redirect)==null;
        var approved=Routes.navigation(redirect);
        assert Routes.loginDocument(approved)&&approved.toString().equals(redirect);
        assert !Routes.youtube(approved) && Routes.mobile(approved)==null;
      }
      for(String path:new String[]{"/accounts/SetSID/extra","/accounts/%53etSID","/accounts/../url","/url"}){
        assert !Routes.loginDocument(Routes.navigation("https://"+host+path));
      }
    }
    assert Routes.navigation("https://www.youtube.com/watch"+tail)==null;
    assert Routes.navigation("https://accounts.google.com/challenge?"+"a".repeat(66000))==null;
    for(String url:new String[]{"https://www.google.co.kr.evil.invalid/accounts/SetSID","https://www.google.com:8000/accounts/SetSID","https://bad@www.google.com/accounts/SetSID","intent://unknown","http://www.google.com/accounts/SetSID","https://www.google.com/path?value=example","https://example.org/"}){
      assert !Routes.loginDocument(Routes.navigation(url));
      assert Routes.deniedRedirect(url).matches("R0[1-9]");
    }
    LoginTest ui=new LoginTest();
    LoginWatch flow=new LoginWatch(ui);
    flow.foreground(true);
    for(String url:new String[]{Routes.LOGIN,"https://accounts.google.com/challenge",
         "https://accounts.youtube.com/accounts/SetSID","https://www.youtube.com/signin"}){
      flow.start(Routes.loginDocument(Routes.parse(url)));
      assert flow.active() && ui.delay==15000;
      flow.stopped(false);
      assert ui.delay==5000;
      flow.foreground(false);
      assert ui.delay==0 && !flow.canOfferRetry();
      flow.stopped(true);
      assert ui.delay==0;
      flow.foreground(true);
      assert ui.delay==15000;
      flow.painted();
      flow.stopped(false);
      flow.foreground(false);
      flow.foreground(true);
      assert flow.active() && ui.delay==0 && !flow.canOfferRetry();
    }
    flow.start(true);
    flow.stopped(false);
    flow.start(Routes.loginDocument(Routes.parse(Routes.HOME)));
    flow.stopped(false);
    assert !flow.active() && !flow.canOfferRetry() && ui.delay==0;
    flow.unknownFailure();
    assert !flow.canOfferRetry() && ui.delay==0;

    // Approval can move the app into the background after the challenge painted.
    flow.start(true);
    flow.painted();
    flow.foreground(false);
    flow.unknownFailure();
    assert flow.active() && !flow.canOfferRetry() && ui.delay==0;
    flow.foreground(true);
    assert flow.canOfferRetry() && ui.delay==5000;
    int scheduled=ui.schedules;
    flow.unknownFailure();
    flow.stopped(true);
    flow.painted();
    assert ui.schedules==scheduled && ui.delay==5000;
    // A new redirect supersedes the prior failure and eventually reaches Home.
    flow.start(Routes.loginDocument(Routes.parse("https://accounts.youtube.com/accounts/SetSID")));
    assert ui.delay==15000;
    flow.start(Routes.loginDocument(Routes.parse(Routes.HOME)));
    assert !flow.canOfferRetry() && ui.delay==0;

    // Keeping the current page must dismiss this hint, including duplicate errors.
    flow.start(true);
    flow.painted();
    flow.unknownFailure();
    assert ui.delay==5000;
    flow.dismissRetry();
    flow.unknownFailure();
    assert flow.active() && !flow.canOfferRetry() && ui.delay==0;
    // Explicit retry opens the fixed public start page as a fresh navigation.
    flow.start(Routes.loginDocument(Routes.parse(Routes.LOGIN)));
    assert flow.active() && ui.delay==15000;
    // Cancel both before and after an interrupted challenge. A stale error
    // on the feed must never arm a retry, even after a background transition.
    for(int i=0;i<100;i++){
      flow.start(true);
      flow.stopped(false);
      if(i%2==0)flow.unknownFailure();
      flow.foreground(false);
      flow.start(false);
      flow.unknownFailure();
      flow.foreground(true);
      assert !flow.active() && ui.delay==0 && !flow.canOfferRetry();
      flow.start(true);
      assert ui.delay==15000;
      flow.painted();
      assert flow.active() && ui.delay==0 && !flow.canOfferRetry();
    }
  }
}`);
    run('javac',['--release','17','-encoding','UTF-8','-d','.',join(src,'Routes.java'),join(src,'LoginWatch.java'),'LoginTest.java']);
    run('java',['-ea','-cp','.','kr.tubelens.player.LoginTest']);
  }finally{rmSync(scratch,{recursive:true,force:true});}
});

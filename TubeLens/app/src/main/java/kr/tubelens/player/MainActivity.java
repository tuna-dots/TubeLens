package kr.tubelens.player;

import android.app.*;
import android.content.*;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.content.res.Resources;
import android.graphics.Color;
import android.graphics.Bitmap;
import android.os.*;
import android.util.Log;
import android.view.*;
import android.view.inputmethod.InputMethodManager;
import android.widget.*;
import org.json.JSONObject;
import org.mozilla.geckoview.*;
import java.net.URI;

public final class MainActivity extends Activity {
    static GeckoRuntime engine;
    WebExtension extension;
    final Handler main=new Handler(Looper.getMainLooper());
    private LinearLayout root;
    private PlayerStack stack;
    private BrowserPane feed,player;
    private MiniBar mini;
    private TranslationRing ring;
    private final Runnable translationActivity=this::syncRing;
    void syncRing(){
        if(ring==null)return;
        BrowserPane pane=player!=null&&!minimized?player:feed;
        boolean comments=pane!=null&&pane.hasPendingComments();
        ring.active(visible&&!closing&&settings==null&&!immersive()&&(comments||app.translator.isTranslating()));
    }
    private MiniMotion motion;
    private boolean minimized,closing,overlay,feedFull;
    volatile boolean visible;
    boolean fullscreen,playing,ad,mediaReady;
    // Gecko can signal play before metadata arrives. Keep transport intent
    // (focus, wake locks and pause controls) separate from clock progress.
    boolean buffering=true;
    LensApplication app;
    PlaybackQuality quality;
    private AppSettings settings;
    private final AppLanguage.LegacyResources languageResources=new AppLanguage.LegacyResources();
    private String uiLanguage;
    String uiLanguage(){return uiLanguage;}
    private String announced="";
    private boolean openPreferences;
    private final Runnable observe=this::sync;
    long duration,position;
    float rate=1;
    String title="",artist="";
    Bitmap cover;
    private int restoreOrientation=ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;
    private Boolean screenRequest;
    private boolean pageOwnsFullscreen;
    private int screenRevision;
    boolean landscapeVideo(){return sourceHeight<=sourceWidth;}
    void finishPendingRotation(){motion.finishRotation();}
    void publishRotatedPane(BrowserPane pane){
        if(closing||pane!=player)return;
        pane.send("full",fullscreen||tools.pip?1:0);
        pane.send("resize",0);
    }
    private int sourceWidth,sourceHeight;
    private URI pending;
    private long lastPrint;
    private final Runnable poll=new Runnable(){
        @Override public void run(){
            if(closing||player==null)return;
            player.send("sample",0);
            if(BuildConfig.DEBUG){
                KeyguardManager kg=getSystemService(KeyguardManager.class);
                trace("device screen="+getSystemService(PowerManager.class).isInteractive()+" keyguard="+kg.isKeyguardLocked()+
                    " audio="+getSystemService(android.media.AudioManager.class).isMusicActive()+" playing="+playing+
                    " mini="+minimized+" pos="+position+" duration="+duration+" ad="+ad);
            }
            if(playing || visible || BuildConfig.DEBUG)main.postDelayed(this,BuildConfig.DEBUG?2600:9000);
        }
    };
    static void trace(String s){if(BuildConfig.DEBUG)Log.i("LensTest",SystemClock.elapsedRealtime()+" "+s);}
    int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    boolean dark(){return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES;}
    int bg(){return dark()?0xff0f0f0f:0xffffffff;}
    PlayerTools tools;
    BrowserPane watchPane(){return player;}
    boolean canFloat(){
        return !closing&&visible&&!minimized&&player!=null&&settings==null&&!overlay&&!ad&&mediaReady
            &&!motion.following()&&!motion.departing()&&!motion.zooming()&&player.getVisibility()==View.VISIBLE
            &&Routes.id(Routes.parse(player.address),false)!=null;
    }
    android.util.Rational videoRatio(){
        if(sourceWidth<=0||sourceHeight<=0)return new android.util.Rational(16,9);
        double ratio=Math.max(.42,Math.min(2.38,sourceWidth/(double)sourceHeight));
        return new android.util.Rational((int)Math.round(ratio*1000),1000);
    }
    private boolean immersive(){return fullscreen||feedFull||tools!=null&&tools.pip;}
    @Override public Resources getResources(){
        Resources original=super.getResources();
        return languageResources==null||app==null?original:languageResources.get(getBaseContext(),app.prefs,original);
    }
    @Override public void onCreate(Bundle state){
        app=(LensApplication)getApplication();
        super.onCreate(state);
        uiLanguage=app.prefs.uiLanguage();
        tools=new PlayerTools(this);
        app.observer=observe;
        quality=new PlaybackQuality(this,this::qualityChanged);
        getWindow().setDecorFitsSystemWindows(false);
        WindowManager.LayoutParams params=getWindow().getAttributes();
        params.layoutInDisplayCutoutMode=WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
        getWindow().setAttributes(params);
        root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);
        root.setLayoutDirection(getResources().getConfiguration().getLayoutDirection());
        root.setOnApplyWindowInsetsListener((v,wi)->{
            // Do not resize a portrait surface for a landscape inset change
            // just before Android sends the actual rotated window size.
            if(motion!=null&&motion.awaitingRotation())return wi;
            android.graphics.Insets x=wi.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
            if(immersive())v.setPadding(0,0,0,wi.getInsets(WindowInsets.Type.ime()).bottom);
            else v.setPadding(x.left,x.top,x.right,x.bottom);
            return wi;
        });
        stack=new PlayerStack(this);
        root.addView(stack,new LinearLayout.LayoutParams(-1,0,1));
        mini=new MiniBar(this);stack.addView(mini,new FrameLayout.LayoutParams(-1,-2));
        ring=new TranslationRing(this);
        FrameLayout.LayoutParams corner=new FrameLayout.LayoutParams(dp(26),dp(26),Gravity.BOTTOM|Gravity.RIGHT);
        corner.rightMargin=corner.bottomMargin=dp(12);
        stack.addView(ring,corner);
        app.translator.activityObserver=translationActivity;
        motion=new MiniMotion(this,mini);
        stack.addOnLayoutChangeListener((v,l,t,r,b,oldL,oldT,oldR,oldB)->{
            if(r-l!=oldR-oldL||b-t!=oldB-oldT)stack.post(this::refreshDock);
        });
        setContentView(root);bars();
        ImageView logo=new ImageView(this);logo.setImageResource(R.drawable.mark);logo.setContentDescription(getString(R.string.app_name));
        stack.addView(logo,new FrameLayout.LayoutParams(dp(68),dp(68),Gravity.CENTER));
        if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
            android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,this::back);
        intent(getIntent());
        if(engine==null)engine=GeckoRuntime.create(this,new GeckoRuntimeSettings.Builder()
            .remoteDebuggingEnabled(false).debugLogging(false).consoleOutput(false)
            // The content script scales typography, while the CSS viewport stays in device dp.
            .automaticFontSizeAdjustment(false).locales(new String[]{uiLanguage}).build());
        else engine.getSettings().setLocales(new String[]{uiLanguage});
        engine.getWebExtensionController().ensureBuiltIn("resource://android/assets/mobile/","mobile@tubelens.local").accept(ext->{
            if(closing)return;
            extension=ext;
            stack.removeView(logo);
            // A direct link needs only its destination. Starting a second
            // Gecko document here competes with the first video decode.
            if(pending!=null){route(pending);pending=null;}
            if(player==null&&feed==null)ensureFeed().load(Routes.HOME);
            if(openPreferences)openSettings();
        },problem->{
            if(closing)return;
            trace("extension error "+problem.getClass().getSimpleName());
            new AlertDialog.Builder(this).setTitle(R.string.app_name).setMessage(R.string.system_load)
              .setPositiveButton(R.string.lens_close,(d,k)->finish()).setOnCancelListener(d->finish()).show();
        });
    }
    // Only an unused, empty session can be handed to the next player.
    // No URL, media, messaging port or video history is loaded speculatively.
    private GeckoSession spare;
    private final Runnable prepareBlank=this::openBlank;
    private final Runnable expireBlank=this::discardBlank;
    void preparePlayer(){
        if(!visible||closing||player!=null||feed==null||spare!=null)return;
        main.removeCallbacks(prepareBlank);
        main.postDelayed(prepareBlank,450);
    }
    private void openBlank(){
        if(!visible||closing||player!=null||feed==null||spare!=null||feedFull||settings!=null)return;
        ActivityManager manager=getSystemService(ActivityManager.class);
        if(manager==null||manager.isLowRamDevice())return;
        ActivityManager.MemoryInfo info=new ActivityManager.MemoryInfo();
        manager.getMemoryInfo(info);
        if(info.lowMemory||info.availMem<info.threshold+160L*1024*1024)return;
        GeckoSession empty=BrowserPane.newSession(true);
        empty.setContentDelegate(new GeckoSession.ContentDelegate(){
            @Override public void onCrash(GeckoSession s){if(spare==s)discardBlank();}
            @Override public void onKill(GeckoSession s){if(spare==s)discardBlank();}
        });
        spare=empty;
        try{
            empty.open(engine);
            main.postDelayed(expireBlank,45000);
        }catch(IllegalStateException unavailable){discardBlank();}
    }
    private GeckoSession dropReservation(){
        main.removeCallbacks(prepareBlank);
        main.removeCallbacks(expireBlank);
        GeckoSession session=spare;
        spare=null;
        return session;
    }
    GeckoSession takePlayerSession(){
        GeckoSession session=dropReservation();
        return session!=null&&session.isOpen()?session:BrowserPane.newSession(true);
    }
    private void discardBlank(){
        GeckoSession session=dropReservation();
        if(session!=null&&session.isOpen())session.close();
    }
    @Override public void onTrimMemory(int level){
        super.onTrimMemory(level);
        discardBlank();
    }
    private BrowserPane ensureFeed(){
        if(feed==null){
            feed=new BrowserPane(this,false);
            stack.addView(feed,0,new FrameLayout.LayoutParams(-1,-1));
        }
        return feed;
    }
    @Override public void onNewIntent(Intent i){super.onNewIntent(i);setIntent(i);intent(i);}
    private void intent(Intent i){
        if(i==null)return;
        if(Intent.ACTION_VIEW.equals(i.getAction())&&("tubelens-community://login-return".equals(i.getDataString())||
             "tubelens-community://login-return/".equals(i.getDataString()))){
            if(extension==null)openPreferences=true;else openSettings();
            return;
        }
        if("kr.tubelens.community.EXPAND".equals(i.getAction())){expand();return;}
        URI uri=null;
        if(Intent.ACTION_SEND.equals(i.getAction())){
            CharSequence input=i.getCharSequenceExtra(Intent.EXTRA_TEXT);
            if(input!=null)uri=Routes.shared(input.toString());
        }else if(Intent.ACTION_VIEW.equals(i.getAction()))uri=Routes.parse(i.getDataString());
        else return;
        if(Routes.id(uri,true)==null){
            Toast.makeText(this,getString(R.string.system_missing),Toast.LENGTH_SHORT).show();return;
        }
        if(extension==null)pending=uri;else route(uri);
    }
    void route(URI uri){route(uri,false);}
    private void route(URI uri,boolean keepFull){
        if(closing || extension==null || !Routes.youtube(uri))return;
        abortScreenMotion();
        if(motion.departing())closeVideo();
        String video=Routes.watch(uri);
        if(video==null){
            String url=Routes.mobile(uri);
            if(url==null)return;
            ensureFeed();
            if(player!=null)minimize();
            if(uri.getRawPath().startsWith("/shorts"))pauseForShorts();
            feed.load(url);return;
        }
        String prev=player==null?null:Routes.id(Routes.parse(player.address),false);
        if(prev!=null&&prev.equals(Routes.id(uri,false))&&!video.contains("&t=")){
            expand();return;
        }
        if(fullscreen){
            if(!keepFull)fullscreen(false);
            else{
                // The Activity keeps fullscreen after Gecko leaves this document.
                pageOwnsFullscreen=false;
                if(player.contentFullscreen)player.web.exitFullScreen();
            }
        }
        if(feedFull){feed.web.exitFullScreen();feedFull=false;bars();}
        InputMethodManager imm=getSystemService(InputMethodManager.class);
        imm.hideSoftInputFromWindow(root.getWindowToken(),0);
        if(player==null){
            player=new BrowserPane(this,true);
            stack.addView(player,new FrameLayout.LayoutParams(-1,-1));
        }else{
            player.send("pause",0);
        }
        cover=null;
        title="";artist="";duration=0;position=0;rate=1;ad=false;playing=false;mediaReady=false;buffering=true;
        // Keep the last orientation until the next video's dimensions arrive.
        if(!fullscreen){sourceWidth=0;sourceHeight=0;}
        overlay=false;
        player.load(video);
        expand(false);
        PlayerService.connect(this);
        startPoll();
    }
    private void startPoll(){
        main.removeCallbacks(poll);
        if(player!=null)main.postDelayed(poll,1400);
    }
    boolean minimized(){return minimized;}
    boolean inlineVideo(){return minimized&&mini.getVisibility()==View.VISIBLE;}
    boolean leavingCard(){return motion!=null&&motion.departing();}
    boolean expandingCard(){return !minimized&&player!=null&&mini.getVisibility()==View.VISIBLE;}
    boolean dockingCard(){return inlineVideo()&&!motion.docked();}
    boolean cardTarget(float x,float y){return inlineVideo()&&mini.slot.contains((int)x,(int)y);}
    boolean cardAt(float x,float y){
        return !closing&&inlineVideo()&&motion.docked()&&x>=mini.getX()&&x<mini.getX()+mini.getWidth()
                &&y>=mini.getY()&&y<mini.getY()+mini.getHeight();
    }
    boolean videoAt(float x,float y){
        if(tools.locked||tools.zoomed||tools.pip)return false;
        return !closing&&visible&&!minimized&&!feedFull&&settings==null&&!ad&&player!=null
                &&(!fullscreen||!overlay)&&player.canGrab(x,y);
    }
    void screenBackdrop(boolean on){stack.setBackgroundColor(on?Color.BLACK:Color.TRANSPARENT);}
    private void abortScreenMotion(){
        screenRequest=null;
        stack.abort();
        motion.abortScreen();
    }
    void beginScreenDrag(){
        screenRequest=null;
        motion.grabScreen(player,sourceWidth,sourceHeight);
    }
    void screenDragBy(float dy){motion.screenDrag(dy);}
    void finishScreenDrag(float dy,float vy,boolean cancelled){
        boolean destination=!fullscreen;
        motion.finishScreen(dy,vy,cancelled,false,()->fullscreen(destination));
    }
    private void requestScreen(boolean on){
        if(closing||player==null||minimized)return;
        if(motion.awaitingRotation()){
            // Back can arrive after the gesture commits but before the new
            // layout. Supersede it without publishing the stale entry first.
            if(on!=fullscreen)fullscreen(on);
            return;
        }
        if(motion.zooming()){
            if(screenRequest!=null&&screenRequest==on)return;
            abortScreenMotion();
        }
        if(fullscreen==on||motion.following())return;
        if(!visible||player.getWidth()==0||player.getHeight()==0||player.contentFullscreen){
            fullscreen(on);return;
        }
        beginScreenDrag();
        screenRequest=on;
        motion.finishScreen(0,0,false,true,()->fullscreen(on));
    }
    // Tablets benefit from keeping the feed surface around for rapid reversals.
    // Retire it immediately on phones to avoid composing two surfaces at 120 Hz.
    private final Runnable retireFeed=()->{
        if(feed!=null&&player!=null&&!minimized&&!expandingCard())feed.setVisibility(View.GONE);
    };
    private void revealFeed(){
        main.removeCallbacks(retireFeed);
        if(feed==null)ensureFeed().load(Routes.HOME);
        feed.blockContent(false);
        feed.setVisibility(View.VISIBLE);
        feed.send("show",1);
    }
    private void hideFeed(boolean reversing){
        if(feed==null)return;
        main.removeCallbacks(retireFeed);
        if(reversing&&visible&&getResources().getConfiguration().smallestScreenWidthDp>=600){
            feed.blockContent(true);
            main.postDelayed(retireFeed,1400);
        }else feed.setVisibility(View.GONE);
    }
    void beginPull(float x,float y){
        if(!expandingCard())revealFeed();
        mini.place(stack.getWidth(),stack.getHeight(),feed.navigationInset());
        mini.update(title,artist,playing,position,duration);
        mini.setVisibility(View.VISIBLE);
        motion.grab(player,x,y);
        player.send("drag",1);
        trace("mini pull start");
    }
    void pullBy(float dy){motion.pull(dy);}
    void finishPull(float dy,float vy,boolean cancelled){
        if(player==null||!motion.following())return;
        if(!cancelled&&motion.shouldDock(dy,vy)){
            minimize(vy);
            return;
        }
        // Keep the reader, pause state and playhead exactly as they were.
        motion.move(player,false,visible,vy,()->{
            if(closing||minimized||player==null)return;
            mini.setVisibility(View.INVISIBLE);
            if(feed!=null){feed.send("silence",0);hideFeed(true);}
            player.send("drag",0);
        });
        trace("mini pull return");
    }
    void slideBy(float dx){motion.slide(dx);}
    void finishSlide(float dx,float vx,float vy,boolean cancelled){
        if(!inlineVideo())return;
        int direction=cancelled?0:MiniKinetics.dismissDirection(dx,vx,vy,mini.getWidth(),getResources().getDisplayMetrics().density);
        trace("mini swipe direction="+direction);
        motion.settleSide(direction,vx,this::closeVideo);
    }
    void expand(){expand(true);}
    private void expand(boolean animate){
        if(closing||player==null)return;
        boolean transformed=minimized||expandingCard()||motion.following();
        boolean grow=animate&&inlineVideo();
        // Keep the bottom space in the covered feed while the same video
        // is open. Removing and adding it on each reversal relayouts the list
        // and can change the scroll position. Closing or hiding the card clears it.
        if(feed!=null)feed.send("silence",0);
        minimized=false;
        tools.resetTouch();tools.update();
        syncRing();
        player.setVisibility(View.VISIBLE);
        player.browser.setKeepScreenOn(playing);
        // Only a card or a gesture can leave a transform to undo.
        if(transformed)motion.move(player,false,grow,()->finishExpand(grow));
        else finishExpand(false);
        trace("expanded");
    }
    private void finishExpand(boolean grow){
        if(closing||minimized||player==null)return;
        mini.setVisibility(View.INVISIBLE);
        hideFeed(grow);
        player.browser.requestFocus();
        player.send("show",1);
    }
    private void minimize(){minimize(0);}
    private void minimize(float speed){
        if(player==null || minimized)return;
        boolean animate=!fullscreen;
        if(fullscreen)fullscreen(false);
        minimized=true;overlay=false;
        tools.resetTouch();tools.update();
        syncRing();
        if(!motion.following())revealFeed();
        refreshBar();
        dock(animate,speed);
        feed.browser.requestFocus();
        trace("minimized");
    }
    void refreshDock(){dock(false,0);}
    private void dock(boolean animate,float speed){
        if(closing||!minimized||player==null||feed==null)return;
        boolean wasInline=inlineVideo();
        if(feedFull||feed.hideDock()){
            if(motion.departing()){closeVideo();return;}
            motion.cancel();
            mini.setVisibility(View.GONE);player.setVisibility(View.GONE);
            player.browser.setKeepScreenOn(false);
            player.send("show",0);feed.send("reserve",0);
            return;
        }
        mini.place(stack.getWidth(),stack.getHeight(),feed.navigationInset());
        mini.setVisibility(View.VISIBLE);
        player.setVisibility(View.VISIBLE);
        player.browser.setKeepScreenOn(playing);
        feed.send("reserve",mini.floating?0:Math.round(mini.getLayoutParams().height/getResources().getDisplayMetrics().density));
        if(!wasInline||animate){
            player.send("show",0);
            motion.move(player,true,animate,speed,()->{});
        }else motion.place();
    }
    void pauseForShorts(){if(minimized && playing)transport(false);}
    void closeVideo(){
        if(player==null)return;
        abortScreenMotion();
        motion.release();
        if(fullscreen)fullscreen(false);
        main.removeCallbacks(poll);
        BrowserPane former=player;
        player=null;
        tools.close();
        playing=false;mediaReady=false;minimized=false;overlay=false;cover=null;
        syncRing();
        PlayerService.detach(this);
        former.destroy();stack.removeView(former);
        mini.setVisibility(View.GONE);
        if(!closing){revealFeed();feed.send("reserve",0);feed.browser.requestFocus();}
        preparePlayer();
        trace("closed");
    }
    private void refreshBar(){if(minimized)mini.update(title,artist,playing,position,duration);}
    void artwork(Bitmap bitmap){
        if(closing||player==null||cover==bitmap)return;
        cover=bitmap;PlayerService.publishFrom(this);
    }
    void playState(boolean value){
        if(player==null||closing)return;
        if(value&&!ad)mediaReady=true;
        boolean changed=playing!=value;
        playing=value;
        tools.update();
        if(value&&changed)tools.checkTimer();
        player.browser.setKeepScreenOn(value&&(!minimized||inlineVideo()));
        if(changed){
            trace("playing="+playing);
            if(!playing&&!visible)ReleaseCheck.stopped(this);
            if(playing && minimized)feed.send("silence",0);
            if(value)startPoll();
            refreshBar();
            PlayerService.publishFrom(this);
        }
    }
    void playbackLoadFailed(BrowserPane pane){
        if(closing||pane!=player)return;
        mediaReady=false;
        playState(false);
        PlayerService.publishFrom(this);
    }
    private static String text(String s,int max){
        if(s==null)return "";
        return s.substring(0,Math.min(max,s.length())).replaceAll("[\\p{Cntrl}\\u202a-\\u202e]"," ").trim();
    }
    void metadata(String name,String channel){
        if(player==null||closing)return;
        name=text(name,220);channel=text(channel,100);
        if(!name.isEmpty())title=name;
        if(!channel.isEmpty())artist=channel;
        refreshBar();PlayerService.publishFrom(this);
    }
    void toggle(){transport(!playing);}
    void transport(boolean play){
        if(player==null||closing)return;
        if(play && minimized)feed.send("silence",0);
        if(player.media!=null){if(play)player.media.play();else player.media.pause();}
        else player.send(play?"play":"pause",0);
        trace("transport "+(play?"play":"pause"));
    }
    void seek(long at){
        if(player==null||ad||duration<=0)return;
        long time=Math.max(0,Math.min(at,duration));
        if(player.media!=null)player.media.seekTo(time/1000d,false);
        else player.send("seek",time);
    }
    void jump(int seconds){
        if(player==null||ad||duration<=0||closing)return;
        // Use the current media time, not the last sampled position while asleep.
        player.send("jump",seconds);
    }
    private boolean shareLink(String link){
        if(link==null||closing||!visible||settings!=null||!hasWindowFocus())return false;
        try{
            startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND)
                .setType("text/plain").putExtra(Intent.EXTRA_TEXT,link),getString(R.string.system_sharevideo)));
            return true;
        }catch(ActivityNotFoundException|SecurityException e){
            Toast.makeText(this,getString(R.string.system_sharevideo)+" · "+getString(R.string.system_again),Toast.LENGTH_SHORT).show();
            return false;
        }
    }
    boolean shareShort(BrowserPane from,String requestedId){
        if(from==null||from!=feed||(player!=null&&!minimized))return false;
        return shareLink(Routes.shortsShareUrl(from.address,requestedId));
    }
    boolean canStartSpeech(BrowserPane from){
        return visible&&!closing&&settings==null&&from==(player!=null&&!minimized?player:feed);
    }
    void message(BrowserPane from,JSONObject msg){
        if(closing || (from!=player&&from!=feed))return;
        String kind=msg.optString("kind");
        if("commentPending".equals(kind)){
            BrowserPane pane=player!=null&&!minimized?player:feed;
            from.commentPending(msg.optBoolean("active")&&msg.optInt("epoch",-1)==app.revision.get()
                &&from==pane&&visible&&settings==null&&!immersive()&&app.allowed("comments"));
            return;
        }
        if("translate".equals(kind)||"settings".equals(kind)||"manual".equals(kind)){
            boolean active=from==player?!minimized||inlineVideo()&&"translate".equals(kind)&&"captions".equals(msg.optString("category")):player==null||minimized;
            if(!visible||!active||settings!=null)return;
            if("settings".equals(kind))openSettings();
            else if("manual".equals(kind)){
                if(!Translator.manualRequest(msg)||msg.optInt("epoch",-1)!=app.revision.get())return;
                if(!app.manualReady()){openSettings();return;}
                from.translate(msg);
            }
            else if(from==player||"captions".equals(msg.optString("category"))||"comments".equals(msg.optString("category")))from.translate(msg);
            return;
        }
        if("debug".equals(kind)&&BuildConfig.DEBUG){trace("ui "+text(msg.optString("text"),1100));return;}
        if("refresh".equals(kind)){
            boolean active=from==player?!minimized&&!overlay&&!ad:player==null||minimized;
            if(visible&&active&&!immersive()&&settings==null)from.refresh(msg);
            return;
        }
        if("route".equals(kind)){
            URI u=Routes.parse(msg.optString("url"));
            if(!Routes.youtube(u))return;
            if((from==feed&&(player==null||minimized))||(from==player&&!minimized))
                route(u,from==player&&fullscreen&&msg.optBoolean("keepFull")&&Routes.watch(u)!=null);
            return;
        }
        if(from!=player){
            if("shorts".equals(kind))pauseForShorts();
            return;
        }
        switch(kind){
            case "media":
                long t=msg.optLong("t"),d=msg.optLong("d");
                position=Math.max(0,t);duration=Math.max(0,d);
                rate=(float)msg.optDouble("rate",1);
                if(!(rate>0&&rate<=16))rate=1;
                ad=msg.optBoolean("ad");
                // Metadata is available even for a video paused at position zero.
                // A temporary buffering/seek transition must not revoke readiness.
                if(!ad&&msg.optInt("ready")>=1)mediaReady=true;
                int w=msg.optInt("w"),h=msg.optInt("h");
                if(!ad&&w>0&&h>0){
                    boolean before=sourceHeight>sourceWidth;
                    sourceWidth=w;sourceHeight=h;
                    if(fullscreen && before!=(h>w))orientation();
                }
                buffering=msg.optBoolean("buffering",msg.optInt("ready")<3);
                boolean active=msg.optBoolean("playing");
                if(active!=playing)playState(active);
                else {refreshBar();PlayerService.publishFrom(this);}
                if(BuildConfig.DEBUG && SystemClock.elapsedRealtime()-lastPrint>2500){
                    trace("sample pos="+position+" duration="+duration+" playing="+playing+" hidden="+msg.optBoolean("hidden")+
                          " ad="+ad+" source="+w+"x"+h+" ready="+msg.optInt("ready"));
                    lastPrint=SystemClock.elapsedRealtime();
                }
                break;
            case "meta": metadata(msg.optString("title"),msg.optString("artist"));break;
            case "touchLock":tools.locked=msg.optBoolean("on")&&!minimized;break;
            case "touchZoom":tools.zoomed=msg.optBoolean("on")&&!minimized;break;
            case "sleepTimer":
                if(visible&&!minimized&&settings==null)tools.timer(msg.optInt("minutes",-1));
                break;
            case "pipHome":
                if(visible&&!minimized&&settings==null)tools.setHome(msg.optBoolean("on"));
                break;
            case "pipNow":tools.enter();break;
            case "seekInterval":
                int seconds=msg.optInt("seconds");
                if(visible&&!minimized&&(seconds==5||seconds==10||seconds==15||seconds==20||seconds==30||seconds==60))
                    app.prefs.putNumber("seekSeconds",seconds);
                break;
            case "panel": overlay=msg.optBoolean("open");tools.update();break;
            case "minimize": if(!motion.following())minimize();break;
            case "close": closeVideo();break;
            case "full": requestScreen(msg.optBoolean("on"));break;
            case "share":
                String id=Routes.id(Routes.parse(player.address),false);
                if(id!=null&&!minimized)shareLink("https://youtu.be/"+id);
                break;
        }
    }
    void pageFullscreen(BrowserPane pane,boolean on){
        if(pane==player&&!minimized){
            if(on&&!fullscreen){
                fullscreen(true);
                pageOwnsFullscreen=true;
            }else if(!on&&pageOwnsFullscreen)fullscreen(false);
        }else if(pane==feed&&(player==null||minimized)){
            feedFull=on;
            refreshDock();bars();
        }
    }
    private void qualityChanged(){
        if(closing)return;
        if(feed!=null)feed.syncQuality();
        if(player!=null)player.syncQuality();
        if(settings!=null)settings.updateQuality();
    }
    private void sync(){
        if(closing)return;
        syncRing();
        if(feed!=null)feed.sync();
        if(player!=null)player.sync();
        if(settings!=null)settings.update();
        String error=app.lastError;
        if(visible&&settings==null&&!error.isEmpty()&&!error.equals(announced))
            Toast.makeText(this,error,Toast.LENGTH_LONG).show();
        announced=error;
    }
    boolean canShowRelease(){
        return visible && !closing && !isFinishing() && !isDestroyed() && settings==null
            && !openPreferences && pending==null && !immersive() && !playing;
    }
    void openUpdate(){
        openSettings();
        if(settings!=null && settings.runUpdate!=null)settings.runUpdate.run();
    }
    void openSpeechSetup(){
        openSettings();
        if(settings!=null)settings.showSpeechSetup();
    }
    void openSettings(){
        if(settings!=null||closing||isFinishing())return;
        abortScreenMotion();
        openPreferences=false;
        if(player!=null)player.send("reading",0);
        if(feed!=null)feed.send("reading",0);
        settings=new AppSettings(this);
        tools.update();
        syncRing();
        settings.setOnDismissListener(d->{
            settings=null;
            tools.update();
            if(closing)return;
            if(player!=null)player.send("reading",1);
            if(feed!=null)feed.send("reading",1);
            bars();sync();
        });
        settings.show();
    }
    void setAppLanguage(String tag){
        if(tag.equals(AppLanguage.selection(this,app.prefs)))return;
        AppLanguage.select(this,app.prefs,tag);
        if(Build.VERSION.SDK_INT<33){
            refreshAppLanguage();
            if(settings!=null)settings.scheme();
            stack.post(this::refreshDock);
        }
    }
    private void refreshAppLanguage(){
        String next=app.prefs.uiLanguage();
        root.setLayoutDirection(getResources().getConfiguration().getLayoutDirection());
        if(next.equals(uiLanguage))return;
        uiLanguage=next;
        if(engine!=null)engine.getSettings().setLocales(new String[]{next});
        mini.scheme(dark());
        refreshBar();
        if(mediaReady)PlayerService.publishFrom(this);
        app.changed();
    }
    private void orientation(){
        int desired=landscapeVideo()?ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE:ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT;
        if(!isInMultiWindowMode() && getRequestedOrientation()!=desired)setRequestedOrientation(desired);
    }
    private void bars(){
        syncRing();
        boolean full=immersive();
        WindowInsetsController ctrl=getWindow().getInsetsController();
        root.setBackgroundColor(full?Color.BLACK:bg());
        if(ctrl!=null){
            int mask=WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS|WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            ctrl.setSystemBarsAppearance(!full&&!dark()?mask:0,mask);
            if(full){
                ctrl.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                ctrl.hide(WindowInsets.Type.systemBars());
            }else ctrl.show(WindowInsets.Type.systemBars());
        }
        root.requestApplyInsets();
    }
    private void fullscreen(boolean on){
        if(player==null||on==fullscreen||closing)return;
        abortScreenMotion();
        pageOwnsFullscreen=false;
        BrowserPane pane=player;
        int revision=++screenRevision;
        fullscreen=on;
        if(!on&&player.contentFullscreen)player.web.exitFullScreen();
        if(on)restoreOrientation=getRequestedOrientation();
        // A pending animation owns the fullscreen message until the pane is laid out.
        // An immediate reversal supersedes that message with the current state.
        if(!motion.awaitingRotation())player.send("full",on?1:0);
        else if(!on)motion.finishRotation();
        if(on&&!motion.awaitingRotation())root.setPadding(0,0,0,0);
        bars();
        if(on)orientation();else setRequestedOrientation(restoreOrientation);
        main.postDelayed(()->{
            if(!closing && player==pane && screenRevision==revision){
                bars();pane.send("resize",0);
                trace("full="+on+" screen="+root.getWidth()+"x"+root.getHeight()+" player="+pane.getWidth()+"x"+pane.getHeight()+
                    " bars="+(root.getRootWindowInsets()!=null&&root.getRootWindowInsets().isVisible(WindowInsets.Type.statusBars())));
            }
        },850);
    }
    private void back(){
        if(player!=null&&!minimized&&(tools.locked||tools.zoomed)){
            tools.resetTouch();player.send("resetTools",0);return;
        }
        // A visible mini player owns Back, including while paused or shrinking.
        // Leave the feed and its history untouched. Hidden cards on Shorts or
        // behind a dialog must not consume that screen's Back action.
        if(inlineVideo()){closeVideo();return;}
        if(stack.abort())return;
        if(motion.zooming()){
            if(!Boolean.FALSE.equals(screenRequest))abortScreenMotion();
            return;
        }
        if(player!=null&&!minimized){
            if(player.leaveLoginError())return;
            if(overlay){player.send("dismiss",0);overlay=false;}
            else if(fullscreen)requestScreen(false);
            else minimize();
        }else if(feed!=null&&(feed.leaveLoginError()||feed.dismissShortsComments()))return;
        else if(feedFull&&feed!=null)feed.web.exitFullScreen();
        else if(feed!=null&&feed.canBack)feed.web.goBack();
        else moveTaskToBack(true);
    }
    // Android 11–12L only. Newer versions use the platform dispatcher registered in onCreate.
    @android.annotation.SuppressLint("GestureBackNavigation")
    @Override public void onBackPressed(){
        if(Build.VERSION.SDK_INT<33)back();else super.onBackPressed();
    }
    void confirmExternal(URI uri){
        if(!visible||closing)return;
        new AlertDialog.Builder(this).setTitle(R.string.app_name).setMessage(getString(R.string.system_browse,uri.getHost()))
            .setNegativeButton(R.string.dist_cancel,null).setPositiveButton(R.string.system_open,(d,k)->{
                try{startActivity(new Intent(Intent.ACTION_VIEW,android.net.Uri.parse(uri.toASCIIString())).addCategory(Intent.CATEGORY_BROWSABLE));}
                catch(ActivityNotFoundException e){Toast.makeText(this,R.string.lens_browser_unavailable,Toast.LENGTH_SHORT).show();}
            }).show();
    }
    void crashed(BrowserPane pane){
        if(closing)return;
        main.post(()->{
            if(closing)return;
            if(pane==player){closeVideo();Toast.makeText(this,R.string.system_load,Toast.LENGTH_LONG).show();}
            else if(pane==feed){
                feed.destroy();stack.removeView(feed);feed=null;feedFull=false;
                if(player==null||minimized)ensureFeed().load(Routes.HOME);
            }
        });
    }
    @Override protected void onUserLeaveHint(){
        super.onUserLeaveHint();
        if(tools!=null)tools.leaving();
    }
    @Override public void onPictureInPictureModeChanged(boolean active,Configuration config){
        super.onPictureInPictureModeChanged(active,config);
        if(tools==null||closing)return;
        tools.pip=active;
        tools.resetTouch();
        abortScreenMotion();
        if(player!=null)player.send("pip",active?1:0);
        if(motion.awaitingRotation())motion.finishRotation();
        else if(player!=null)publishRotatedPane(player);
        bars();tools.update();
    }
    @Override public void onConfigurationChanged(Configuration cfg){
        super.onConfigurationChanged(cfg);
        Boolean requested=screenRequest;
        abortScreenMotion();
        if(requested!=null)fullscreen(requested);
        bars();mini.scheme(dark());
        refreshAppLanguage();
        if(motion.departing())closeVideo();
        stack.post(this::refreshDock);
        if(settings!=null)settings.scheme();
        if(player!=null&&!motion.awaitingRotation())player.send("resize",0);
        if(feed!=null)feed.send("resize",0);
    }
    @Override public void onWindowFocusChanged(boolean focused){
        super.onWindowFocusChanged(focused);
        if(!focused&&stack!=null)stack.abort();
        if(focused&&root!=null)bars();
    }
    @Override protected void onStart(){
        super.onStart();visible=true;preparePlayer();startPoll();trace("start");
        tools.checkTimer();tools.update();
        syncRing();
        ReleaseCheck.onOpen(this);
        if(player!=null){
            player.send("background",0);
            if(mediaReady)PlayerService.publishFrom(this);
        }
        quality.refresh();
        if(settings==null){
            if(player!=null)player.send("reading",1);
            if(feed!=null)feed.send("reading",1);
        }
        if(app.prefs.enabled())app.refreshModels(false);
        sync();
    }
    boolean updateScreenVisible(){
        return visible && !closing && !isFinishing() && !isDestroyed() && settings!=null && settings.isShowing();
    }
    boolean updatePlaybackIdle(){
        return !playing && (player==null || mediaReady) && pending==null && !feedFull
            && (feed==null || !feed.updatePlaybackPossible())
            && !getSystemService(android.media.AudioManager.class).isMusicActive();
    }
    @Override protected void onResume(){super.onResume();app.auth.foreground(true);if(settings!=null){ReleaseCheck.resumed(this);settings.updateRelease();}}
    @Override protected void onPause(){app.auth.foreground(false);super.onPause();}
    @Override protected void onStop(){
        visible=false;
        discardBlank();
        syncRing();
        ReleaseCheck.stopped(this);
        abortScreenMotion();
        motion.finishRotation();
        if(motion.departing())closeVideo();
        if(player!=null)player.send("background",1);
        if(player!=null)player.send("reading",0);
        if(feed!=null)feed.send("reading",0);
        if(app.prefs.enabled())app.invalidate(false);
        trace("background");super.onStop();
    }
    @Override protected void onDestroy(){
        closing=true;discardBlank();main.removeCallbacksAndMessages(null);
        if(app.translator.activityObserver==translationActivity)app.translator.activityObserver=null;
        syncRing();
        motion.release();
        if(quality!=null)quality.close();
        if(app.observer==observe)app.observer=null;
        if(settings!=null)settings.dismiss();
        if(player!=null)closeVideo();
        if(feed!=null)feed.destroy();
        super.onDestroy();
    }
}

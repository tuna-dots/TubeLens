package kr.tubelens.player;

import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Rect;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.widget.*;
import org.json.JSONObject;
import org.mozilla.geckoview.*;
import java.net.URI;
import java.util.List;

@android.annotation.SuppressLint("ViewConstructor") // Built programmatically with a live Gecko session.
final class BrowserPane extends FrameLayout {
    private final MainActivity host;
    private final SpeechSession speech;
    final boolean watch;
    final GeckoSession web;
    final GeckoView browser;
    private final ProgressBar progress;
    private final WatchPreview preview;
    private LinearLayout error;
    private boolean loginError,shortsComments;
    private boolean blocked,shorts,modal;
    private LinearLayout loginHint;
    private final Runnable offerRetry=this::offerLoginRetry;
    private final LoginWatch login=new LoginWatch(new LoginWatch.Ui(){
        @Override public void clear(){
            removeCallbacks(offerRetry);
            if(loginHint!=null){removeView(loginHint);loginHint=null;}
        }
        @Override public void schedule(int delayMs){postDelayed(offerRetry,delayMs);}
    });
    private int navHeight=54,viewportWidth,viewportHeight,stageWidth,stageHeight,dragBottom;
    private int dragWidth,dragHeight;
    private boolean dragFull;
    private int navigation;
    private String readyVideo;
    private JSONObject resumeOnce;
    private int resumeNavigation;
    private JSONObject watchSample;
    private boolean displaced;
    private long lastRepair;
    private final Runnable repairWatch=this::restoreWatch;
    private volatile WebExtension.Port port;
    private volatile boolean disposed;
    private boolean pendingComments;
    private final Runnable expireComments=()->commentPending(false);
    private int lastRevision=-1;
    private long reserved=-1;
    private boolean lastOriginalFirst, lastSpeechDelay;
    private String lastLanguage="";
    private String lastQuality="";
    private volatile int document;
    boolean canBack;
    boolean contentFullscreen;
    volatile String address="";
    org.mozilla.geckoview.MediaSession media;

    static GeckoSession newSession(boolean watch){
        GeckoSessionSettings.Builder cfg=new GeckoSessionSettings.Builder()
            .suspendMediaWhenInactive(!watch)
            .viewportMode(GeckoSessionSettings.VIEWPORT_MODE_MOBILE);
        if(watch)cfg.userAgentMode(GeckoSessionSettings.USER_AGENT_MODE_DESKTOP);
        return new GeckoSession(cfg.build());
    }

    // Only a feed session can be parked. The state stays inside the
    // activity; it must never be serialized to disk or sent to the page.
    private GeckoSession.SessionState feedState;
    private long parkRequest;
    private String checkedAddress;
    private boolean feedLoaded;
    private boolean idleFeed(){
        return !watch&&!disposed&&feedLoaded&&web.isOpen()&&port!=null&&getVisibility()==GONE&&
            !blocked&&!contentFullscreen&&!shorts&&!shortsComments&&!modal&&!pendingComments&&
            !login.active()&&error==null&&address.startsWith("https://m.youtube.com/");
    }
    void checkFeedPark(){
        checkedAddress=null;
        if(!idleFeed())return;
        web.flushSessionState();
        send("checkFeedPark",++parkRequest);
    }
    GeckoSession.SessionState restorableFeed(){
        if(!idleFeed()||!address.equals(checkedAddress)||feedState==null)return null;
        checkedAddress=null;
        try{
            int index=feedState.getCurrentIndex();
            if(index<0||index>=feedState.size()||!address.equals(feedState.get(index).getUri()))return null;
            return new GeckoSession.SessionState(feedState);
        }catch(RuntimeException incomplete){return null;}
    }
    boolean restoreFeed(GeckoSession.SessionState state){
        if(watch||disposed||state==null)return false;
        try{
            String url=state.get(state.getCurrentIndex()).getUri();
            if(url==null||!url.startsWith("https://m.youtube.com/")||Routes.loginDocument(Routes.navigation(url)))return false;
            updateAddress(url);
            web.restoreState(state);
            return true;
        }catch(RuntimeException invalid){return false;}
    }

    private boolean reservedTrack;
    private boolean held,filtered,retryQueued,decoded;
    private int pendingSources;
    // Gecko caches an autoplay denial for the document. Resolve its requests
    // at promotion instead of permanently disabling the prepared player.
    private final List<GeckoResult<Integer>> pendingAutoplay=new java.util.ArrayList<>();
    private void resolveAutoplay(int value){
        for(GeckoResult<Integer> result:pendingAutoplay)result.complete(value);
        pendingAutoplay.clear();
    }
    private String queuedTitle="",queuedArtist="";
    private JSONObject initialOrder;
    BrowserPane(MainActivity host,boolean player){this(host,player,false);}
    BrowserPane(MainActivity host,boolean player,boolean reserve){
        super(host);
        this.reservedTrack=reserve;
        this.host=host;watch=player;
        speech=new SpeechSession(host,player);
        setBackgroundColor(host.bg());
        browser=new GeckoView(host);
        // Only the watch pane needs Android's transformable, clippable surface.
        // Leave the feed on the normal SurfaceView backend.
        if(watch)browser.setViewBackend(GeckoView.BACKEND_TEXTURE_VIEW);
        browser.setBackgroundColor(host.bg());
        addView(browser,new LayoutParams(-1,-1));
        progress=new ProgressBar(host,null,android.R.attr.progressBarStyleHorizontal);
        progress.setProgressTintList(ColorStateList.valueOf(0xffed2142));
        progress.setProgressBackgroundTintList(ColorStateList.valueOf(0x207f7f7f));
        progress.setProgress(8);
        progress.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        addView(progress,new LayoutParams(-1,host.dp(3),Gravity.TOP));
        web=watch?host.takePlayerSession():newSession(false);
        configure();
        if(!web.isOpen())web.open(MainActivity.engine);
        // Keep the audible session ahead of speculative media under memory pressure.
        if(watch&&!reserve)web.setPriorityHint(GeckoSession.PRIORITY_HIGH);
        browser.setSession(web);
        browser.coverUntilFirstPaint(host.bg());
        preview=watch?new WatchPreview(host):null;
        if(preview!=null)addView(preview,1,new LayoutParams(-1,-1));
        web.getWebExtensionController().setMessageDelegate(host.extension,new WebExtension.MessageDelegate(){
            @Override public void onConnect(WebExtension.Port p){
                URI origin=Routes.parse(p.sender.url);
                if(disposed || p.sender.session!=web || !"mobile".equals(p.name) || !p.sender.isTopLevel()
                   || !Routes.youtube(origin) || Routes.loginDocument(origin) || (watch&&Routes.watch(origin)==null)
                   || !(watch?"www.youtube.com":"m.youtube.com").equals(origin.getHost())){
                    p.disconnect();return;
                }
                commentPending(false);
                if(reservedTrack)host.reservationEvent(BrowserPane.this,"warmPort");
                held=false;filtered=false;decoded=false;pendingSources=0;
                checkedAddress=null;
                port=p;reserved=-1;leaveDocument();lastRevision=-1;lastQuality="";shortsComments=false;
                if(watch&&!java.util.Objects.equals(readyVideo,Routes.id(origin,false)))dragBottom=0;
                p.setDelegate(new WebExtension.PortDelegate(){
                    @Override public void onPortMessage(Object msg,WebExtension.Port from){
                        if(disposed||port!=from||displaced||!(msg instanceof JSONObject data))return;
                        if(reservedTrack){
                            switch(data.optString("kind")){
                                case "musicTrace":
                                    String event=data.optString("event");
                                    if("filtered".equals(event))filtered=true;
                                    if("metadata".equals(event)){pendingSources++;decoded=false;}
                                    if("loadedData".equals(event))decoded=true;
                                    host.reservationEvent(BrowserPane.this,event);
                                    break;
                                case "trackHeld":held=true;break;
                                case "meta":
                                    queuedTitle=data.optString("title");queuedArtist=data.optString("artist");break;
                                case "watchReady":break;
                                default:return;
                            }
                            if(held&&filtered)host.reservationReady(BrowserPane.this);
                            if(!"watchReady".equals(data.optString("kind")))return;
                        }
                        if(watch&&"media".equals(data.optString("kind"))){
                            if(!data.optString("id").equals(Routes.id(Routes.parse(address),false)))return;
                            if(!data.optBoolean("ad")&&data.optInt("ready")>=1)watchSample=data;
                        }
                        if(data.optString("kind").startsWith("speech")){
                            speech.message(data,from,address,host.canStartSpeech(BrowserPane.this));
                            return;
                        }
                        if(preview!=null&&"watchReady".equals(data.optString("kind"))){
                            String id=data.optString("id");
                            if(!id.equals(Routes.id(Routes.parse(address),false)))return;
                            readyVideo=id;
                            preview.ready(id,data.optBoolean("frame"));
                            return;
                        }
                        if(watch&&"dragRegion".equals(data.optString("kind"))){
                            dragBottom=Math.max(0,data.optInt("bottom"));
                            dragFull=data.optBoolean("full");
                            dragWidth=data.optInt("width");dragHeight=data.optInt("height");
                            return;
                        }
                        if(watch&&"bounds".equals(data.optString("kind"))){
                            int w=data.optInt("width"),h=data.optInt("height");
                            int vw=data.optInt("videoWidth"),vh=data.optInt("videoHeight");
                            if(w>0&&h>0&&vw>0&&vw<=w&&vh>0&&vh<=h){
                                viewportWidth=w;viewportHeight=h;stageWidth=vw;stageHeight=vh;
                                host.refreshDock();
                            }
                            return;
                        }
                        if(!watch&&"feedParkReady".equals(data.optString("kind"))){
                            if(parkRequest>0&&parkRequest==data.optLong("value")&&idleFeed())checkedAddress=address;
                            return;
                        }
                        if(!watch&&"navigation".equals(data.optString("kind"))){
                            navHeight=Math.max(0,Math.min(136,data.optInt("height",54)));
                            modal=data.optBoolean("modal");
                            shorts=data.optBoolean("shorts");
                            host.refreshDock();
                            return;
                        }
                        if(!watch&&"shortsComments".equals(data.optString("kind"))){
                            shortsComments=data.optBoolean("open");
                            if(!shortsComments)commentPending(false);
                            return;
                        }
                        host.message(BrowserPane.this,data);
                    }
                    @Override public void onDisconnect(WebExtension.Port from){
                        if(port==from){port=null;leaveDocument();shortsComments=false;commentPending(false);}
                    }
                });
                send("init",BuildConfig.DEBUG?1:0);
                if(watch&&!host.visible){
                    send("reading",0);
                    send("background",1);
                }
                if(initialOrder!=null){
                    try{p.postMessage(new JSONObject().put("op","playlistOrder").put("order",initialOrder));}
                    catch(org.json.JSONException ignored){}
                    initialOrder=null;
                }
                if(reservedTrack)send("reserveTrack",1);
                sync();
                if(reservedTrack)return;
                if(watch){
                    host.tools.resetTouch();
                    if(host.tools.pip)send("pip",1);
                }
                if(watch&&host.minimized())send("show",0);
                if(!watch)host.refreshDock();
                if(resumeOnce!=null&&navigation==resumeNavigation){
                    JSONObject saved=resumeOnce;
                    resumeOnce=null;
                    if(saved.optString("id").equals(Routes.id(origin,false)))p.postMessage(saved);
                }
                MainActivity.trace("connected watch="+watch);
            }
        },"mobile");
    }
    // Only coarse route labels are used in development diagnostics. Never log an
    // account URL, page title, query string, form field or cookie.
    private static String pageKind(String raw){
        if("about:blank".equals(raw))return "blank";
        URI u=Routes.parse(raw);
        if(u==null)return "unsupported";
        String path=u.getRawPath();
        if(Routes.youtube(u))return ("m.youtube.com".equals(u.getHost())?"feed":"web")
            +(path.equals("/signin")?"-signin":path.equals("/watch")?"-watch":"");
        if("accounts.google.com".equals(u.getHost())){
            if(path.equals("/ServiceLogin"))return "google-start";
            if(path.contains("/identifier"))return "google-identifier";
            if(path.contains("/challenge"))return "google-challenge";
            return "google-account";
        }
        if("accounts.youtube.com".equals(u.getHost()))return "youtube-account";
        if("www.google.com".equals(u.getHost()))return "google-main";
        return Routes.account(u)?"consent":"external";
    }
    private void configure(){
        web.setPermissionDelegate(new GeckoSession.PermissionDelegate(){
            @Override public GeckoResult<Integer> onContentPermissionRequest(GeckoSession s,ContentPermission p){
                boolean auto=(p.permission==PERMISSION_AUTOPLAY_AUDIBLE||p.permission==PERMISSION_AUTOPLAY_INAUDIBLE);
                if(auto&&reservedTrack&&!disposed&&pendingAutoplay.size()<4){
                    GeckoResult<Integer> result=new GeckoResult<>();
                    pendingAutoplay.add(result);
                    return result;
                }
                return GeckoResult.fromValue(auto&&!disposed&&!reservedTrack&&(watch||p.permission==PERMISSION_AUTOPLAY_INAUDIBLE)?
                    ContentPermission.VALUE_ALLOW:ContentPermission.VALUE_DENY);
            }
        });
        web.setNavigationDelegate(new GeckoSession.NavigationDelegate(){
            @Override public GeckoResult<AllowOrDeny> onLoadRequest(GeckoSession s,LoadRequest req){
                if(disposed)return GeckoResult.fromValue(AllowOrDeny.DENY);
                if(BuildConfig.DEBUG)MainActivity.trace("nav request "+pageKind(req.uri)+" redirect="+req.isRedirect+" gesture="+req.hasUserGesture+" target="+req.target);
                if("about:blank".equals(req.uri))return GeckoResult.fromValue(AllowOrDeny.ALLOW);
                URI u=Routes.navigation(req.uri);
                if(reservedTrack){
                    String id=Routes.id(Routes.parse(address),false);
                    boolean match=id!=null&&Routes.youtube(u)&&"www.youtube.com".equals(u.getHost())&&id.equals(Routes.id(u,false));
                    if(!match)host.reservationEvent(BrowserPane.this,"warmRedirect");
                    return GeckoResult.fromValue(match?AllowOrDeny.ALLOW:AllowOrDeny.DENY);
                }
                // A redirect to the account host must stay in this browser with
                // its cookies, even when it lands on www.youtube.com/signin.
                if(Routes.loginDocument(u)){
                    if(req.target==TARGET_WINDOW_NEW){
                        if(req.hasUserGesture||login.active())openLoginInTab(u);
                        return GeckoResult.fromValue(AllowOrDeny.DENY);
                    }
                    if(!login.active())login.start(true);
                    return GeckoResult.fromValue(AllowOrDeny.ALLOW);
                }
                if(!Routes.youtube(u)){
                    if(login.active()&&req.isRedirect)loginFailure(host.getString(R.string.system_redirect),Routes.deniedRedirect(req.uri));
                    else if(req.hasUserGesture&&u!=null)host.confirmExternal(u);
                    return GeckoResult.fromValue(AllowOrDeny.DENY);
                }
                boolean isVideo=Routes.watch(u)!=null;
                if(watch!=isVideo || (watch && !"www.youtube.com".equals(u.getHost())) ||
                   (!watch && !"m.youtube.com".equals(u.getHost()))) {
                    if(!req.isRedirect || isVideo!=watch || req.hasUserGesture){
                        host.main.post(()->{if(!disposed)host.route(u);});
                        return GeckoResult.fromValue(AllowOrDeny.DENY);
                    }
                }
                return GeckoResult.fromValue(AllowOrDeny.ALLOW);
            }
            @Override public void onLocationChange(GeckoSession s,String url,List<GeckoSession.PermissionDelegate.ContentPermission> perms,Boolean gesture){
                if(disposed)return;
                cancelRepair();
                if(!java.util.Objects.equals(address,url))commentPending(false);
                if(BuildConfig.DEBUG)MainActivity.trace("nav location "+pageKind(url));
                URI u=Routes.navigation(url);
                boolean account=Routes.loginDocument(u);
                if(account||Routes.youtube(u)){
                    if(account!=login.active())login.start(account);
                    if(account)detachContent();
                }
                if(reservedTrack){host.reservationEvent(BrowserPane.this,"warmLocation");return;}
                if(!watch){
                    shorts=Routes.youtube(u)&&u.getPath().startsWith("/shorts");
                    modal=false;
                    host.refreshDock();
                }
                if(account||!Routes.youtube(u))return;
                boolean isVideo=Routes.watch(u)!=null;
                if(isVideo!=watch){
                    if(watch){
                        // The desktop site's own miniplayer can push "/" without
                        // leaving the document. Never reuse that page as a player.
                        String id=Routes.id(Routes.parse(address),false);
                        if(id==null)return;
                        displaced=true;
                        preview.begin(id);
                        postDelayed(repairWatch,250);
                        // Explicit home links already go through common.js. A
                        // delayed pushState("/") must not undo a recent expand.
                        if(!"/".equals(u.getPath()))host.route(u);
                        return;
                    }
                    send("silence",0);
                    int at=navigation;
                    host.main.post(()->{
                        if(disposed||at!=navigation)return;
                        host.route(u);
                        if(canBack)web.goBack();else load(Routes.HOME);
                    });
                    return;
                }
                if(watch&&!java.util.Objects.equals(Routes.id(Routes.parse(address),false),Routes.id(u,false))){
                    watchSample=null;lastRepair=0;
                }
                updateAddress(url);
                if(!u.getPath().startsWith("/shorts"))shortsComments=false;
                if(!watch&&shorts){host.pauseForShorts();send("shortChanged",1);}
            }
            @Override public void onCanGoBack(GeckoSession s,boolean value){canBack=value;}
            @Override public GeckoResult<GeckoSession> onNewSession(GeckoSession s,String url){
                if(reservedTrack)return null;
                if(BuildConfig.DEBUG)MainActivity.trace("nav new "+pageKind(url));
                URI u=Routes.navigation(url);
                if(!disposed&&Routes.loginDocument(u))openLoginInTab(u);
                else if(!disposed&&Routes.youtube(u))host.main.post(()->{if(!disposed)host.route(u);});
                return null;
            }
            @Override public GeckoResult<String> onLoadError(GeckoSession s,String url,WebRequestError e){
                if(BuildConfig.DEBUG)MainActivity.trace("nav error "+pageKind(url)+" category="+e.category+" code="+e.code);
                if(disposed)return null;
                if(reservedTrack){host.reservationEvent(BrowserPane.this,"warmError");return null;}
                URI failed=Routes.navigation(url);
                if(login.active()){
                    if(e.code==WebRequestError.ERROR_UNKNOWN)login.unknownFailure();
                    else loginFailure(e);
                }
                else if(Routes.loginDocument(failed))return null; // superseded account document
                else if(Routes.youtube(failed)){
                    final int at=navigation;
                    post(()->{if(!disposed&&at==navigation)showError(
                        host.getString(R.string.system_load));});
                }
                return null;
            }
        });
        // Shorts uses Web Share on the mobile feed, separate from the watch player.
        if(!watch)web.setPromptDelegate(new GeckoSession.PromptDelegate(){
            @Override public GeckoResult<PromptResponse> onSharePrompt(GeckoSession session,SharePrompt prompt){
                if(disposed||session!=web||login.active())return GeckoResult.fromValue(prompt.dismiss());
                String id=Routes.sharedVideoId(prompt.uri,prompt.text);
                if(id==null)return GeckoResult.fromValue(prompt.dismiss());
                boolean opened=host.shareShort(BrowserPane.this,id);
                return GeckoResult.fromValue(prompt.confirm(opened?SharePrompt.Result.SUCCESS:SharePrompt.Result.ABORT));
            }
        });
        web.setContentDelegate(new GeckoSession.ContentDelegate(){
            @Override public void onFirstContentfulPaint(GeckoSession s){
                if(disposed)return;
                login.painted();
                if(!watch)host.preparePlayer();
                if(preview!=null)preview.contentPainted();
            }
            @Override public void onFullScreen(GeckoSession s,boolean on){
                if(!disposed){contentFullscreen=on;host.pageFullscreen(BrowserPane.this,on);}
            }
            @Override public void onCrash(GeckoSession s){if(!disposed)host.crashed(BrowserPane.this);}
            @Override public void onKill(GeckoSession s){if(!disposed)host.crashed(BrowserPane.this);}
        });
        web.setProgressDelegate(new GeckoSession.ProgressDelegate(){
            @Override public void onSessionStateChange(GeckoSession s,GeckoSession.SessionState state){
                if(!watch&&!disposed&&!login.active())feedState=state;
            }
            @Override public void onPageStart(GeckoSession s,String url){
                if(disposed)return;
                if(BuildConfig.DEBUG)MainActivity.trace("nav start "+pageKind(url));
                cancelRepair();
                navigation++;
                feedLoaded=false;feedState=null;checkedAddress=null;
                shortsComments=false;
                boolean signingIn=Routes.loginDocument(Routes.navigation(url));
                login.start(signingIn);
                if(signingIn)detachContent();
                if(preview!=null){
                    String id=Routes.id(Routes.parse(url),false);
                    // A same-video redirect can arrive after the player has
                    // already painted. Keep its usable touch region and frame.
                    if(signingIn||id==null||!id.equals(readyVideo)){
                        dragBottom=0;readyVideo=null;
                        if(signingIn)preview.clear();
                        else if(id!=null)preview.begin(id);
                    }
                }
                if(resumeOnce!=null&&(navigation!=resumeNavigation||!resumeOnce.optString("id").equals(Routes.id(Routes.parse(url),false))))resumeOnce=null;
                leaveDocument();
                clearError();progress.setProgress(5);progress.setVisibility(VISIBLE);
            }
            @Override public void onProgressChange(GeckoSession s,int value){
                progress.setProgress(value);
                if(value>=99)progress.setVisibility(GONE);
            }
            @Override public void onPageStop(GeckoSession s,boolean ok){
                if(disposed)return;
                if(reservedTrack&&port==null&&web.isOpen()&&!retryQueued){
                    // Some devices cancel the first navigation while attaching a new display.
                    retryQueued=true;
                    host.main.postDelayed(()->{
                        if(disposed||!reservedTrack||port!=null||!web.isOpen())return;
                        host.reservationEvent(BrowserPane.this,"warmRetry");
                        String retry=Routes.watch(Routes.parse(address));
                        if(retry!=null)web.loadUri(Routes.displayUrl(retry,host.uiLanguage())+"&app=desktop#tl-reserve");
                    },400);
                }
                progress.setVisibility(GONE);
                MainActivity.trace("page watch="+watch+" ok="+ok);
                if(preview!=null&&ok)preview.pageFinished();
                login.stopped(ok);
                if(!watch)feedLoaded=ok;
            }
        });
        if(watch)web.setMediaSessionDelegate(new org.mozilla.geckoview.MediaSession.Delegate(){
            @Override public void onActivated(GeckoSession s,org.mozilla.geckoview.MediaSession m){if(!disposed)media=m;}
            @Override public void onDeactivated(GeckoSession s,org.mozilla.geckoview.MediaSession m){if(media==m)media=null;}
            @Override public void onPlay(GeckoSession s,org.mozilla.geckoview.MediaSession m){
                if(!disposed&&reservedTrack){m.pause();host.reservationEvent(BrowserPane.this,"unexpectedPlay");return;}
                if(!disposed){media=m;host.playState(true);}
            }
            @Override public void onPause(GeckoSession s,org.mozilla.geckoview.MediaSession m){if(!disposed&&!reservedTrack)host.playState(false);}
            @Override public void onStop(GeckoSession s,org.mozilla.geckoview.MediaSession m){if(!disposed&&!reservedTrack)host.playState(false);}
            @Override public void onMetadata(GeckoSession s,org.mozilla.geckoview.MediaSession m,org.mozilla.geckoview.MediaSession.Metadata md){
                if(disposed||reservedTrack||md==null||host.ad)return;
                host.metadata(md.title,md.artist);
                if(md.artwork!=null){
                    String url=address;
                    md.artwork.getBitmap(192).accept(bitmap->{
                        if(!disposed && !host.ad && url.equals(address) && bitmap!=null)host.artwork(bitmap);
                    },err->{});
                }
            }
        });
    }
    void syncQuality(){
        if(port==null||disposed)return;
        String network=host.quality.network(),choice=host.quality.preference(network);
        // Limit hidden video decoding during music handoff. Do not change
        // saved quality, low data profiles or on-screen playback.
        boolean music=watch&&!host.visible&&!"tiny".equals(choice)&&!"small".equals(choice)&&
           !Routes.param(Routes.parse(address),"list").isEmpty()&&
           !host.getSystemService(android.os.PowerManager.class).isInteractive();
        if(music)choice="medium";
        String key=network+"/"+choice+"/"+music;
        if(lastQuality.equals(key))return;
        try{
            port.postMessage(new JSONObject().put("op","quality").put("network",network).put("choice",choice).put("musicCap",music));
            lastQuality=key;
        }catch(Exception ignored){}
    }
    void sync(){
        if(port==null||disposed)return;
        speech.refresh();
        boolean delay = SpeechSettings.delayEnabled(host.app);
        if (lastRevision == -1 || delay != lastSpeechDelay) {
            try {
                port.postMessage(new JSONObject().put("op","speechDelay").put("enabled",delay));
                lastSpeechDelay = delay;
            } catch (Exception ignored) {}
        }
        syncQuality();
        int revision=host.app.revision.get();
        boolean originalFirst=host.app.prefs.flag(Preferences.ORIGINAL_FIRST,false);
        String language=host.uiLanguage();
        if(lastRevision!=revision){
            try{
                port.postMessage(host.app.config());lastRevision=revision;lastOriginalFirst=originalFirst;lastLanguage=language;
            }catch(Exception ignored){}
        }else if(lastOriginalFirst!=originalFirst){
            try{
                port.postMessage(new JSONObject().put("op","displayOrder").put("originalFirst",originalFirst));
                lastOriginalFirst=originalFirst;
            }catch(Exception ignored){}
        }
        // Display changes must not cancel or re-send text for translation.
        if(lastRevision==revision&&!lastLanguage.equals(language)){
            try{
                port.postMessage(new JSONObject().put("op","uiLanguage").put("uiLanguage",language));
                lastLanguage=language;
            }catch(Exception ignored){}
        }
    }
    boolean hasPendingComments(){return pendingComments;}
    void commentPending(boolean active){
        removeCallbacks(expireComments);
        // Expire a stale report if the content script stops sending its heartbeat.
        if(active)postDelayed(expireComments,2400);
        if(pendingComments!=active){
            pendingComments=active;
            host.syncRing();
        }
    }
    private void leaveDocument(){
        document++;
        speech.leave();
        host.app.translator.leavePane(this);
    }
    private void updateAddress(String url){
        String previous=Routes.id(Routes.parse(address),true);
        if(!address.equals(url))checkedAddress=null;
        address=url;
        if(!java.util.Objects.equals(previous,Routes.id(Routes.parse(url),true)))leaveDocument();
    }
    void translate(JSONObject request){
        WebExtension.Port target=port;
        int doc=document;
        boolean manual="manual".equals(request.optString("kind"));
        if(target==null||disposed)return;
        String video=Routes.id(Routes.parse(address),true);
        if(!manual&&request.has("video")&&(video==null||!video.equals(request.opt("video")))){
            target.postMessage(Translator.response(request.optInt("batch",-1),request.optInt("epoch",-1),
                java.util.List.of(),250,"busy"));
            return;
        }
        host.app.translator.submit(request,()->!disposed&&port==target&&doc==document&&host.visible
                &&java.util.Objects.equals(video,Routes.id(Routes.parse(address),true)),
            result->{if(!disposed&&target==port&&doc==document){
                try{
                    if(manual)result.put("op","manualResult");
                    target.postMessage(result);
                }catch(Exception ignored){}
            }},this);
    }
    void screenFrame(boolean fromFull,float progress){
        if(port==null||disposed)return;
        try{
            port.postMessage(new JSONObject().put("op","screenFrame")
                .put("fromFull",fromFull).put("value",Math.round(progress*10000)));
        }catch(Exception ignored){}
    }
    void send(String op,long value){
        if(port==null||disposed)return;
        if("reserve".equals(op)&&reserved==value)return;
        try{
            JSONObject message=new JSONObject().put("op",op).put("value",value).put("dark",host.dark())
                .put("inline",watch&&host.inlineVideo())
                .put("textScale",getResources().getConfiguration().fontScale)
                .put("tablet",getResources().getConfiguration().smallestScreenWidthDp>=600)
                .put("width",Math.round(getWidth()/getResources().getDisplayMetrics().density));
            if(watch&&"init".equals(op)){
                message.put("seekSeconds",host.app.prefs.number("seekSeconds",10));
                message.put("full",host.fullscreen||host.tools.pip?1:0);
            }
            if(watch&&("init".equals(op)||"playerTools".equals(op)))host.tools.init(message);
            if(watch&&host.fullscreen&&("init".equals(op)||"full".equals(op)||"resize".equals(op))){
                message.put("systemEdge",Math.ceil(PlayerStack.systemEdge(host,getRootWindowInsets())
                        /getResources().getDisplayMetrics().density));
            }
            port.postMessage(message);
            if("reserve".equals(op))reserved=value;
        }catch(Exception ignored){}
    }
    void videoBounds(Rect result){
        if(viewportWidth<=0||viewportHeight<=0)return;
        float scale=getWidth()/(float)viewportWidth;
        if(Math.abs(getHeight()-scale*viewportHeight)>host.dp(5))return;
        result.set(0,0,Math.round(stageWidth*scale),Math.round(stageHeight*getHeight()/(float)viewportHeight));
    }
    boolean canGrab(float x,float y){
        if(!watch||(blocked&&!host.expandingCard())||disposed||displaced||login.active()||error!=null||(port==null&&readyVideo==null)||dragBottom<=0
                ||dragFull!=host.fullscreen||dragWidth<=0||dragHeight<=0||preview.getVisibility()==VISIBLE)return false;
        float scale=getWidth()/(float)dragWidth;
        if(dragFull)return Math.abs(getHeight()-scale*dragHeight)<=host.dp(5)
                &&x>=0&&x<getWidth()&&y>=0&&y<dragBottom*scale;
        if(viewportWidth<=0||viewportHeight<=0)return false;
        scale=getWidth()/(float)viewportWidth;
        return Math.abs(getHeight()-scale*viewportHeight)<=host.dp(5)
                &&x>=0&&x<stageWidth*scale&&y>=0&&y<Math.min(dragBottom,stageHeight)*scale;
    }
    void blockContent(boolean value){
        if(blocked==value)return;
        blocked=value;
        setDescendantFocusability(value?FOCUS_BLOCK_DESCENDANTS:FOCUS_AFTER_DESCENDANTS);
        setImportantForAccessibility(value?IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS:IMPORTANT_FOR_ACCESSIBILITY_AUTO);
    }
    @Override public boolean dispatchTouchEvent(MotionEvent e){return !blocked&&super.dispatchTouchEvent(e);}
    int navigationInset(){return host.dp(navHeight);}
    boolean updatePlaybackPossible(){
        URI uri=Routes.parse(address);
        return shorts || (Routes.youtube(uri) && (uri.getPath().startsWith("/shorts") || Routes.id(uri,false)!=null));
    }
    boolean hideDock(){return login.active()||shorts||modal;}
    boolean dismissShortsComments(){
        if(!shortsComments||disposed||port==null)return false;
        // Consume Back only once even if the site replaced the close button.
        shortsComments=false;
        send("dismissShorts",0);
        return true;
    }
    private void detachContent(){
        WebExtension.Port old=port;
        if(old!=null){port=null;leaveDocument();old.disconnect();}
    }
    @Override public void onWindowFocusChanged(boolean focused){
        super.onWindowFocusChanged(focused);
        login.foreground(!disposed&&focused&&isShown());
    }
    @Override public void onVisibilityAggregated(boolean visible){
        super.onVisibilityAggregated(visible);
        login.foreground(!disposed&&visible&&hasWindowFocus());
    }
    private void offerLoginRetry(){
        if(disposed||!login.canOfferRetry()||error!=null||loginHint!=null)return;
        // Never replace a live challenge or reload because the user switched apps.
        loginHint=new LinearLayout(host);
        loginHint.setGravity(Gravity.CENTER);
        loginHint.setBackgroundColor(host.bg());
        Button retry=new Button(host);retry.setText(host.getString(R.string.system_login));
        retry.setOnClickListener(v->load(Routes.LOGIN));
        Button wait=new Button(host);wait.setText(host.getString(R.string.system_wait));
        wait.setOnClickListener(v->login.dismissRetry());
        loginHint.addView(retry);loginHint.addView(wait);
        addView(loginHint,new LayoutParams(-1,-2,Gravity.BOTTOM));
    }
    private void openLoginInTab(URI uri){
        if(!Routes.loginDocument(uri))return;
        int at=navigation;
        host.main.post(()->{
            if(!disposed&&at==navigation)load(uri.toASCIIString());
        });
    }
    private void loginFailure(WebRequestError e){
        String detail=switch(e.code){
            case WebRequestError.ERROR_REDIRECT_LOOP -> host.getString(R.string.system_loop);
            case WebRequestError.ERROR_UNKNOWN_HOST,WebRequestError.ERROR_OFFLINE ->
                host.getString(R.string.system_load);
            case WebRequestError.ERROR_NET_TIMEOUT,WebRequestError.ERROR_NET_RESET,
                 WebRequestError.ERROR_NET_INTERRUPT,WebRequestError.ERROR_CONNECTION_REFUSED ->
                host.getString(R.string.system_load);
            case WebRequestError.ERROR_SECURITY_SSL,WebRequestError.ERROR_SECURITY_BAD_CERT,
                 WebRequestError.ERROR_BAD_HSTS_CERT -> host.getString(R.string.system_secure);
            default -> host.getString(R.string.system_load);
        };
        loginFailure(detail,Integer.toString(e.code));
    }
    private void loginFailure(String detail,String code){
        final int at=navigation;
        post(()->{
            if(disposed||at!=navigation||!login.active())return;
            login.dismissRetry();
            showError("YouTube · "+host.getString(R.string.system_login)+"\n\n"+detail+"\n\n"+code,true);
        });
    }
    boolean leaveLoginError(){
        if(!loginError)return false;
        if(watch)host.closeVideo();else load(Routes.HOME);
        return true;
    }
    private void clearError(){
        loginError=false;
        if(error!=null){removeView(error);error=null;}
    }
    void showError(String message){
        showError(message,false);
    }
    private void showError(String message,boolean forLogin){
        if(disposed)return;
        if(watch){media=null;host.playbackLoadFailed(this);}
        if(preview!=null)preview.clear();
        clearError();
        loginError=forLogin;
        progress.setVisibility(GONE);
        error=new LinearLayout(host);error.setOrientation(LinearLayout.VERTICAL);error.setGravity(Gravity.CENTER);
        error.setPadding(host.dp(24),0,host.dp(24),0);error.setBackgroundColor(host.bg());error.setClickable(true);
        TextView text=new TextView(host);text.setTextColor(host.dark()?Color.WHITE:0xff191919);text.setGravity(Gravity.CENTER);
        text.setTextSize(TypedValue.COMPLEX_UNIT_SP,16);text.setText(message);text.setPadding(0,0,0,host.dp(12));
        error.addView(text);
        Button retry=new Button(host);retry.setText(forLogin?host.getString(R.string.system_login):host.getString(R.string.system_again));
        retry.setOnClickListener(v->load(forLogin?Routes.LOGIN:address.isEmpty()?Routes.HOME:address));
        error.addView(retry);
        Button back=new Button(host);back.setText(watch?host.getString(R.string.system_closeplayer):host.getString(R.string.system_home));
        back.setOnClickListener(v->{if(watch)host.closeVideo();else load(Routes.HOME);});error.addView(back);
        addView(error,new LayoutParams(-1,-1));
    }
    // Only reload the current top-level YouTube page. A watch position belongs to
    // one reload of one ID and never goes into site storage or browser history.
    private void cancelRepair(){
        if(!displaced)return;
        displaced=false;
        removeCallbacks(repairWatch);
        if(preview!=null)preview.clear();
    }
    private void restoreWatch(){
        if(!displaced||disposed||login.active()||error!=null)return;
        String url=Routes.watch(Routes.parse(address));
        if(url==null)return;
        long now=android.os.SystemClock.elapsedRealtime();
        if(lastRepair!=0&&now-lastRepair<10000){
            cancelRepair();
            detachContent();
            showError(host.getString(R.string.system_load));
            return;
        }
        JSONObject saved=watchSample;
        detachContent();
        readyVideo=null;dragBottom=0;
        load(url);
        lastRepair=now;
        if(saved!=null)prepareResume(saved,true);
    }
    private void prepareResume(JSONObject request,boolean sample){
        String id=Routes.id(Routes.parse(address),false);
        if(id==null||!id.equals(request.optString("id")))return;
        double rate=request.optDouble("rate",1);
        try{
            resumeOnce=new JSONObject().put("op","restore").put("id",id)
                .put("paused",sample?!request.optBoolean("playing"):request.optBoolean("paused"))
                .put("muted",request.optBoolean("muted"))
                .put("rate",rate>=.25&&rate<=2?rate:1).put("repeat",request.optBoolean("repeat"))
                .put("time",Math.max(0L,Math.min(604800000L,request.optLong(sample?"t":"time"))));
            resumeNavigation=navigation+1;
        }catch(org.json.JSONException invalid){resumeOnce=null;}
    }
    void refresh(JSONObject request){
        if(disposed||login.active()||error!=null||port==null||!isShown())return;
        URI current=Routes.parse(address);
        if(!Routes.youtube(current)||Routes.loginDocument(current)||current.getPath().startsWith("/shorts"))return;
        if(watch){
            String id=Routes.id(current,false);
            if(id==null||!id.equals(request.optString("id")))return;
            prepareResume(request,false);
        }
        MainActivity.trace("pull refresh watch="+watch);
        if(preview!=null)preview.begin(Routes.id(current,false));
        web.reload();
    }
    void loadFreshTrack(String url,JSONObject order){
        initialOrder=order!=null&&order.toString().length()<=1400?order:null;
        web.setActive(true);
        load(Routes.displayUrl(url,host.uiLanguage())+"&app=desktop");
    }
    void load(String url){
        if(disposed||url==null)return;
        cancelRepair();
        watchSample=null;lastRepair=0;
        url=Routes.displayUrl(url,host.uiLanguage());
        commentPending(false);
        if(watch){
            media=null;
            String next=Routes.id(Routes.parse(url),false);
            if(next!=null&&!next.equals(Routes.id(Routes.parse(address),false))){
                detachContent();
                readyVideo=null;
                dragBottom=0;
            }
        }
        resumeOnce=null;
        login.start(Routes.loginDocument(Routes.navigation(url)));
        if(!login.active())updateAddress(url);
        if(preview!=null)preview.begin(Routes.id(Routes.parse(url),false));
        clearError();progress.setVisibility(VISIBLE);progress.setProgress(7);
        // A fragment stays local. Let the watch document filter its first
        // response synchronously, even before the native port connects.
        boolean earlyShield=watch&&url.startsWith("https://www.youtube.com/watch?")
            &&url.indexOf('#')<0&&host.app.prefs.flag("ads",true);
        web.loadUri(earlyShield?url+(reservedTrack?"&app=desktop#tl-reserve":"#tl-shield"):url);
        if(reservedTrack)web.setActive(true);
    }
    boolean canActivate(){
        // Repeated metadata without decoded data means the player is
        // replacing the source. Do not transfer a stale play promise.
        return reservedTrack&&held&&filtered&&(pendingSources<2||decoded)&&
            !disposed&&port!=null&&error==null&&web.isOpen();
    }
    void activateTrack(JSONObject order){
        web.setPriorityHint(GeckoSession.PRIORITY_HIGH);
        reservedTrack=false;
        resolveAutoplay(GeckoSession.PermissionDelegate.ContentPermission.VALUE_ALLOW);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_AUTO);
        host.metadata(queuedTitle,queuedArtist);
        try{
            JSONObject message=new JSONObject().put("op","activateTrack").put("value",1);
            if(order!=null&&order.toString().length()<=1400)message.put("order",order);
            port.postMessage(message);
        }catch(Exception e){send("activateTrack",1);}
        send("resize",0);
    }
    void destroy(){
        if(disposed)return;
        disposed=true;feedState=null;checkedAddress=null;
        resolveAutoplay(GeckoSession.PermissionDelegate.ContentPermission.VALUE_DENY);
        cancelRepair();
        commentPending(false);
        login.start(false);
        if(preview!=null)preview.clear();
        detachContent();
        browser.setKeepScreenOn(false);
        if(watch&&web.isOpen()){
            web.getSettings().setSuspendMediaWhenInactive(true);
            web.stop();
            web.setPriorityHint(GeckoSession.PRIORITY_DEFAULT);
            web.setActive(false);
        }
        browser.releaseSession();
        if(web.isOpen())web.close();
        media=null;
    }
}

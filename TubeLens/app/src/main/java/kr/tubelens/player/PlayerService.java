package kr.tubelens.player;

import android.app.*;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.content.res.Resources;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.*;
import java.lang.ref.WeakReference;

/** Publishes only the active player to Android's media controls. All calls are on the UI thread. */
public final class PlayerService extends Service {
    private static final int ID=105;
    private static final long PLAYLIST_TRANSITION_MS=18000L;
    private static final String CHANNEL="playback";
    private static final String BACK="kr.tubelens.community.BACK_10";
    private static final String AHEAD="kr.tubelens.community.AHEAD_10";
    private static WeakReference<MainActivity> owner=new WeakReference<>(null);
    private static PlayerService current;
    private final AppLanguage.LegacyResources languageResources=new AppLanguage.LegacyResources();
    private final Handler loop=new Handler(Looper.getMainLooper());
    private MediaSession session;
    private AudioManager audio;
    private AudioFocusRequest focus;
    private PowerManager.WakeLock lock;
    private boolean focused,playing,waitingForMedia;
    private long playlistTransitionUntil;
    private String title="",artist="",language="";
    private long duration;
    private android.graphics.Bitmap cover;
    private boolean hasMeta;
    private int lastStatus;
    private final Runnable renew=new Runnable(){
        @Override public void run(){
            if(!playing || owner.get()==null)return;
            lock.acquire(15*60_000L);
            loop.postDelayed(this,12*60_000L);
        }
    };
    // Only expire a load that never produced playable media. A paused video
    // still needs its MediaSession, but no wake lock or audio focus.
    private final Runnable loadTimeout=()->{
        waitingForMedia=false;
        MainActivity client=owner.get();
        if(client==null||(!playing&&!client.mediaReady))stopSelf();
    };
    private final Runnable resumeTimeout=()->{
        if(!playing)releaseAudio();
    };
    private final Runnable playlistTransitionExpired=()->{
        clearPlaylistTransition();
        if(!playing){
            releaseAudio();
            MainActivity client=owner.get();
            if(client!=null)publish(client);
        }
    };
    static void beginPlaylistTransition(MainActivity client){
        PlayerService service=current;
        if(service==null||owner.get()!=client||client.visible||client.ad||
           !service.playing||!service.focused||!service.lock.isHeld()||
           service.playlistTransitionUntil!=0)return;
        PowerManager power=service.getSystemService(PowerManager.class);
        if(power==null||power.isInteractive())return;
        // Keep the resources already owned by this player through a short
        // track handoff. Repeated status samples cannot prolong the deadline.
        service.playlistTransitionUntil=SystemClock.elapsedRealtime()+PLAYLIST_TRANSITION_MS;
        service.loop.postDelayed(service.playlistTransitionExpired,PLAYLIST_TRANSITION_MS);
    }
    static void cancelPlaylistTransition(MainActivity client){
        PlayerService service=current;
        if(service==null||owner.get()!=client||service.playlistTransitionUntil==0)return;
        service.playlistTransitionExpired.run();
    }
    static void confirmPlaylistTransition(MainActivity client){
        PlayerService service=current;
        if(service!=null&&owner.get()==client&&service.playlistTransitionUntil!=0)
            service.clearPlaylistTransition();
    }
    private boolean holdingPlaylistAudio(){
        return playlistTransitionUntil>SystemClock.elapsedRealtime();
    }
    private void clearPlaylistTransition(){
        playlistTransitionUntil=0;
        loop.removeCallbacks(playlistTransitionExpired);
    }
    static void connect(MainActivity client) {
        owner=new WeakReference<>(client);
        if(current!=null){current.publish(client);return;}
        try{
            client.startForegroundService(new Intent(client,PlayerService.class));
        }catch(RuntimeException ex){ MainActivity.trace("FG denied "+ex.getClass().getSimpleName()); }
    }
    static void publishFrom(MainActivity client){
        if(owner.get()!=client)return;
        if(current!=null)current.publish(client);
        else if(client.visible && (client.playing||client.mediaReady))connect(client);
    }
    static void detach(MainActivity client) {
        if(owner.get()!=client)return;
        owner.clear();
        if(current!=null){
            current.releaseAudio();
            if(current.session!=null)current.session.setActive(false);
        }
        client.stopService(new Intent(client,PlayerService.class));
    }
    static void command(String cmd,long at){
        MainActivity m=owner.get();
        if(m==null){if(current!=null)current.stopSelf();return;}
        if(cmd.equals("stop"))m.closeVideo();
        else if(cmd.equals("seek"))m.seek(at);
        else if("play".equals(cmd)){
            // Media buttons and the lock screen can resume a background player.
            // Obtain focus before asking Gecko to emit any audio.
            if(current==null||!current.acquireFocus())return;
            if(!current.playing){
                current.loop.removeCallbacks(current.resumeTimeout);
                current.loop.postDelayed(current.resumeTimeout,5000L);
            }
            m.transport(true);
        }else if("pause".equals(cmd)){
            if(current!=null&&(!current.playing||current.playlistTransitionUntil!=0)){
                current.releaseAudio();
                current.publish(m);
            }
            m.transport(false);
        }
    }
    private static void jump(int seconds){
        MainActivity m=owner.get();
        if(m!=null && m.duration>0 && !m.ad)m.jump(seconds);
    }
    @Override public Resources getResources(){
        Resources original=super.getResources();
        LensApplication app=(LensApplication)getApplication();
        return languageResources==null||app==null?original:languageResources.get(getBaseContext(),app.prefs,original);
    }
    @Override public void onCreate(){
        super.onCreate();
        current=this;
        audio=getSystemService(AudioManager.class);
        lock=getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"TubeLens:Playback");
        lock.setReferenceCounted(false);
        focus=new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_MOVIE).build())
            // Let Android lower only this player's sound during short notifications.
            // Samsung SystemUI issues GAIN_TRANSIENT_MAY_DUCK for notification tones.
            .setWillPauseWhenDucked(false)
            .setOnAudioFocusChangeListener(change->{
                if((playing||focused) && requiresPause(change))command("pause",0);
            },loop).build();
        NotificationManager nm=getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL,getString(R.string.system_video),NotificationManager.IMPORTANCE_LOW));
        session=new MediaSession(this,getString(R.string.app_name));
        session.setSessionActivity(open());
        session.setCallback(new MediaSession.Callback(){
            @Override public void onPlay(){command("play",0);}
            @Override public void onPause(){command("pause",0);}
            @Override public void onStop(){command("stop",0);}
            @Override public void onSeekTo(long pos){command("seek",pos);}
            @Override public void onRewind(){jump(-10);}
            @Override public void onFastForward(){jump(10);}
            @Override public void onCustomAction(String action,Bundle extras){
                if(BACK.equals(action))jump(-10);
                else if(AHEAD.equals(action))jump(10);
            }
        },loop);
        startMedia();
        MainActivity client=owner.get();
        if(client!=null)publish(client);else stopSelf();
    }
    static boolean requiresPause(int focusChange){
        return focusChange==AudioManager.AUDIOFOCUS_LOSS || focusChange==AudioManager.AUDIOFOCUS_LOSS_TRANSIENT;
    }
    private PendingIntent open(){
        return PendingIntent.getActivity(this,900,new Intent(this,MainActivity.class).setAction("kr.tubelens.community.EXPAND")
                     .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
    }
    private PendingIntent action(String action) {
        return PendingIntent.getService(this,action.hashCode(),new Intent(this,PlayerService.class).setAction(action),
                         PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
    }
    private String displayTitle(){return title.isEmpty()?getString(R.string.app_name):title;}
    private String displayArtist(){return artist.isEmpty()?getString(R.string.app_name):artist;}
    private Notification notification(){
        boolean activeAudio=playing||holdingPlaylistAudio();
        // One media notification for the Android player and Samsung Now bar. Let
        // the system decide visibility according to the user's lock-screen settings.
        Notification.Builder b=new Notification.Builder(this,CHANNEL)
            .setSmallIcon(R.drawable.ic_stat).setContentTitle(displayTitle()).setContentText(displayArtist())
            .setContentIntent(open()).setOnlyAlertOnce(true).setShowWhen(false).setOngoing(activeAudio)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .addAction(new Notification.Action.Builder(activeAudio?android.R.drawable.ic_media_pause:android.R.drawable.ic_media_play,
                       activeAudio?getString(R.string.system_pause):getString(R.string.system_play),action(activeAudio?"pause":"play")).build())
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_menu_close_clear_cancel,
                       getString(R.string.system_closeplayer),action("stop")).build())
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0,1));
        if(Build.VERSION.SDK_INT>=31)b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        if(cover!=null)b.setLargeIcon(cover);
        return b.build();
    }
    private void startMedia(){
        startForeground(ID,notification(),ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
    }
    private boolean acquireFocus(){
        if(!focused)focused=audio.requestAudioFocus(focus)==AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
        return focused;
    }
    private void releaseAudio(){
        clearPlaylistTransition();
        loop.removeCallbacks(resumeTimeout);
        loop.removeCallbacks(renew);
        if(lock.isHeld())lock.release();
        if(focused)audio.abandonAudioFocusRequest(focus);
        focused=false;
    }
    private void publish(MainActivity app){
        if(session==null)return;
        String nextLanguage=getResources().getConfiguration().getLocales().toLanguageTags();
        boolean languageChanged=!nextLanguage.equals(language);
        language=nextLanguage;
        boolean next=app.playing;
        boolean changed=next!=playing;
        boolean meta=languageChanged || !hasMeta || cover!=app.cover || duration!=app.duration || !title.equals(app.title) || !artist.equals(app.artist);
        playing=next;
        // Gecko's first play callback can precede playable media and be
        // followed by a pause or an empty metadata sample. The activity
        // confirms the expected track only after its playback progresses.
        if(app.ad||app.visible){
            if(!playing&&playlistTransitionUntil!=0)releaseAudio();
            else clearPlaylistTransition();
        }
        boolean handoff=!playing&&holdingPlaylistAudio();
        if(!playing&&!handoff&&playlistTransitionUntil!=0)releaseAudio();
        boolean playable=playing||app.mediaReady||handoff;
        if(playable){
            if(waitingForMedia)loop.removeCallbacks(loadTimeout);
            waitingForMedia=false;
        }else if(!waitingForMedia){
            releaseAudio();
            waitingForMedia=true;
            loop.postDelayed(loadTimeout,90_000L);
        }
        if(changed){
            if(playing){
                loop.removeCallbacks(resumeTimeout);
                if(!acquireFocus()){command("pause",0);}
                else{
                    loop.removeCallbacks(renew);
                    renew.run();
                }
            }else if(handoff){
                loop.removeCallbacks(renew);
            }else{
                releaseAudio();
            }
            MainActivity.trace("service playing="+playing+" focus="+focused+" wake="+lock.isHeld());
        }
        if(meta){
            title=app.title;artist=app.artist;duration=app.duration;cover=app.cover;hasMeta=true;
            MediaMetadata.Builder b=new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE,displayTitle())
                 .putString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE,displayTitle())
                 .putString(MediaMetadata.METADATA_KEY_ARTIST,displayArtist())
                 .putString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE,displayArtist());
            if(duration>0)b.putLong(MediaMetadata.METADATA_KEY_DURATION,duration);
            if(cover!=null)b.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART,cover);
            session.setMetadata(b.build());
        }
        long actions=PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_STOP;
        PlaybackState.Builder state=new PlaybackState.Builder();
        if(duration>0 && !app.ad){
            actions|=PlaybackState.ACTION_SEEK_TO|PlaybackState.ACTION_REWIND|PlaybackState.ACTION_FAST_FORWARD;
            state.addCustomAction(BACK,getString(R.string.system_rewind),R.drawable.back10)
                 .addCustomAction(AHEAD,getString(R.string.system_forward),R.drawable.ahead10);
        }
        int status=handoff||playing&&app.buffering?PlaybackState.STATE_BUFFERING:
                playing?PlaybackState.STATE_PLAYING:PlaybackState.STATE_PAUSED;
        session.setPlaybackState(state.setActions(actions)
            .setState(status,app.position,status==PlaybackState.STATE_PLAYING?app.rate:0,
                    SystemClock.elapsedRealtime()).build());
        if(session.isActive()!=playable)session.setActive(playable);
        if(meta||changed||status!=lastStatus)updateMediaNotification();
        lastStatus=status;
    }
    // Only our MediaStyle notification with an active MediaSession token. Android exempts
    // media session notifications from POST_NOTIFICATIONS. No general notifications are sent.
    @android.annotation.SuppressLint("NotificationPermission")
    private void updateMediaNotification(){
        getSystemService(NotificationManager.class).notify(ID,notification());
    }
    @Override public int onStartCommand(Intent intent,int flags,int startId){
        String key=intent==null?null:intent.getAction();
        if("play".equals(key)||"pause".equals(key)||"stop".equals(key))command(key,0);
        return START_NOT_STICKY;
    }
    @Override public void onDestroy(){
        loop.removeCallbacksAndMessages(null);
        releaseAudio();
        if(session!=null){session.setActive(false);session.release();session=null;}
        if(current==this)current=null;
        stopForeground(STOP_FOREGROUND_REMOVE);
        getSystemService(NotificationManager.class).cancel(ID);
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent){return null;}
}

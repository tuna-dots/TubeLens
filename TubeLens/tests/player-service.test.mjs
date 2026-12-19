import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {test} from 'node:test';

const service = new URL('../app/src/main/java/kr/tubelens/player/PlayerService.java', import.meta.url);
const javaHome = process.env.JAVA_HOME;

test('PlayerService retains a paused session and scopes audio resources to playback', {
  skip: javaHome ? false : 'Set JAVA_HOME to a JDK 17 or later',
}, () => {
  const scratch = mkdtempSync(join(tmpdir(), 'tubelens-player-test-'));
  try {
    const sources = [];
    for (const [name, body] of Object.entries(stubs)) {
      const boundary = name.lastIndexOf('.');
      const path = `${name.replaceAll('.', '/')}.java`;
      const file = join(scratch, path);
      mkdirSync(dirname(file), {recursive: true});
      writeFileSync(file, `package ${name.slice(0, boundary)};\n${body}`);
      sources.push(path);
    }
    copyFileSync(service, join(scratch, 'PlayerService.java'));
    run('javac', ['--release', '17', '-encoding', 'UTF-8', '-d', 'classes', ...sources, 'PlayerService.java']);
    run('java', ['-cp', 'classes', 'kr.tubelens.player.PlayerServiceTest']);
  } finally {
    rmSync(scratch, {recursive: true, force: true});
  }

  function run(tool, args) {
    const binary = join(javaHome, 'bin', tool + (process.platform === 'win32' ? '.exe' : ''));
    const result = spawnSync(binary, args, {cwd: scratch, encoding: 'utf8', timeout: 30_000, windowsHide: true});
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  }
});

// Only observable platform behavior used by PlayerService is modeled here.
const stubs = {
  'android.annotation.SuppressLint': 'public @interface SuppressLint { String[] value(); }',
  'android.graphics.Bitmap': 'public class Bitmap {}',
  'android.os.Bundle': 'public class Bundle {}',
  'android.os.IBinder': 'public interface IBinder {}',
  'android.os.Build': 'public class Build { public static class VERSION { public static final int SDK_INT = 36; } }',
  'android.os.Looper': 'public class Looper { public static Looper getMainLooper() { return new Looper(); } }',
  'android.os.SystemClock': 'public class SystemClock { public static long elapsedRealtime() { return Handler.now; } }',
  'android.os.Handler': `
    import java.util.*;
    public class Handler {
      public static long now;
      private record Task(Handler handler, Runnable work, long due, long order) {}
      private static long order;
      private static final Queue<Task> queue = new PriorityQueue<>(
          Comparator.comparingLong(Task::due).thenComparingLong(Task::order));
      public Handler(Looper looper) {}
      public boolean postDelayed(Runnable work, long delay) {
        queue.add(new Task(this, work, now + delay, order++));
        return true;
      }
      public void removeCallbacks(Runnable work) {
        queue.removeIf(t -> t.handler == this && t.work == work);
      }
      public void removeCallbacksAndMessages(Object token) { queue.removeIf(t -> t.handler == this); }
      public static boolean hasPendingWork() { return !queue.isEmpty(); }
      public static void advance(long millis) {
        long until = now + millis;
        while (!queue.isEmpty() && queue.peek().due <= until) {
          Task task = queue.remove();
          now = task.due;
          task.work.run();
        }
        now = until;
      }
    }`,
  'android.os.PowerManager': `
    public class PowerManager {
      public static final int PARTIAL_WAKE_LOCK = 1;
      public final WakeLock lock = new WakeLock();
      public boolean interactive = true;
      public boolean isInteractive() { return interactive; }
      public WakeLock newWakeLock(int type, String tag) { return lock; }
      public static class WakeLock {
        private long expires;
        public void setReferenceCounted(boolean enabled) {}
        public void acquire(long timeout) { expires = Handler.now + timeout; }
        public boolean isHeld() { return expires > Handler.now; }
        public void release() { expires = 0; }
      }
    }`,
  'android.os.LocaleList': 'public class LocaleList { public String toLanguageTags() { return "en"; } }',
  'android.content.Context': `
    import android.content.res.Resources;
    public class Context {
      public Resources getResources() { return new Resources(); }
      public Context getBaseContext() { return this; }
    }`,
  'android.content.res.Configuration': `
    import android.os.LocaleList;
    public class Configuration { public LocaleList getLocales() { return new LocaleList(); } }`,
  'android.content.res.Resources': `
    public class Resources { public Configuration getConfiguration() { return new Configuration(); } }`,
  'android.content.Intent': `
    public class Intent {
      public static final int FLAG_ACTIVITY_SINGLE_TOP = 1;
      private String action;
      public Intent(Object context, Class<?> target) {}
      public Intent setAction(String name) { action = name; return this; }
      public String getAction() { return action; }
      public Intent addFlags(int flags) { return this; }
    }`,
  'android.content.pm.ServiceInfo': 'public class ServiceInfo { public static final int FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK = 2; }',
  'android.media.AudioAttributes': `
    public class AudioAttributes {
      public static final int USAGE_MEDIA = 1, CONTENT_TYPE_MOVIE = 3;
      public static class Builder {
        public Builder setUsage(int usage) { return this; }
        public Builder setContentType(int type) { return this; }
        public AudioAttributes build() { return new AudioAttributes(); }
      }
    }`,
  'android.media.AudioFocusRequest': `
    import android.os.Handler;
    import java.util.function.IntConsumer;
    public class AudioFocusRequest {
      IntConsumer listener;
      public void change(int value) { listener.accept(value); }
      public static class Builder {
        public Builder(int gain) {}
        public Builder setAudioAttributes(AudioAttributes attributes) { return this; }
        public Builder setWillPauseWhenDucked(boolean pause) { return this; }
        private final AudioFocusRequest request = new AudioFocusRequest();
        public Builder setOnAudioFocusChangeListener(IntConsumer listener, Handler handler) {
          request.listener = listener;
          return this;
        }
        public AudioFocusRequest build() { return request; }
      }
    }`,
  'android.media.AudioManager': `
    public class AudioManager {
      public static final int AUDIOFOCUS_GAIN = 1, AUDIOFOCUS_LOSS = -1, AUDIOFOCUS_LOSS_TRANSIENT = -2;
      public static final int AUDIOFOCUS_REQUEST_GRANTED = 1, AUDIOFOCUS_REQUEST_FAILED = 0;
      public int requests, releases;
      public boolean allow = true, held;
      public AudioFocusRequest current;
      public void loseFocus() { current.change(AUDIOFOCUS_LOSS_TRANSIENT); }
      public int requestAudioFocus(AudioFocusRequest request) {
        requests++;
        current = request;
        held = allow;
        return allow ? AUDIOFOCUS_REQUEST_GRANTED : AUDIOFOCUS_REQUEST_FAILED;
      }
      public int abandonAudioFocusRequest(AudioFocusRequest request) {
        releases++;
        held = false;
        return AUDIOFOCUS_REQUEST_GRANTED;
      }
    }`,
  'android.media.MediaMetadata': `
    public class MediaMetadata {
      public static final String METADATA_KEY_TITLE = "title", METADATA_KEY_DISPLAY_TITLE = "display_title",
          METADATA_KEY_ARTIST = "artist", METADATA_KEY_DISPLAY_SUBTITLE = "subtitle",
          METADATA_KEY_DURATION = "duration", METADATA_KEY_ALBUM_ART = "art";
      public static class Builder {
        public Builder putString(String key, String value) { return this; }
        public Builder putLong(String key, long value) { return this; }
        public Builder putBitmap(String key, android.graphics.Bitmap value) { return this; }
        public MediaMetadata build() { return new MediaMetadata(); }
      }
    }`,
  'android.media.session.PlaybackState': `
    public record PlaybackState(int state) {
      public static final int STATE_NONE = 0, STATE_PAUSED = 2, STATE_PLAYING = 3, STATE_BUFFERING = 6;
      public static final long ACTION_STOP = 1, ACTION_PAUSE = 2, ACTION_PLAY = 4, ACTION_REWIND = 8,
          ACTION_FAST_FORWARD = 64, ACTION_SEEK_TO = 256, ACTION_PLAY_PAUSE = 512;
      public static class Builder {
        private int state;
        public Builder setActions(long actions) { return this; }
        public Builder addCustomAction(String id, String label, int icon) { return this; }
        public Builder setState(int state, long position, float rate, long updated) {
          this.state = state;
          return this;
        }
        public PlaybackState build() { return new PlaybackState(state); }
      }
    }`,
  'android.media.session.MediaSession': `
    import android.app.PendingIntent;
    import android.media.MediaMetadata;
    import android.os.*;
    public class MediaSession {
      public static MediaSession latest;
      public boolean active, released;
      public Callback callback;
      public PlaybackState state;
      public MediaSession(Object context, String tag) { latest = this; }
      public void setSessionActivity(PendingIntent intent) {}
      public void setMetadata(MediaMetadata metadata) {}
      public void setCallback(Callback callback, Handler handler) { this.callback = callback; }
      public void setPlaybackState(PlaybackState state) { this.state = state; }
      public Object getSessionToken() { return this; }
      public boolean isActive() { return active; }
      public void setActive(boolean active) { this.active = active; }
      public void release() { released = true; }
      public abstract static class Callback {
        public void onPlay() {}
        public void onPause() {}
        public void onStop() {}
        public void onSeekTo(long position) {}
        public void onRewind() {}
        public void onFastForward() {}
        public void onCustomAction(String action, Bundle extras) {}
      }
    }`,
  'android.app.NotificationChannel': 'public record NotificationChannel(String id, String name, int importance) {}',
  'android.app.NotificationManager': `
    public class NotificationManager {
      public static final int IMPORTANCE_LOW = 2;
      public Notification posted;
      public void createNotificationChannel(NotificationChannel channel) {}
      public void notify(int id, Notification notification) { posted = notification; }
      public void cancel(int id) { posted = null; }
    }`,
  'android.app.Notification': `
    public class Notification {
      public static final int FOREGROUND_SERVICE_IMMEDIATE = 1;
      public static final String CATEGORY_TRANSPORT = "transport";
      public static class Builder {
        public Builder(Object context, String channel) {}
        public Builder setSmallIcon(int icon) { return this; }
        public Builder setContentTitle(String title) { return this; }
        public Builder setContentText(String text) { return this; }
        public Builder setContentIntent(PendingIntent intent) { return this; }
        public Builder setOnlyAlertOnce(boolean once) { return this; }
        public Builder setShowWhen(boolean show) { return this; }
        public Builder setOngoing(boolean ongoing) { return this; }
        public Builder setCategory(String category) { return this; }
        public Builder setForegroundServiceBehavior(int behavior) { return this; }
        public Builder setLargeIcon(android.graphics.Bitmap icon) { return this; }
        public Builder addAction(Action action) { return this; }
        public Builder setStyle(MediaStyle style) { return this; }
        public Notification build() { return new Notification(); }
      }
      public static class Action {
        public static class Builder {
          public Builder(int icon, String label, PendingIntent intent) {}
          public Action build() { return new Action(); }
        }
      }
      public static class MediaStyle {
        public MediaStyle setMediaSession(Object token) { return this; }
        public MediaStyle setShowActionsInCompactView(int... actions) { return this; }
      }
    }`,
  'android.app.PendingIntent': `
    import android.content.Intent;
    public class PendingIntent {
      public static final int FLAG_IMMUTABLE = 1, FLAG_UPDATE_CURRENT = 2;
      public static PendingIntent getActivity(Object context, int id, Intent intent, int flags) { return new PendingIntent(); }
      public static PendingIntent getService(Object context, int id, Intent intent, int flags) { return new PendingIntent(); }
    }`,
  'android.app.Application': 'public class Application extends android.content.Context {}',
  'android.app.Service': `
    import android.content.Context;
    import android.content.Intent;
    import android.media.AudioManager;
    import android.os.*;
    public abstract class Service extends Context {
      public Application getApplication() { return application; }
      private final Application application = new kr.tubelens.player.LensApplication();
      public static final int STOP_FOREGROUND_REMOVE = 1, STOP_FOREGROUND_DETACH = 2, START_NOT_STICKY = 2;
      public static Service running;
      public final AudioManager audio = new AudioManager();
      public final PowerManager power = new PowerManager();
      public final NotificationManager notifications = new NotificationManager();
      public boolean foreground;
      public void onCreate() {}
      public void onDestroy() {}
      public int onStartCommand(Intent intent, int flags, int startId) { return START_NOT_STICKY; }
      public abstract IBinder onBind(Intent intent);
      public void stopSelf() {
        running = null;
        onDestroy();
      }
      public void startForeground(int id, Notification notification, int type) {
        foreground = true;
        notifications.notify(id, notification);
      }
      public void stopForeground(int flags) { foreground = false; }
      public String getString(int id) { return "TubeLens"; }
      public <T> T getSystemService(Class<T> type) {
        if (type == AudioManager.class) return type.cast(audio);
        if (type == PowerManager.class) return type.cast(power);
        if (type == NotificationManager.class) return type.cast(notifications);
        throw new AssertionError(type);
      }
    }`,
  'android.R': `public class R {
    public static class drawable { public static final int ic_media_pause = 1, ic_media_play = 2, ic_menu_close_clear_cancel = 3; }
  }`,
  'kr.tubelens.player.R': `class R {
    static class string { static final int app_name=1,system_video=2,system_play=3,system_pause=4,system_closeplayer=5,system_rewind=6,system_forward=7; }
    static class drawable { static final int ic_stat = 1, back10 = 2, ahead10 = 3; }
  }`,
  'kr.tubelens.player.LensApplication': `
    public class LensApplication extends android.app.Application {
      final Preferences prefs = new Preferences();
    }`,
  'kr.tubelens.player.Preferences': 'class Preferences {}',
  'kr.tubelens.player.AppLanguage': `
    import android.content.Context;
    import android.content.res.Resources;
    final class AppLanguage {
      static final class LegacyResources {
        Resources get(Context base, Preferences preferences, Resources original) { return original; }
      }
    }`,
  'kr.tubelens.player.MainActivity': `
    import android.app.Service;
    import android.content.Intent;
    class MainActivity {
      boolean playing, visible = true, ad, mediaReady = true, buffering;
      long position, duration = 90_000;
      float rate = 1;
      String title = "Video", artist = "Channel";
      android.graphics.Bitmap cover;
      int playCommands;
      void startForegroundService(Intent intent) {
        Service service = new PlayerService();
        Service.running = service;
        service.onCreate();
        if (Service.running == service) service.onStartCommand(intent, 0, 1);
      }
      void stopService(Intent intent) { if (Service.running != null) Service.running.stopSelf(); }
      void closeVideo() { PlayerService.detach(this); }
      void transport(boolean play) {
        if (play) {
          if (!Service.running.audio.held) throw new AssertionError("Play transport received without focus");
          playCommands++;
        }
      }
      void seek(long at) {}
      void jump(int seconds) {}
      static void trace(String message) {}
      void reportPlaying(boolean next) {
        playing = next;
        PlayerService.publishFrom(this);
      }
    }`,
  'kr.tubelens.player.PlayerServiceTest': `
    import android.app.Service;
    import android.media.session.*;
    import android.os.Handler;
    public class PlayerServiceTest {
      public static void main(String[] args) {
        MainActivity player = new MainActivity();
        PlayerService.connect(player);
        Service service = Service.running;
        MediaSession session = MediaSession.latest;
        paused(service, session, "A ready video at 0 ms");

        player.buffering = true;
        player.reportPlaying(true);
        check(session.state.state() == PlaybackState.STATE_BUFFERING, "Unready playback must not advance the clock");
        player.buffering = false;
        player.reportPlaying(true);
        check(session.state.state() == PlaybackState.STATE_PLAYING, "Ready media starts the clock");
        check(service.audio.held && service.power.lock.isHeld(), "Playback needs focus and wake lock");
        player.position = 30_000;
        player.reportPlaying(false);
        paused(service, session, "Immediately after pause");
        player.visible = false;
        Handler.advance(11 * 60_000L);
        paused(service, session, "After 11 minutes");
        Handler.advance(60 * 60_000L);
        paused(service, session, "After another hour");

        int requests = service.audio.requests;
        session.callback.onPlay();
        check(player.playCommands == 1 && service.audio.requests == requests + 1,
            "Resuming requests focus before issuing play");
        player.reportPlaying(true);
        check(service.audio.requests == requests + 1 && service.power.lock.isHeld(),
            "Confirmed playback reuses the existing focus request");
        check(session.state.state() == PlaybackState.STATE_PLAYING, "Session should publish confirmed playback");
        player.reportPlaying(false);

        service.audio.allow = false;
        requests = service.audio.requests;
        session.callback.onPlay();
        check(service.audio.requests == requests + 1 && player.playCommands == 1, "Focus denial prevents play");
        paused(service, session, "After focus denial");

        service.audio.allow = true;
        int releases = service.audio.releases;
        session.callback.onPlay();
        check(player.playCommands == 2 && service.audio.held, "Resume starts with focus");
        Handler.advance(10_000L);
        check(service.audio.releases == releases + 1, "A resume with no confirmation releases focus within 10 seconds");
        paused(service, session, "After an unconfirmed resume");

        player.reportPlaying(true);
        PlayerService.beginPlaylistTransition(player);
        player.reportPlaying(false);
        paused(service, session, "A different visible app does not prove screen lock");

        service.power.interactive = false;
        player.reportPlaying(true);
        requests = service.audio.requests;
        PlayerService.beginPlaylistTransition(player);
        player.reportPlaying(true);
        Handler.advance(1500L);
        player.reportPlaying(false);
        check(session.state.state() == PlaybackState.STATE_BUFFERING, "Handoff publishes buffering");
        check(service.audio.held && service.power.lock.isHeld(), "Handoff retains playback resources");
        player.reportPlaying(true);
        check(service.audio.requests == requests && service.power.lock.isHeld(), "The next track reuses focus");
        player.mediaReady = false;
        player.reportPlaying(false);
        Handler.advance(12900L);
        check(session.state.state() == PlaybackState.STATE_BUFFERING, "Transient play and metadata gaps do not end a handoff");
        check(service.audio.held && service.power.lock.isHeld(), "Playback resources survive the original six-second deadline");
        player.mediaReady = true;
        player.reportPlaying(true);
        PlayerService.confirmPlaylistTransition(player);
        check(service.audio.requests == requests, "Confirming the next track preserves existing focus");
        Handler.advance(5000L);
        check(service.audio.held, "Expired handoff leaves confirmed playback active");

        PlayerService.beginPlaylistTransition(player);
        Handler.advance(16500L);
        PlayerService.beginPlaylistTransition(player);
        player.reportPlaying(false);
        Handler.advance(1499L);
        check(service.audio.held && service.power.lock.isHeld(), "Hold remains active just before its deadline");
        Handler.advance(1L);
        paused(service, session, "An unconfirmed handoff times out without extension");

        player.reportPlaying(true);
        PlayerService.beginPlaylistTransition(player);
        player.reportPlaying(false);
        session.callback.onPause();
        paused(service, session, "Media button pause cancels the handoff immediately");

        player.reportPlaying(true);
        PlayerService.beginPlaylistTransition(player);
        player.reportPlaying(false);
        service.audio.loseFocus();
        paused(service, session, "Focus loss cancels the handoff immediately");

        player.reportPlaying(true);
        PlayerService.beginPlaylistTransition(player);
        player.reportPlaying(false);
        PlayerService.cancelPlaylistTransition(player);
        paused(service, session, "Explicit cancellation clears the handoff immediately");

        player.reportPlaying(true);
        PlayerService.beginPlaylistTransition(player);
        player.reportPlaying(false);
        session.callback.onStop();
        check(Service.running == null && !service.foreground, "Stop ends foreground service");
        check(session.released && !session.isActive(), "Stop releases the session");
        check(!service.audio.held && !service.power.lock.isHeld(), "Stop releases audio and wake lock");
        check(service.notifications.posted == null && !Handler.hasPendingWork(), "Stop clears notification and timers");
      }

      private static void paused(Service service, MediaSession session, String at) {
        check(Service.running == service && session.isActive() && !session.released, at + ": active session");
        check(session.state.state() == PlaybackState.STATE_PAUSED, at + ": paused playback state");
        check(!service.audio.held && !service.power.lock.isHeld(), at + ": released audio and wake lock");
      }

      private static void check(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
      }
    }`,
};

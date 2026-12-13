package kr.tubelens.player;

import android.app.KeyguardManager;
import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.os.*;
import java.util.concurrent.atomic.AtomicLong;

/**
 * A bounded, debug-only shell operation. No data, permissions or app intents cross
 * the boundary. This runs in a separate process without the browser or account.
 * Keeping the caller attached also avoids relying solely on a timer in a frozen
 * cached process. The command exits early on screen-off, lock or explicit stop.
 */
public final class DebugDisplay extends ContentProvider {
    static final long LEASE=30_000;
    private final AtomicLong generation=new AtomicLong();
    private PowerManager power;
    private KeyguardManager guard;
    @Override public boolean onCreate(){
        Context ctx=getContext();
        if(ctx==null)return false;
        power=ctx.getSystemService(PowerManager.class);
        guard=ctx.getSystemService(KeyguardManager.class);
        return power!=null&&guard!=null;
    }
    private boolean available(){
        return power.isInteractive()&&!guard.isKeyguardLocked()&&!guard.isDeviceLocked();
    }
    private static Bundle reply(String status){
        Bundle result=new Bundle();
        result.putString("state",status);
        return result;
    }
    @Override public Bundle call(String method,String arg,Bundle extras){
        // Provider.call needs its own caller check in addition to the manifest.
        if(Binder.getCallingUid()!=android.os.Process.SHELL_UID)throw new SecurityException("ADB shell only");
        long token=Binder.clearCallingIdentity();
        try{
            if("release".equals(method)){generation.incrementAndGet();return reply("released");}
            if(!"hold".equals(method))return reply("unsupported");
            return hold();
        }finally{Binder.restoreCallingIdentity(token);}
    }
    // Only a short ADB operation is active. There is no visible Activity on
    // which to set FLAG_KEEP_SCREEN_ON. Never acquire a wake-up or unlock flag.
    @SuppressWarnings("deprecation")
    private Bundle hold(){
        if(!available())return reply("inactive");
        if(!power.isWakeLockLevelSupported(PowerManager.SCREEN_BRIGHT_WAKE_LOCK))return reply("unsupported");
        // Android restarts the device's own inactivity timeout on release.
        // ON_AFTER_RELEASE does not wake an off screen or bypass the keyguard.
        // Do not read, edit or duplicate the user's timeout as a second lease.
        PowerManager.WakeLock request=power.newWakeLock(
                PowerManager.SCREEN_BRIGHT_WAKE_LOCK|PowerManager.ON_AFTER_RELEASE,"TubeLens:DebugDisplay");
        long deadline=SystemClock.elapsedRealtime()+LEASE;
        try{
            request.acquire(LEASE);
            long mine=generation.incrementAndGet();
            while(mine==generation.get()&&available()&&request.isHeld()){
                long remaining=deadline-SystemClock.elapsedRealtime();
                if(remaining<=0)break;
                SystemClock.sleep(Math.min(500,remaining));
            }
        }finally{
            if(request.isHeld())request.release();
        }
        return reply("finished");
    }
    @Override public Cursor query(Uri u,String[] columns,String where,String[] args,String order){return null;}
    @Override public String getType(Uri uri){return null;}
    @Override public Uri insert(Uri uri,ContentValues values){throw new UnsupportedOperationException();}
    @Override public int delete(Uri uri,String selection,String[] args){throw new UnsupportedOperationException();}
    @Override public int update(Uri uri,ContentValues values,String where,String[] args){throw new UnsupportedOperationException();}
}

package kr.tubelens.player;

import android.app.ActivityManager;
import android.os.Debug;
import android.os.Process;

/**
 * Each check is scoped to this app's own web child processes. We use PSS
 * only to choose a candidate after a swap, never to infer its death. Values
 * may be cached by Android, especially on a freshly reused preallocated tab.
 */
final class PlaylistRenderer {
    private PlaylistRenderer(){}
    private static int[] running(ActivityManager manager,String pkg){
        String prefix=pkg+":sandboxed_tab";
        int uid=Process.myUid();
        return manager.getRunningAppProcesses().stream()
            .filter(p->p.uid==uid&&p.pid>0&&p.processName!=null&&p.processName.startsWith(prefix))
            .mapToInt(p->p.pid).limit(10).toArray();
    }
    // Off the UI thread. Inconclusive observations leave the four-load
    // ceiling in effect. All observations are ephemeral, local to playback.
    static int identify(ActivityManager manager,String pkg){
        try{
            int[] pids=running(manager,pkg);
            if(pids.length==0||pids.length>=10)return 0;
            Debug.MemoryInfo[] memory=manager.getProcessMemoryInfo(pids);
            if(memory==null||pids.length!=memory.length)return 0;
            int[] pss=new int[memory.length];
            for(int i=0;i<pss.length;i++)pss[i]=memory[i].getTotalPss();
            return active(pids,pss);
        }catch(RuntimeException unavailable){return 0;}
    }
    static boolean gone(ActivityManager manager,String pkg,int previous){
        try{return absent(running(manager,pkg),previous);}
        catch(RuntimeException unavailable){return false;}
    }
    static boolean absent(int[] pids,int previous){
        if(previous<=0||pids.length==0||pids.length>=10)return false;
        for(int pid:pids)if(pid<=0||pid==previous)return false;
        return true;
    }
    static int active(int[] pids,int[] pss){
        int selected=0;
        for(int i=0;i<pids.length;i++){
            if(pss[i]<=0||pss[i]>=480*1024)return 0;
            if(pss[i]>=96*1024){
                if(selected!=0)return 0;
                selected=pids[i];
            }
        }
        return selected;
    }
}

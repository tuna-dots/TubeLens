import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {test} from 'node:test';

const service = new URL('../app/src/main/java/kr/tubelens/player/PlaylistRenderer.java', import.meta.url);
const javaHome = process.env.JAVA_HOME;

test('renderer retirement needs an unambiguous own-process reading followed by actual disappearance', {
  skip: javaHome ? false : 'Set JAVA_HOME to a JDK 17 or later',
}, () => {
  const scratch = mkdtempSync(join(tmpdir(), 'tubelens-renderer-test-'));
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
    copyFileSync(service, join(scratch, 'PlaylistRenderer.java'));
    run('javac', ['--release', '17', '-encoding', 'UTF-8', '-d', 'classes', ...sources, 'PlaylistRenderer.java']);
    run('java', ['-cp', 'classes', 'kr.tubelens.player.PlaylistRendererTest']);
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

const stubs = {
  'android.os.Process': 'public class Process {public static int myUid(){return 13;}}',
  'android.os.Debug': 'public class Debug {public static class MemoryInfo {public int total; public int getTotalPss(){return total;}}}',
  'android.app.ActivityManager': `
    import java.util.List;
    import android.os.Debug;
    public class ActivityManager {
      public static class RunningAppProcessInfo {
        public int pid,uid;
        public String processName;
        public RunningAppProcessInfo(int p,int u,String n){pid=p;uid=u;processName=n;}
      }
      public List<RunningAppProcessInfo> running;
      public List<RunningAppProcessInfo> getRunningAppProcesses(){return running;}
      public Debug.MemoryInfo[] getProcessMemoryInfo(int[] pids){
        if(pids.length!=2||pids[0]!=321||pids[1]!=322)throw new AssertionError("foreign process probe");
        Debug.MemoryInfo active=new Debug.MemoryInfo(),spare=new Debug.MemoryInfo();
        active.total=255*1024;
        spare.total=47*1024;
        return new Debug.MemoryInfo[]{active,spare};
      }
    }
  `,
  'kr.tubelens.player.PlaylistRendererTest': `
    import android.app.ActivityManager;
    import android.app.ActivityManager.RunningAppProcessInfo;
    import java.util.List;
    public class PlaylistRendererTest {
      static void check(boolean value){if(!value)throw new AssertionError();}
      public static void main(String[] ignored){
        String app="kr.tubelens.community",tab=app+":sandboxed_tab_";
        int[] pids={321,322};
        for(int[] bad:new int[][]{{500000,48000},{267000,110000},{0,160000},{48000,51000}})
          check(PlaylistRenderer.active(pids,bad)==0);
        check(PlaylistRenderer.active(pids,new int[]{230000,49000})==321);
        check(!PlaylistRenderer.absent(new int[]{},321));
        check(!PlaylistRenderer.absent(pids,0));
        check(!PlaylistRenderer.absent(pids,321));
        ActivityManager m=new ActivityManager();
        check(PlaylistRenderer.identify(m,app)==0);
        check(!PlaylistRenderer.gone(m,app,321));
        var spare=new RunningAppProcessInfo(322,13,tab+"2");
        var main=new RunningAppProcessInfo(321,13,tab+"1");
        m.running=List.of(main,spare,new RunningAppProcessInfo(323,14,tab+"3"),
          new RunningAppProcessInfo(324,13,app+":gpu"),new RunningAppProcessInfo(325,13,"different.app:sandboxed_tab"));
        check(PlaylistRenderer.identify(m,app)==321);
        check(!PlaylistRenderer.gone(m,app,321));
        m.running=List.of(spare,new RunningAppProcessInfo(326,13,tab+"6"));
        check(PlaylistRenderer.gone(m,app,321));
        m.running=List.of();
        check(!PlaylistRenderer.gone(m,app,321));
      }
    }
  `
};

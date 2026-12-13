import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
const java=new URL('../app/src/main/java/kr/tubelens/player/',import.meta.url);
test('updates choose stable Android versions without accepting arbitrary paths',()=>{
  const dir=mkdtempSync(join(tmpdir(),'tl-check-'));
  try{
    const source=join(dir,'Versions.java');
    writeFileSync(source,'package kr.tubelens.player; class Versions {public static void main(String[] args){'+
      [['android-v0.1.19','0.1.19-rc1',true],['android-v0.1.19','0.1.19',false],
       ['android-v0.1.9','0.1.10',false],['android-v0.1.20','0.1.9',true],['android-v2.0.0/..','1.0.0',false],
       ['desktop-v1.2.3','1.0.0',false],['android-v2.0.0-rc1','1.0.0',false]].map(([tag,version,result])=>
      'if(ReleaseVersion.newer("'+tag+'","'+version+'")!='+result+')throw new AssertionError();').join('\n')+'}}');
    const exe=name=>process.env.JAVA_HOME?join(process.env.JAVA_HOME,'bin',name):name;
    execFileSync(exe('javac'),['-d',dir,fileURLToPath(new URL('ReleaseVersion.java',java)),source]);
    execFileSync(exe('java'),['-cp',dir,'kr.tubelens.player.Versions']);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
test('API mode masks input and clears prior authorization and model before a credential switch',()=>{
  const read=file=>readFileSync(new URL(file+'.java',java),'utf8');
  assert.match(read('DistributionSettings'),/TYPE_TEXT_VARIATION_PASSWORD[\s\S]*FLAG_SECURE/);
  assert.match(read('DistributionSettings'),/setAccepted\(d.prefs,false\)[\s\S]*setEnabled\(false\)[\s\S]*putText\("model",""\)[\s\S]*resetTranslations\(\)[\s\S]*credentials.setApiKey\(key\)/);
  assert.doesNotMatch(read('LensApplication').split('JSONObject config()')[1],/\.apiKey\(/);
  assert.match(read('ModelGateway'),/byKey\?app.credentials.apiKey\(\):app.auth.token\(\)/);
  assert.match(read('DistributionSettings'),/resetTranslations\(\);\s*d\.app\.lastError="";\s*d\.app\.status="";/);
});
test('API credential deletion persists across reload and a failed write rolls back in memory',()=>{
  // Use the production mutation with a failing in-memory store instead of the Android Keystore.
  const source=readFileSync(new URL('Credentials.java',java),'utf8');
  const mutation=source.match(/synchronized void setApiKey\(String next\)[\s\S]*?\n    \}/)?.[0];
  assert.ok(mutation);
  const dir=mkdtempSync(join(tmpdir(),'tubelens-key-'));
  try{
    const file=join(dir,'KeyTrial.java');
    writeFileSync(file,`import java.util.*;
public class KeyTrial {
  static class JSONObject extends HashMap<String,Object>{
    Object opt(String k){return get(k);}
    @Override public Object put(String k,Object v){return v==null?remove(k):super.put(k,v);}
  }
  JSONObject memory=new JSONObject(), stored=new JSONObject();
  JSONObject state(){return memory;}
  boolean fail;
  void save() throws Exception{
    if(fail)throw new java.io.IOException();
    stored.clear();stored.putAll(memory);
  }
  void restart(){memory=new JSONObject();memory.putAll(stored);}
  ${mutation}
  public static void main(String[] args)throws Exception{
    KeyTrial t=new KeyTrial();
    t.memory.put("accounts","fixture-account");
    t.setApiKey("dummy");t.restart();
    assert "dummy".equals(t.memory.get("apiKey"));
    t.fail=true;
    try{t.setApiKey(null);throw new AssertionError();}catch(java.io.IOException expected){}
    assert "dummy".equals(t.memory.get("apiKey"));
    t.fail=false;t.setApiKey(null);t.restart();
    assert !t.memory.containsKey("apiKey") && "fixture-account".equals(t.memory.get("accounts"));
  }
}`);
    const exe=name=>process.env.JAVA_HOME?join(process.env.JAVA_HOME,'bin',name):name;
    execFileSync(exe('javac'),['-d',dir,file]);
    execFileSync(exe('java'),['-ea','-cp',dir,'KeyTrial']);
  }finally{rmSync(dir,{recursive:true,force:true});}
});

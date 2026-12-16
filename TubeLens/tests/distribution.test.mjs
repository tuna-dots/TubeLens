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
  assert.match(read('DistributionSettings'),/setItems\(names,\(dialog,i\)->prompt\(d,options\[i\]\)\)/);
  assert.match(read('LensApplication'),/clearTranslationConnection\(\)[\s\S]*resetTranslations\(\)[\s\S]*translator.resetConnection\(\)[\s\S]*credentials.setApiConnection\(endpoint, key, erase\)/);
  assert.doesNotMatch(read('LensApplication').split('JSONObject config()')[1],/\.apiKey\(/);
  assert.match(read('ModelGateway'),/endpoint == null \? app.auth.token\(\) : app.credentials.apiKey\(endpoint\)/);
});
test('the key dialog launches the selected provider in a browser without dismissing or granting consent',()=>{
  const source=readFileSync(new URL('DistributionSettings.java',java),'utf8');
  assert.match(source,/if\(!custom\)builder.setNeutralButton\(R.string.dist_api_get_key,null\)/);
  assert.match(source,/getButton\(AlertDialog.BUTTON_NEUTRAL\).setOnClickListener\(v->openKeyPage\(d,provider\)\);/);
  const body=source.split('private static void openKeyPage(')[1].split('private static void confirm(')[0];
  assert.match(body,/Intent.makeMainSelectorActivity\(Intent.ACTION_MAIN,Intent.CATEGORY_APP_BROWSER\)\s*\.setAction\(Intent.ACTION_VIEW\).setData\(Uri.parse\(provider.keyPageUrl\)\)/);
  assert.match(body,/d.host.startActivity\(browser\)/);
  assert.doesNotMatch(body,/change\(|credential|consent|prefs|input|dialog|putExtra|dismiss/i);
});
test('a failed API connection write restores the previous encrypted state in memory',()=>{
  // Use the production mutation with a failing in-memory store instead of the Android Keystore.
  const source=readFileSync(new URL('Credentials.java',java),'utf8');
  const mutation=source.match(/synchronized void setApiConnection\(ApiEndpoint endpoint, String key, boolean erase\)[\s\S]*?\n    \}/)?.[0];
  const removal=source.match(/synchronized void removeInactiveApiConnection\(ApiEndpoint endpoint\)[\s\S]*?\n    \}/)?.[0];
  const persist=source.match(/private void saveApiState\(JSONObject old, JSONObject next\)[\s\S]*?\n    \}/)?.[0];
  assert.ok(mutation);
  assert.ok(removal);
  assert.ok(persist);
  const dir=mkdtempSync(join(tmpdir(),'tubelens-key-'));
  try{
    const file=join(dir,'KeyTrial.java');
    writeFileSync(file,`public class KeyTrial {
  record ApiEndpoint(String label){}
  record JSONObject(ApiEndpoint endpoint,String key){}
  static class ApiCredentials{
    static JSONObject change(JSONObject old,ApiEndpoint endpoint,String key,boolean erase){
      return new JSONObject(endpoint,key);
    }
    static JSONObject removeInactive(JSONObject old,ApiEndpoint endpoint){
      assert !old.endpoint().equals(endpoint);
      return new JSONObject(old.endpoint(),"removed secondary key");
    }
  }
  JSONObject value, stored;
  volatile int apiRevision;
  JSONObject state(){return value;}
  boolean fail;
  void save() throws Exception{
    if(fail)throw new java.io.IOException();
    stored=value;
  }
  ${mutation}
  ${removal}
  ${persist}
  public static void main(String[] args)throws Exception{
    KeyTrial t=new KeyTrial();
    ApiEndpoint openai=new ApiEndpoint("OPENAI");
    ApiEndpoint anthropic=new ApiEndpoint("ANTHROPIC");
    t.setApiConnection(openai,"dummy",false);
    assert t.value==t.stored && t.apiRevision==1;
    JSONObject previous=t.value;
    t.fail=true;
    try{t.setApiConnection(anthropic,"new-dummy",false);throw new AssertionError();}catch(java.io.IOException expected){}
    assert t.value==previous && t.stored==previous;
    try{t.removeInactiveApiConnection(anthropic);throw new AssertionError();}catch(java.io.IOException expected){}
    assert t.value==previous && t.stored==previous;
    assert t.apiRevision==1;
  }
}`);
    const exe=name=>process.env.JAVA_HOME?join(process.env.JAVA_HOME,'bin',name):name;
    execFileSync(exe('javac'),['-d',dir,file]);
    execFileSync(exe('java'),['-ea','-cp',dir,'KeyTrial']);
  }finally{rmSync(dir,{recursive:true,force:true});}
});

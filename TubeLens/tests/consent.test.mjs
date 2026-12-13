import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,copyFileSync,mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
const java = new URL('../app/src/main/java/kr/tubelens/player/',import.meta.url);
const read=name=>readFileSync(new URL(name,java),'utf8');

test('consent is required before browser login, token access and model requests',()=>{
  const auth=read('AuthManager.java');
  for(const method of ['void login(String accountId)','void completeLogin()','String token() throws Exception']){
    const body=auth.split(method+'{')[1];
    assert.match(body,/^\s*if\(!TranslationConsent\.accepted\(app\.prefs\)\)/);
  }
  const ui=read('AppSettings.java');
  assert.ok(ui.includes('.setNegativeButton(text(R.string.lens_decline),null)'));
  assert.match(ui,/requestConsent\(text\(R\.string\.lens_agree_connect\)[\s\S]*?app\.auth\.login\(accountId\)/);
  assert.match(ui,/private void withdrawConsent\(\)\{\s*TranslationConsent.setAccepted\(prefs,false\);\s*app.auth.cancel\(\);\s*prefs.setEnabled\(false\);\s*app.resetTranslations\(\);/);
});
test('translation permissions, offline sign-out, token revocation and quota handling', {skip:!process.env.JAVA_HOME},()=>{
  const scratch=mkdtempSync(join(tmpdir(),'tubelens-consent-'));
  try{
    const files=['TranslationConsent.java','TranslationCancelled.java','LensApplication.java',
      'AuthManager.java','LoginCompletion.java','Net.java'];
    for(const file of files)copyFileSync(new URL(file,java),join(scratch,file));
    for(const [file,text] of Object.entries(stubs)){
      mkdirSync(dirname(join(scratch,file)),{recursive:true});
      writeFileSync(join(scratch,file),text);
      files.push(file);
    }
    for(const [name,args] of [['javac',['--release','17','-encoding','UTF-8','-d','out',...files]],['java',['-ea','-cp','out','kr.tubelens.player.Check']]]){
      const r=spawnSync(join(process.env.JAVA_HOME,'bin',name+(process.platform==='win32'?'.exe':'')),args,{cwd:scratch,encoding:'utf8',timeout:20000});
      assert.equal(r.status,0,r.error?.message||r.stderr);
    }
  }finally{rmSync(scratch,{recursive:true,force:true});}
});
const stubs={
'android/app/Application.java':`package android.app;
public class Application {
 public void onCreate(){}
 public String getPackageName(){return "a";}
 public String getProcessName(){return "a";}
 public String getString(int id){return Integer.toString(id);}
 public void startActivity(android.content.Intent i){throw new AssertionError("Unexpected browser launch");}
}`,
'android/content/Intent.java':`package android.content;
public class Intent {
 public static final String ACTION_VIEW="";
 public static final int FLAG_ACTIVITY_NEW_TASK=0;
 public Intent(String action,android.net.Uri uri){}
 public Intent addFlags(int flags){return this;}
}`,
'android/net/Uri.java':`package android.net;
public class Uri {
 public static Uri parse(String s){return new Uri();}
 public static String encode(String s){return java.net.URLEncoder.encode(s,java.nio.charset.StandardCharsets.UTF_8);}
 public static String decode(String s){return java.net.URLDecoder.decode(s,java.nio.charset.StandardCharsets.UTF_8);}
}`,
'android/os/Looper.java':'package android.os; public class Looper { public static Looper getMainLooper(){return null;} }',
'android/os/Handler.java':'package android.os; public class Handler {public Handler(Looper l){} public void post(Runnable r){r.run();}}',
'android/os/SystemClock.java':'package android.os; public class SystemClock {public static long elapsedRealtime(){return 0;}}',
'org/json/JSONObject.java':`package org.json;
public class JSONObject extends java.util.HashMap<String,Object>{
 public JSONObject(){}
 public JSONObject(String json){throw new UnsupportedOperationException();}
 public JSONObject put(String k,Object v){super.put(k,v);return this;}
 public String optString(String k){return optString(k,"");}
 public String optString(String k,String fallback){return (String)getOrDefault(k,fallback);}
 public String getString(String k){return (String)get(k);}
 public Object opt(String k){return get(k);}
 public boolean has(String k){return containsKey(k);}
 public long optLong(String k){return optLong(k,0);}
 public long optLong(String k,long fallback){return ((Number)getOrDefault(k,fallback)).longValue();}
 public long getLong(String k){return optLong(k);}
 public JSONArray getJSONArray(String k){return (JSONArray)get(k);}
}`,
'org/json/JSONArray.java':`package org.json;
public class JSONArray extends java.util.ArrayList<Object>{
 public int length(){return size();}
 public JSONObject getJSONObject(int i){return (JSONObject)get(i);}
 public String optString(int i){return (String)get(i);}
}`,
'Check.java':`package kr.tubelens.player;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
public class Check {
 public static void main(String[] a) throws Exception {
  consent();
  errors();
  logout();
 }
 static void expectConfig(LensApplication l, boolean automatic, boolean manual){
  JSONObject c=l.config();
  for(String key:List.of("on","captions","comments","chat"))assert c.get(key).equals(automatic):key;
  assert c.get("manual").equals(manual);
  assert c.get("ads").equals(true);
  assert c.get("target").equals("tr")&&c.get("uiLanguage").equals("ja");
 }
 static void consent(){
  LensApplication l=new LensApplication(); l.onCreate();
  try {
   for(boolean enabled:new boolean[]{false,true,false}){
    assert TranslationConsent.accepted(l.prefs)==enabled;
    expectConfig(l,enabled,enabled);
    if(!enabled){l.refreshModels(true); assert !l.loading;}
    TranslationConsent.setAccepted(l.prefs,!enabled);
   }
  }finally{l.io.shutdownNow();}
 }
 static void errors(){
  LensApplication l=new LensApplication(); l.onCreate();
  try {
   TranslationConsent.setAccepted(l.prefs,true);
   l.failure(new UnknownHostException("offline"));
   assert l.lastError.equals(l.getString(R.string.lens_connection_failed));
   assert !l.quota;
   expectConfig(l,true,true);
   for(Net.ApiException limit:List.of(new Net.ApiException("rate_limit",429,""),
         new Net.ApiException("usage_limit",403,""))){
    l.prefs.setEnabled(true);
    l.failure(limit);
    assert l.quota && Net.translationRetryDelay(limit)==-1;
    assert l.lastError.equals(l.getString(R.string.lens_rate_limited));
    expectConfig(l,false,true);
   }
   l.failure(new Net.ApiException("invalid_grant",400,""));
   assert !l.quota;
   assert l.lastError.equals(l.getString(R.string.lens_retry_sign_in));
   l.credentials.keyMode=true;
   l.credentials.active=null;
   assert l.manualReady();
   l.failure(new Net.ApiException("incorrect_api_key",401,""));
   assert l.lastError.equals(l.getString(R.string.lens_api_auth_failed));
   TranslationConsent.setAccepted(l.prefs,false);
   l.prefs.putText("model","");
   l.credentials.keyMode=false;
   l.resetTranslations();
   assert l.models.isEmpty() && !l.quota;
   expectConfig(l,false,false);
  }finally{l.io.shutdownNow();}
 }
 static void logout() throws Exception{
  AtomicInteger revocations=new AtomicInteger();
  boolean[] offline={false};
  LensApplication[] current={null};
  URL.setURLStreamHandlerFactory(protocol->protocol.equals("https")?new URLStreamHandler(){
   protected URLConnection openConnection(URL url){
    assert url.toString().equals("https://auth.openai.com/revoke");
    LensApplication l=current[0];
    assert l.credentials.active()==null && l.auth.signingOut();
    expectConfig(l,false,false);
    return new HttpURLConnection(url){
     final ByteArrayOutputStream body=new ByteArrayOutputStream();
     public OutputStream getOutputStream(){return body;}
     public int getResponseCode() throws IOException{
      assert body.toString().equals("token=refresh-fixture&token_type_hint=refresh_token&client_id=client-fixture");
      revocations.incrementAndGet();
      if(offline[0])throw new UnknownHostException("offline");
      return HTTP_OK;
     }
     public InputStream getInputStream(){return new ByteArrayInputStream(new byte[0]);}
     public void connect(){}
     public boolean usingProxy(){return false;}
     public void disconnect(){}
    };
   }
  }:null);
  for(boolean unavailable:new boolean[]{false,true}){
   offline[0]=unavailable;
   LensApplication l=new LensApplication(); l.onCreate();current[0]=l;
   // The endpoint is already cached from an earlier, successful login.
   var config=AuthManager.class.getDeclaredField("metadata");
   config.setAccessible(true);
   config.set(l.auth,new JSONObject().put("revocation_endpoint","https://auth.openai.com/revoke"));
   TranslationConsent.setAccepted(l.prefs,true);
   assert l.auth.token().equals("access-fixture");
   int count=revocations.get();
   l.auth.logout("account-fixture","Signing out");
   expectConfig(l,false,false);
   l.io.shutdown();
   assert l.io.awaitTermination(5,TimeUnit.SECONDS);
   assert !l.auth.signingOut() && l.credentials.active()==null;
   assert revocations.get()-count==(unavailable?2:1);
   assert l.lastError.isEmpty();
   assert l.status.startsWith(unavailable?"로컬 로그아웃 완료":"로그아웃했습니다");
   expectConfig(l,false,false);
   try{l.auth.token();throw new AssertionError("Signed-out token still available");}
   catch(IOException expected){}
  }
 }
}
class R {static class string {
 static final int lens_rate_limited=1,lens_api_auth_failed=2,lens_retry_sign_in=3,lens_connection_failed=4;
}}
class BuildConfig {static final String APPLICATION_ID="test";}
class Preferences {
 Map<String,Boolean> flags=new HashMap<>(); Preferences(LensApplication a){}
 boolean flag(String k,boolean d){return flags.getOrDefault(k,d);}
 void putFlag(String k,boolean v){flags.put(k,v);}
 void setEnabled(boolean v){putFlag("enabled",v);} boolean enabled(){return flag("enabled",true);}
 String model="mock"; String model(){return model;}
 void putText(String k,String v){if(k.equals("model"))model=v;}
 String target(){return "tr";} String uiLanguage(){return "ja";}
}
class Credentials {
 volatile JSONObject active=new JSONObject().put("access_token","access-fixture")
  .put("scope","chatgpt.tokens.use.direct").put("expires",Long.MAX_VALUE)
  .put("refresh_token","refresh-fixture").put("client_id","client-fixture");
 boolean keyMode;
 Credentials(LensApplication a){}
 boolean keyMode(){return keyMode;}
 JSONObject active(){return active;}
 JSONObject account(String id){return active;}
 void clearTokens(String id){assert id.equals("account-fixture");active=null;}
 JSONObject state(){throw new AssertionError();}
 JSONArray accounts(){throw new AssertionError();}
 void put(JSONObject account){throw new AssertionError();}
 void save(){throw new AssertionError();}
 void savePending(String client){throw new AssertionError();}
}
class ModelGateway {ModelGateway(LensApplication a){} record Model(String slug){} List<Model> models(){throw new AssertionError();}}
class Translator {Translator(LensApplication a){} void cancel(boolean clear){}}
`
};

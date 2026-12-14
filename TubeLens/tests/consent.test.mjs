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
    assert.match(body,/^\s*if\(!app\.chatGptConsent\(\)\)/);
  }
  const ui=read('AppSettings.java');
  assert.ok(ui.includes('.setNegativeButton(text(R.string.lens_decline),null)'));
  assert.match(ui,/requestConsent\(text\(R\.string\.lens_agree_connect\)[\s\S]*?app\.auth\.login\(accountId\)/);
  assert.match(ui,/private void withdrawConsent\(\)\{\s*if\(DistributionSettings.change\(this,null,null,true\)\)/);
});
test('translation permissions, local isolation and integrity, offline sign-out and quota handling', {skip:!process.env.JAVA_HOME},()=>{
  const scratch=mkdtempSync(join(tmpdir(),'tubelens-consent-'));
  try{
    const files=['TranslationConsent.java','TranslationCancelled.java','LensApplication.java',
      'AuthManager.java','LoginCompletion.java','Net.java','ApiProvider.java','ApiEndpoint.java','ApiCredentials.java','ProviderProtocol.java',
      'ModelGateway.java','ResponseCodec.java','Translator.java','LanguageRules.java','LocalModels.java'];
    for(const file of files)copyFileSync(new URL(file,java),join(scratch,file));
    for(const fixture of ['ProviderChecks.java','LocalModelChecks.java']){
      copyFileSync(new URL(fixture,import.meta.url),join(scratch,fixture));
      files.push(fixture);
    }
    for(const [file,text] of Object.entries(stubs)){
      mkdirSync(dirname(join(scratch,file)),{recursive:true});
      writeFileSync(join(scratch,file),text);
      files.push(file);
    }
    for(const [name,args] of [
      ['javac',['--release','17','-encoding','UTF-8','-d','out',...files]],
      ['java',['-ea','-cp','out','kr.tubelens.player.Check']],
      ['java',['-ea','-cp','out','kr.tubelens.player.LocalModelChecks']]
    ]){
      const r=spawnSync(join(process.env.JAVA_HOME,'bin',name+(process.platform==='win32'?'.exe':'')),args,{cwd:scratch,encoding:'utf8',timeout:20000});
      assert.equal(r.status,0,r.error?.message||r.stderr||r.stdout);
    }
  }finally{rmSync(scratch,{recursive:true,force:true});}
});
const stubs={
'android/app/ActivityManager.java':`package android.app;
public class ActivityManager {
 public static class MemoryInfo {public long totalMem;}
 public boolean isLowRamDevice(){return false;}
 public void getMemoryInfo(MemoryInfo info){}
}`,
'android/app/Application.java':`package android.app;
public class Application {
 public static final int TRIM_MEMORY_UI_HIDDEN=20;
 public void onTrimMemory(int level){}
 public void onCreate(){}
 public java.io.File getFilesDir(){return new java.io.File("models");}
 public <T> T getSystemService(Class<T> type){return null;}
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
 private static final java.util.concurrent.ConcurrentMap<String,JSONObject> fixtures=new java.util.concurrent.ConcurrentHashMap<>();
 private static final java.util.concurrent.atomic.AtomicInteger next=new java.util.concurrent.atomic.AtomicInteger();
 public JSONObject(String json){
  JSONObject original=fixtures.get(json);
  if(original==null)throw new UnsupportedOperationException(json);
  putAll(original);
 }
 public String toString(){
  String id="fixture:"+next.incrementAndGet();
  fixtures.put(id,this);
  return id;
 }
 public JSONObject put(String k,Object v){super.put(k,v);return this;}
 public String optString(String k){return optString(k,"");}
 public String optString(String k,String fallback){return (String)getOrDefault(k,fallback);}
 public String getString(String k){return (String)get(k);}
 public int optInt(String k,int fallback){return ((Number)getOrDefault(k,fallback)).intValue();}
 public Object opt(String k){return get(k);}
 public boolean has(String k){return containsKey(k);}
 public long optLong(String k){return optLong(k,0);}
 public long optLong(String k,long fallback){return ((Number)getOrDefault(k,fallback)).longValue();}
 public long getLong(String k){return optLong(k);}
 public JSONArray getJSONArray(String k){return (JSONArray)get(k);}
 public JSONArray optJSONArray(String k){return (JSONArray)get(k);}
 public JSONObject optJSONObject(String k){Object v=get(k);return v instanceof JSONObject o?o:null;}
 public JSONObject getJSONObject(String k){return (JSONObject)get(k);}
 public boolean optBoolean(String k){return Boolean.TRUE.equals(get(k));}
 public boolean optBoolean(String k,boolean fallback){return containsKey(k)?optBoolean(k):fallback;}
 public java.util.Iterator<String> keys(){return keySet().iterator();}
}`,
'org/json/JSONException.java':'package org.json; public class JSONException extends RuntimeException {}',
'org/json/JSONArray.java':`package org.json;
public class JSONArray extends java.util.ArrayList<Object>{
 public JSONArray(){}
 public JSONArray(String raw){throw new UnsupportedOperationException(raw);}
 public JSONArray(java.util.Collection<?> entries){super(entries);}
 public int length(){return size();}
 public JSONArray put(Object o){add(o);return this;}
 public JSONObject getJSONObject(int i){return (JSONObject)get(i);}
 public JSONObject optJSONObject(int i){return opt(i) instanceof JSONObject o?o:null;}
 public String getString(int i){return (String)get(i);}
 public String optString(int i){return (String)get(i);}
 public Object opt(int i){return i>=0&&i<size()?get(i):null;}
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
  localIsolation();
  captionOptions();
  errors();
  logout();
  ProviderChecks.run();
 }
 static void expectConfig(LensApplication l, boolean automatic, boolean manual){
  JSONObject c=l.config();
  for(String key:List.of("on","captions","comments","chat"))assert c.get(key).equals(automatic):key;
  assert c.get("manual").equals(manual);
  assert c.get("ads").equals(true);
  assert c.get("target").equals("tr")&&c.get("uiLanguage").equals("ja");
 }
 static void localIsolation() throws Exception{
  BuildConfig.LOCAL_MODELS=true;
  AtomicInteger cloudRequests=new AtomicInteger();
  LensApplication l=new LensApplication(){
   @Override ModelGateway makeGateway(){
    return new ModelGateway(this){
     @Override List<Model> models(ApiProvider provider,java.util.function.BooleanSupplier valid){
      cloudRequests.incrementAndGet();
      throw new AssertionError("A local-mode model refresh reached the cloud");
     }
     @Override String complete(ApiProvider provider,JSONObject body,java.util.function.BooleanSupplier valid){
      cloudRequests.incrementAndGet();
      throw new AssertionError("A local-mode translation reached the cloud");
     }
    };
   }
  };l.onCreate();
  try{
   TranslationConsent.setAccepted(l.prefs,null);
   l.prefs.putText("model","cloud-fixture");
   l.prefs.setEnabled(true);
   assert !l.localMode()&&l.hasConsent();
   int previousEpoch=l.revision.get();
   assert l.switchLocal(true)&&!l.prefs.enabled()&&l.revision.get()!=previousEpoch;
   assert !l.hasConsent()&&l.config().get("localModel").equals(true);
   l.refreshModels(true);assert !l.loading&&cloudRequests.get()==0;
   expectConfig(l,false,false);
   l.local.available=true;
   l.prefs.setEnabled(true);
   expectConfig(l,true,true);
   l.prefs.putFlag(Preferences.ORIGINAL_FIRST,true);
   assert l.config().optBoolean("originalFirst");
   // Keep a valid cloud catalog present so accidental fallback would reach the gateway.
   l.models=List.of(new ModelGateway.Model("cloud-fixture","Cloud fixture"));
   CompletableFuture<JSONObject> automatic=new CompletableFuture<>();
   l.translator.submit(translation(l,1,false),()->true,automatic::complete);
   assert automatic.get(5,TimeUnit.SECONDS).getJSONArray("items").getString(0).equals("Tren yakında kalkıyor.");
   l.prefs.setEnabled(false);
   expectConfig(l,false,true);
   CompletableFuture<JSONObject> manual=new CompletableFuture<>();
   l.translator.submit(translation(l,2,true),()->true,manual::complete);
   assert manual.get(5,TimeUnit.SECONDS).getJSONArray("items").getString(0).equals("Tren yakında kalkıyor.");
   assert l.local.calls.get()==2&&cloudRequests.get()==0;
   l.local.broken=true;
   l.prefs.setEnabled(true);
   l.translator.submit(translation(l,3,false),()->true,reply->{});
   assert l.local.failure.await(5,TimeUnit.SECONDS):"The local failure was not handled";
   assert l.local.calls.get()==3&&!l.prefs.enabled()&&l.localMode()&&cloudRequests.get()==0;
   expectConfig(l,false,false);
   l.onTrimMemory(20);assert l.local.released;
   JSONObject original=l.credentials.active;
   assert l.switchLocal(false)&&l.hasConsent()&&!l.prefs.enabled();
   assert l.credentials.active==original&&l.prefs.model().equals("cloud-fixture");
   expectConfig(l,false,true);
   assert l.config().optBoolean("originalFirst");
   assert l.switchLocal(true)&&!l.hasConsent()&&!l.prefs.enabled();
   assert l.switchLocal(false)&&l.credentials.active==original&&l.hasConsent();
   for(ApiProvider p:ApiProvider.values()){
    ApiEndpoint endpoint=p==ApiProvider.CUSTOM?new ApiEndpoint(p,"https://models.example/v1"):ApiEndpoint.preset(p);
    l.credentials.setApiConnection(endpoint,ProviderChecks.credential(p),false);
    TranslationConsent.setAccepted(l.prefs,endpoint);
    l.prefs.setEnabled(true);
    assert l.switchLocal(true)&&!l.prefs.enabled()&&!l.hasConsent();
    expectConfig(l,false,false);
    assert l.switchLocal(false)&&l.hasEndpointConsent(endpoint);
    assert l.credentials.apiEndpoint().equals(endpoint)&&l.credentials.apiKey(endpoint).equals(ProviderChecks.credential(p));
    assert l.prefs.model().equals("cloud-fixture")&&!l.prefs.enabled();
    expectConfig(l,false,true);
   }
  }finally{BuildConfig.LOCAL_MODELS=false;l.io.shutdownNow();}
 }
 static JSONObject translation(LensApplication l,int batch,boolean manual){
  return new JSONObject().put("batch",batch).put("epoch",l.revision.get())
   .put("category",manual?"title":"comments").put("kind",manual?"manual":"translate")
   .put("items",new JSONArray().put(batch==3?"The bus leaves soon.":"The train leaves soon."));
 }
 static void consent(){
  LensApplication l=new LensApplication(); l.onCreate();
  try {
   assert l.local==null&&!l.switchLocal(true)&&!l.config().optBoolean("localModel");
   for(boolean enabled:new boolean[]{false,true,false}){
    assert l.chatGptConsent()==enabled;
    expectConfig(l,enabled,enabled);
    if(!enabled){l.refreshModels(true); assert !l.loading;}
    if(enabled)l.prefs.clearTranslationConnection();else TranslationConsent.setAccepted(l.prefs,null);
    l.prefs.setEnabled(true);
    l.prefs.putText("model","mock");
   }
  }finally{l.io.shutdownNow();}
 }
 static void captionOptions(){
  LensApplication l=new LensApplication(); l.onCreate();
  try {
   JSONObject defaults=l.config();
   assert defaults.getJSONArray("captionPriority").length()==0;
   assert !defaults.optBoolean("allowAutoCaptions");
   assert !defaults.optBoolean("originalFirst");
   l.prefs.priority=List.of("ja","zh-Hant","ko");
   l.prefs.putFlag(Preferences.ALLOW_AUTO_CAPTIONS,true);
   l.prefs.putFlag(Preferences.ORIGINAL_FIRST,true);
   JSONObject custom=l.config();
   assert custom.getJSONArray("captionPriority").equals(l.prefs.priority);
   assert custom.optBoolean("allowAutoCaptions");
   assert custom.optBoolean("originalFirst");
   assert custom.get("epoch").equals(defaults.get("epoch"));
   assert custom.get("target").equals(defaults.get("target"));
   assert !custom.optBoolean("captions");
  }finally{l.io.shutdownNow();}
 }
 static void errors() throws Exception{
  LensApplication l=new LensApplication(); l.onCreate();
  try {
   TranslationConsent.setAccepted(l.prefs,null);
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
   l.credentials.setApiConnection(ApiEndpoint.preset(ApiProvider.OPENAI),ProviderChecks.credential(ApiProvider.OPENAI),false);
   TranslationConsent.setAccepted(l.prefs,ApiEndpoint.preset(ApiProvider.OPENAI));
   l.credentials.active=null;
   assert l.manualReady();
   l.failure(new Net.ApiException("incorrect_api_key",401,""));
   assert l.lastError.equals(l.getString(R.string.lens_api_auth_failed));
   l.prefs.clearTranslationConnection();
   l.prefs.putText("model","");
   l.credentials.setApiConnection(null,null,true);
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
    if(!url.getHost().equals("auth.openai.com"))return ProviderChecks.connect(url);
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
   TranslationConsent.setAccepted(l.prefs,null);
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
 static final int lens_rate_limited=1,lens_api_auth_failed=2,lens_retry_sign_in=3,lens_connection_failed=4,
  dist_no_models=5,lens_choose_model=6,lens_translating=7,lens_translated=8,
  compat_models_unavailable=9,compat_test_wait=10,compat_test_passed=11,compat_test_failed=12;
}}
class BuildConfig {static final String APPLICATION_ID="test";static boolean LOCAL_MODELS;}
class LocalTranslator {
 final LensApplication app;
 final CountDownLatch failure=new CountDownLatch(1);
 final AtomicInteger calls=new AtomicInteger();
 boolean available,released,broken;
 LocalTranslator(LensApplication app){this.app=app;}
 boolean ready(){return available;}
 String modelId(){return "local-fixture";}
 List<ResponseCodec.Item> translate(List<String> source,String target,String category,String style,
   java.util.function.BooleanSupplier valid) throws IOException {
  calls.incrementAndGet();
  if(broken)throw new IOException("Local runtime failure");
  return List.of(new ResponseCodec.Item("Tren yakında kalkıyor.","en"));
 }
 void failed(){available=false;app.stop();failure.countDown();}
 void cancelDownload(){}
 void release(){released=true;}
}
class Preferences {
 static final String ALLOW_AUTO_CAPTIONS="allowAutoCaptions";
 static final String ORIGINAL_FIRST="originalFirst";
 Map<String,Boolean> flags=new HashMap<>(); Preferences(LensApplication a){}
 boolean flag(String k,boolean d){return flags.getOrDefault(k,d);}
 void putFlag(String k,boolean v){flags.put(k,v);}
 void setEnabled(boolean v){putFlag("enabled",v);} boolean enabled(){return flag("enabled",true);}
 final Map<String,String> values=new HashMap<>();
 String model(){return text("model","mock");}
 String text(String k,String d){return values.getOrDefault(k,d);}
 void putText(String k,String v){values.put(k,v);}
 boolean clearTranslationConnection(){putFlag(TranslationConsent.LEGACY_KEY,false);values.remove(TranslationConsent.SCOPE_KEY);putText("model","");setEnabled(false);return true;}
 String target(){return "tr";} String uiLanguage(){return "ja";}
 String style(){return "default";} String reasoning(){return "default";}
 int number(String key,int fallback){return fallback;}
 List<String> priority=List.of();
 List<String> captionPriority(){return priority;}
}
class Credentials {
 volatile JSONObject active=new JSONObject().put("access_token","access-fixture")
  .put("scope","chatgpt.tokens.use.direct").put("expires",Long.MAX_VALUE)
  .put("refresh_token","refresh-fixture").put("client_id","client-fixture");
 JSONObject apiState=new JSONObject();
 Credentials(LensApplication a){}
 ApiEndpoint apiEndpoint(){return ApiCredentials.active(apiState);}
 String apiKey(ApiEndpoint expected)throws TranslationCancelled{
  if(!expected.equals(apiEndpoint()))throw new TranslationCancelled();
  return ApiCredentials.key(apiState,expected);
 }
 void setApiConnection(ApiEndpoint next,String key,boolean erase)throws Exception{apiState=ApiCredentials.change(apiState,next,key,erase);}
 JSONObject active(){return active;}
 JSONObject account(String id){return active;}
 void clearTokens(String id){assert id.equals("account-fixture");active=null;}
 JSONObject state(){throw new AssertionError();}
 JSONArray accounts(){throw new AssertionError();}
 void put(JSONObject account){throw new AssertionError();}
 void save(){throw new AssertionError();}
 void savePending(String client){throw new AssertionError();}
}
`
};

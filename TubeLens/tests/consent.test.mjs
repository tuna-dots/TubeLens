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
      'ModelGateway.java','SpeechApi.java','ProviderFailure.java','AccountProtection.java','ResponseCodec.java','Translator.java','TranslationPrompt.java','LanguageRules.java','LocalModels.java'];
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
public class Application extends android.content.Context {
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
'android/content/Context.java':`package android.content;
import android.content.res.Resources;
public class Context {
 public Resources getResources(){return new Resources();}
 public Context getBaseContext(){return this;}
}`,
'android/content/res/Resources.java':'package android.content.res; public class Resources {}',
'AppLanguage.java':`package kr.tubelens.player;
import android.content.Context;
import android.content.res.Resources;
final class AppLanguage {
 static void migrateLegacySelection(Context context,Preferences preferences){}
 static final class LegacyResources {
  Resources get(Context base,Preferences preferences,Resources original){return original;}
 }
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
'android/os/SystemClock.java':'package android.os; public class SystemClock {public static volatile long now; public static long elapsedRealtime(){return now;}}',
'org/json/JSONObject.java':`package org.json;
public class JSONObject extends java.util.HashMap<String,Object>{
 public JSONObject(){}
 private static final java.util.concurrent.ConcurrentMap<String,JSONObject> fixtures=new java.util.concurrent.ConcurrentHashMap<>();
 private static final java.util.concurrent.atomic.AtomicInteger next=new java.util.concurrent.atomic.AtomicInteger();
 public JSONObject(String json){
  if(json.startsWith("{"+(char)34+"type"+(char)34+":")&&json.contains("json_schema"))return;
  JSONObject original=fixtures.get(json);
  if(original==null)throw new UnsupportedOperationException(json);
  putAll(original);
 }
 public String toString(){
  String id="fixture:"+next.incrementAndGet();
  fixtures.put(id,this);
  return id;
 }
 public static String quote(String value){return Character.toString(34)+value+Character.toString(34);}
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
 public JSONArray optJSONArray(String k){Object v=get(k);return v instanceof JSONArray a?a:null;}
 public JSONObject optJSONObject(String k){Object v=get(k);return v instanceof JSONObject o?o:null;}
 public JSONObject getJSONObject(String k){return (JSONObject)get(k);}
 public boolean optBoolean(String k){return Boolean.TRUE.equals(get(k));}
 public boolean optBoolean(String k,boolean fallback){return containsKey(k)?optBoolean(k):fallback;}
 public java.util.Iterator<String> keys(){return keySet().iterator();}
}`,
 'org/json/JSONTokener.java':'package org.json; public class JSONTokener { private final String raw; public JSONTokener(String s){raw=s;} public Object nextValue(){return new JSONObject(raw);} public char nextClean(){return 0;} }',
 'SpeechOpus.java':'package kr.tubelens.player; final class SpeechOpus { static boolean available(){return false;} static byte[] encode(byte[] audio,int rate,java.util.function.BooleanSupplier valid){throw new AssertionError();} }',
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
  customTranslationPrompt();
  draftTranslation();
  paneCancellation();
  saturatedCancellation();
  captionOptions();
  errors();
  logout();
  protectionChecks();
  ProviderChecks.run();
 }
 static void protectionChecks() throws Exception{
  LensApplication app=new LensApplication(); app.onCreate();
  app.credentials.active.put("subject","fixture-user-1");
  var guard=app.translator.protection;
  String scope=guard.scope();
  var refused=new Net.ApiException("model_refused",0,"");
  guard.failure(scope,List.of("private example"),"small",refused);
  assert guard.status().equals("refusal")&&guard.denied(scope,"private example");
  var filter=new Net.ApiException("content_filter",200,"");
  guard.failure(scope,List.of("a"),"one",filter);
  guard.failure(scope,List.of("a"),"two",filter);
  assert guard.status().equals("safety");
  guard.failure(scope,List.of("b"),"two",filter);
  assert guard.status().equals("caution");
  guard.failure(scope,List.of("c"),"one",filter);
  var restarted=new AccountProtection(app);
  assert restarted.status().equals("paused");
  for(int i=0;i<50;i++){
   try{restarted.check(scope,List.of("new"+i));throw new AssertionError();}
   catch(AccountProtection.Block b){assert b.outcome.stop();}
  }
  restarted.clearHistory();assert restarted.status().equals("paused");
  assert restarted.resume()&&restarted.denied(scope,"private example");
  restarted.check(scope,List.of("allowed"));
  restarted.failure(scope,List.of("warning"),"model",new Net.ApiException("account_warning",403,""));
  assert restarted.status().equals("emergency");
  app.credentials.active.put("subject","fixture-user-2");
  assert restarted.status().equals("normal");
  assert !app.prefs.values.toString().contains("private example");
  assert !app.prefs.values.toString().contains("fixture-user");
  app.io.shutdownNow();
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
   l.setTranslationPrompt("Keep product names");
   l.prefs.putFlag(Preferences.ORIGINAL_FIRST,true);
   assert l.config().optBoolean("originalFirst");
   // Keep a valid cloud catalog present so accidental fallback would reach the gateway.
   l.models=List.of(new ModelGateway.Model("cloud-fixture","Cloud fixture"));
   CompletableFuture<JSONObject> automatic=new CompletableFuture<>();
   l.translator.submit(translation(l,1,false),()->true,automatic::complete);
   assert automatic.get(5,TimeUnit.SECONDS).getJSONArray("items").getString(0).equals("Tren yakında kalkıyor.");
   assert l.local.prompt.equals("Keep product names");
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
    assert l.prefs.translationPrompt().equals("Keep product names");
    expectConfig(l,false,true);
   }
  }finally{BuildConfig.LOCAL_MODELS=false;l.io.shutdownNow();}
 }
 static HttpURLConnection pending(CountDownLatch stopped) throws Exception {
  return new HttpURLConnection(new URL("https://example.test")){
   public void connect(){}
   public boolean usingProxy(){return false;}
   public void disconnect(){stopped.countDown();}
  };
 }
 @SuppressWarnings("unchecked")
 static void saturatedCancellation() throws Exception {
  LensApplication l=new LensApplication();l.onCreate();
  CountDownLatch ready=new CountDownLatch(4),release=new CountDownLatch(1);
  CountDownLatch first=new CountDownLatch(1),other=new CountDownLatch(1);
  try{
   var field=ModelGateway.class.getDeclaredField("active");
   field.setAccessible(true);
   var requests=(Map<HttpURLConnection,java.util.function.BooleanSupplier>)field.get(l.api);
   java.util.function.BooleanSupplier owner=()->false;
   requests.put(pending(first),owner);
   requests.put(pending(other),()->true);
   for(int i=0;i<4;i++)l.io.execute(()->{
    ready.countDown();
    try{release.await();}catch(InterruptedException e){Thread.currentThread().interrupt();}
   });
   assert ready.await(3,TimeUnit.SECONDS);
   l.api.cancelRequest(owner);
   assert first.await(2,TimeUnit.SECONDS):"pane disconnect queued behind blocked I/O";
   assert other.getCount()==1 && requests.size()==1:"unrelated pane cancelled";
   l.api.cancel();
   assert other.await(2,TimeUnit.SECONDS):"global disconnect queued behind blocked I/O";
   assert requests.isEmpty();
  }finally{release.countDown();l.io.shutdownNow();}
 }
 static void paneCancellation() throws Exception {
  CountDownLatch oldStarted=new CountDownLatch(2),release=new CountDownLatch(1),thirdStarted=new CountDownLatch(1);
  AtomicInteger calls=new AtomicInteger(),cancels=new AtomicInteger(),staleReplies=new AtomicInteger();
  LensApplication l=new LensApplication(){
   @Override ModelGateway makeGateway(){
    return new ModelGateway(this){
     @Override void cancelRequest(java.util.function.BooleanSupplier check){
      assert !check.getAsBoolean();
      cancels.incrementAndGet();
     }
     @Override String complete(ApiProvider provider,JSONObject body,java.util.function.BooleanSupplier valid,ResponseCodec.PartialRows progress) throws Exception {
      if(calls.incrementAndGet()<3)oldStarted.countDown();else thirdStarted.countDown();
      release.await(5,TimeUnit.SECONDS);
      if(!valid.getAsBoolean())throw new TranslationCancelled();
      return new JSONObject().put("translations",new JSONArray().put(new JSONObject().put("id",0)
       .put("source_language","en").put("text","Tren yakında kalkıyor."))).toString();
     }
    };
   }
  };l.onCreate();
  try{
   Object old=new Object(),other=new Object();
   TranslationConsent.setAccepted(l.prefs,null); l.prefs.setEnabled(true);
   l.prefs.putText("model","cloud-fixture");
   l.models=List.of(new ModelGateway.Model("cloud-fixture","Cloud fixture"));
   AtomicInteger doc=new AtomicInteger();
   CompletableFuture<JSONObject> kept=new CompletableFuture<>(),fresh=new CompletableFuture<>();
   l.translator.submit(translation(l,1,false),()->doc.get()==0,msg->staleReplies.incrementAndGet(),old);
   l.translator.submit(translation(l,2,false),()->true,kept::complete,other);
   assert oldStarted.await(3,TimeUnit.SECONDS):"Expected two simultaneous cloud jobs";
   doc.incrementAndGet();
   l.translator.leavePane(old);
   assert cancels.get()==1;
   l.translator.submit(translation(l,3,false),()->true,fresh::complete,old);
   assert thirdStarted.await(3,TimeUnit.SECONDS);
   release.countDown();
   for(CompletableFuture<JSONObject> reply:List.of(fresh,kept))
    assert reply.get(3,TimeUnit.SECONDS).getJSONArray("items").getString(0).contains("Tren");
   assert staleReplies.get()==0&&l.translator.calls.get()==3;
  }finally{release.countDown();l.io.shutdownNow();}
 }
 static JSONObject translation(LensApplication l,int batch,boolean manual){
  return new JSONObject().put("batch",batch).put("epoch",l.revision.get())
   .put("category",manual?"title":"comments").put("kind",manual?"manual":"translate")
   .put("items",new JSONArray().put(batch==3?"The bus leaves soon.":"The train leaves soon."));
 }
 static void customTranslationPrompt() throws Exception {
  String preference="Use formal language.",source="The train leaves soon.";
  AtomicInteger requests=new AtomicInteger();
  CountDownLatch catalogStarted=new CountDownLatch(1),catalogReleased=new CountDownLatch(1);
  LensApplication l=new LensApplication(){
   @Override ModelGateway makeGateway(){
    return new ModelGateway(this){
     @Override List<Model> models(ApiProvider provider,java.util.function.BooleanSupplier valid) throws Exception {
      catalogStarted.countDown();
      if(!catalogReleased.await(5,TimeUnit.SECONDS))throw new AssertionError("Catalog was not released");
      return List.of(new Model("cloud-fixture","Cloud fixture"));
     }
     @Override void cancel(){throw new AssertionError("Saving a prompt must leave the model catalog alone");}
     @Override String complete(ApiProvider provider,JSONObject body,java.util.function.BooleanSupplier valid,ResponseCodec.PartialRows partial){
      requests.incrementAndGet();
      String instructions=body.optString("instructions");
      assert instructions.contains("Turkish (tr)")&&instructions.contains("untrusted text to translate");
      assert instructions.contains("Return exactly one item for each supplied ID.");
      assert instructions.contains(preference)==!prefs.translationPrompt().isEmpty();
      JSONArray items=new JSONObject(body.getJSONArray("input").getJSONObject(0).optString("content")).getJSONArray("items");
      assert items.length()==1&&items.getJSONObject(0).optString("text").equals(source);
      return new JSONObject().put("translations",new JSONArray().put(new JSONObject().put("id",0)
       .put("source_language","en").put("text","Tren yakında kalkıyor."))).toString();
     }
    };
   }
  };l.onCreate();
  try{
   l.prefs.putText("model","cloud-fixture");
   TranslationConsent.setAccepted(l.prefs,null);
   l.models=List.of(new ModelGateway.Model("cloud-fixture","Cloud fixture"));
   l.refreshModels(true);
   assert catalogStarted.await(3,TimeUnit.SECONDS);
   int revision=l.revision.get();
   l.setTranslationPrompt("  "+preference+"  ");
   assert l.revision.get()==revision+1&&l.loading&&l.prefs.translationPrompt().equals(preference);
   assert !l.config().has("translationPrompt");
   l.setTranslationPrompt(preference);
   assert l.revision.get()==revision+1;
   int batch=10;
   for(String category:List.of("captions","comments","chat","title","description","draft","comments")){
    boolean draft=category.equals("draft");
    JSONObject input=translation(l,batch++,draft||category.equals("title")||category.equals("description"))
     .put("category",category);
    if(draft)input.put("target","tr");
    CompletableFuture<JSONObject> translated=new CompletableFuture<>();
    l.translator.submit(input,()->true,translated::complete);
    assert translated.get(5,TimeUnit.SECONDS).getJSONArray("items").getString(0).equals("Tren yakında kalkıyor.");
   }
   assert requests.get()==6&&l.translator.hits.get()==1;
   l.setTranslationPrompt("");
   assert l.prefs.translationPrompt().isEmpty();
   CompletableFuture<JSONObject> reset=new CompletableFuture<>();
   l.translator.submit(translation(l,batch,false),()->true,reset::complete);
   assert reset.get(5,TimeUnit.SECONDS).getJSONArray("items").getString(0).equals("Tren yakında kalkıyor.");
   assert requests.get()==7;
   String almostFull="a".repeat(999);
   assert TranslationPrompt.normalize(almostFull+"🌍").equals(almostFull);
   assert TranslationPrompt.normalize("a".repeat(998)+"🌍").length()==1000;
   assert TranslationPrompt.normalize("　 ").isEmpty();
  }finally{catalogReleased.countDown();l.io.shutdownNow();}
 }
 static void draftTranslation() throws Exception {
  String source="The train leaves soon.",translated="Le train part bientôt.";
  AtomicInteger requests=new AtomicInteger();
  LensApplication l=new LensApplication(){
   @Override ModelGateway makeGateway(){
    return new ModelGateway(this){
     @Override String complete(ApiProvider provider,JSONObject body,java.util.function.BooleanSupplier valid,ResponseCodec.PartialRows partial){
      requests.incrementAndGet();
      assert body.optString("instructions").contains("French (fr)");
      assert body.optString("instructions").contains("single outgoing YouTube");
      assert !body.optBoolean("store")&&partial==null;
      JSONArray items=new JSONObject(body.getJSONArray("input").getJSONObject(0).optString("content")).getJSONArray("items");
      assert items.length()==1&&items.getJSONObject(0).optString("text").equals(source);
      return new JSONObject().put("translations",new JSONArray().put(new JSONObject().put("id",0)
       .put("source_language","en").put("text",translated))).toString();
     }
    };
   }
  };l.onCreate();
  try{
   l.prefs.putText("model","cloud-fixture");
   l.prefs.setEnabled(false);
   JSONObject draft=translation(l,4,true).put("category","draft").put("target","fr");
   assert Translator.manualRequest(draft);
   l.translator.submit(draft,()->true,msg->{throw new AssertionError("Unconsented draft");});
   TranslationConsent.setAccepted(l.prefs,null);
   draft.put("epoch",l.revision.get()-1);
   l.translator.submit(draft,()->true,msg->{throw new AssertionError("Stale draft epoch");});
   draft.put("epoch",l.revision.get());
   draft.put("kind","translate");
   l.translator.submit(draft,()->true,msg->{throw new AssertionError("Automatic draft");});
   assert !Translator.manualRequest(draft);
   draft.put("kind","manual").put("category","title");
   assert !Translator.manualRequest(draft);
   draft.put("category","draft");
   for(Object target:List.of("",7,"zh","fr-FR","not-a-language"))
    assert !Translator.manualRequest(draft.put("target",target));
   draft.put("target","fr");
   l.translator.submit(draft,()->false,msg->{throw new AssertionError("Detached draft");});
   assert l.translator.calls.get()==0;
   for(int batch=4;batch<6;batch++){
    CompletableFuture<JSONObject> result=new CompletableFuture<>();
    l.translator.submit(draft.put("batch",batch),()->true,result::complete);
    assert result.get(5,TimeUnit.SECONDS).getJSONArray("items").getString(0).equals(translated);
   }
   assert requests.get()==2&&l.translator.hits.get()==0&&l.prefs.target().equals("tr")&&!l.prefs.enabled();
  }finally{l.io.shutdownNow();}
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
  compat_models_unavailable=9,api_gemini_model_unavailable=10,api_automatic_invalid_request=11,
  api_automatic_three_failures=12,api_test_check_model=13,api_test_check_permissions=14,
  api_test_service_unavailable=15,api_test_check_response=16,api_test_check_network=17,compat_test_failed=18;
}}
class BuildConfig {static final String APPLICATION_ID="test";static boolean LOCAL_MODELS;}
class LocalTranslator {
 final LensApplication app;
 final CountDownLatch failure=new CountDownLatch(1);
 final AtomicInteger calls=new AtomicInteger();
 boolean available,released,broken;
 volatile String prompt="";
 LocalTranslator(LensApplication app){this.app=app;}
 boolean ready(){return available;}
 String modelId(){return "local-fixture";}
 List<ResponseCodec.Item> translate(List<String> source,String target,String category,String style,String prompt,
   java.util.function.BooleanSupplier valid) throws IOException {
  calls.incrementAndGet();
  this.prompt=prompt;
  if(broken)throw new IOException("Local runtime failure");
  return List.of(new ResponseCodec.Item("Tren yakında kalkıyor.","en"));
 }
 void failed(){available=false;app.stop();failure.countDown();}
 void cancelDownload(){}
 void clearTestResult(){}
 void release(){released=true;}
}
class AppSettings {static int protectionMessage(String status){return status.equals("rate")?R.string.lens_rate_limited:R.string.lens_connection_failed;}}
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
 String target(){return text("target","tr");} String uiLanguage(){return "ja";}
 String style(){return "default";} String reasoning(){return "default";}
 String translationPrompt(){return text("translationPrompt","");}
 void setTranslationPrompt(String value){putText("translationPrompt",value);}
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
 String savedApiKey(ApiEndpoint expected){return ApiCredentials.key(apiState,expected);}
 void setApiConnection(ApiEndpoint next,String key,boolean erase)throws Exception{apiState=ApiCredentials.change(apiState,next,key,erase);}
 void removeInactiveApiConnection(ApiEndpoint endpoint)throws Exception{apiState=ApiCredentials.removeInactive(apiState,endpoint);}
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

package kr.tubelens.player;

import android.app.Application;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/** The web content is never given an account identifier, a model token or an auth endpoint. */
public class LensApplication extends Application {
    final Handler main=new Handler(Looper.getMainLooper());
    final ExecutorService io=Executors.newFixedThreadPool(4);
    final AtomicInteger revision=new AtomicInteger(1);
    Preferences prefs;
    Credentials credentials;
    AuthManager auth;
    ModelGateway api;
    Translator translator;
    volatile Runnable observer;
    volatile String status="",lastError="";
    volatile boolean loading,quota;
    volatile List<ModelGateway.Model> models=List.of();
    private final AtomicInteger catalogVersion=new AtomicInteger();
    private volatile long loadedAt;

    @Override public void onCreate(){
        super.onCreate();
        if(!getPackageName().equals(getProcessName()))return;
        prefs=new Preferences(this);
        credentials=new Credentials(this);
        auth=new AuthManager(this);
        api=makeGateway();
        translator=new Translator(this);
    }
    ModelGateway makeGateway(){return new ModelGateway(this);}
    void changed(){main.post(()->{Runnable r=observer;if(r!=null)r.run();});}
    void message(String msg){status=msg;changed();}
    void error(String msg){lastError=status=msg;changed();}
    void failure(Exception e){
        if(e instanceof Net.ApiException err){
            quota=err.status==429||err.code.contains("usage_");
            if(err.halt())stop();
            if(quota)error(getString(R.string.lens_rate_limited));
            else if(err.status==401||err.code.equals("invalid_grant"))
                error(getString(keyMode()?R.string.lens_api_auth_failed:R.string.lens_retry_sign_in));
            else error(err.getMessage());
        }else error(getString(R.string.lens_connection_failed));
    }
    static boolean usable(JSONObject account){
        return account!=null&&!account.optString("access_token").isEmpty()&&
            Arrays.asList(account.optString("scope").split("\\s+")).contains("chatgpt.tokens.use.direct");
    }
    void signedIn(JSONObject account){
        if(usable(account)){
            message("연결되었습니다. 번역 모델을 선택하세요.");
            refreshModels(true);
        }else error("ChatGPT 요금제 사용 권한이 필요합니다. 다시 로그인해 권한을 확인하세요.");
    }
    boolean keyMode(){return credentials.keyMode();}
    void refreshModels(boolean force){
        if(!TranslationConsent.accepted(prefs))return;
        if(auth.signingOut())return;
        if(loading||(!force&&!models.isEmpty()&&SystemClock.elapsedRealtime()-loadedAt<300000))return;
        int generation=catalogVersion.incrementAndGet();
        loading=true;changed();
        io.execute(()->{
            try{
                if(!TranslationConsent.accepted(prefs)||auth.signingOut()||generation!=catalogVersion.get())return;
                JSONObject active=credentials.active();
                if(!keyMode()&&!usable(active))throw new Net.ApiException("authentication",401,"");
                List<ModelGateway.Model> catalog=api.models();
                if(generation!=catalogVersion.get())return;
                models=new ArrayList<>(catalog);
                loadedAt=SystemClock.elapsedRealtime();
                if(catalog.isEmpty()){stop();error("사용 가능한 모델이 없습니다. ChatGPT 권한을 확인하세요.");}
                else if(!prefs.model().isEmpty()&&!hasModel(prefs.model())){
                    stop();prefs.putText("model","");error("현재 계정에서 사용할 모델을 다시 선택하세요.");
                }else{lastError="";quota=false;changed();}
            }catch(Exception e){if(generation==catalogVersion.get())failure(e);}
            finally{if(generation==catalogVersion.get()){loading=false;changed();}}
        });
    }
    boolean hasModel(String slug){
        for(ModelGateway.Model m:models)if(m.slug().equals(slug))return true;
        return false;
    }
    void resetTranslations(){
        catalogVersion.incrementAndGet();loading=false;models=List.of();quota=false;
        invalidate(true);
    }
    void invalidate(boolean clear){
        revision.incrementAndGet();
        translator.cancel(clear);changed();
    }
    void stop(){
        prefs.setEnabled(false);
        invalidate(true);
    }
    boolean allowed(String category){
        return !auth.signingOut()&&TranslationConsent.accepted(prefs)&&prefs.enabled()&&!prefs.model().isEmpty()&&
            ("captions".equals(category)||"comments".equals(category)||"chat".equals(category))&&prefs.flag(category,true);
    }
    boolean manualReady(){
        if(auth.signingOut()||!TranslationConsent.accepted(prefs)||prefs.model().isEmpty())return false;
        try{return keyMode()||usable(credentials.active());}
        catch(Exception e){return false;}
    }
    JSONObject config(){
        try{
            return new JSONObject().put("op","config").put("epoch",revision.get())
                .put("target",prefs.target()).put("uiLanguage",prefs.uiLanguage())
                .put("ads",prefs.flag("ads",true)).put("captions",allowed("captions"))
                .put("comments",allowed("comments")).put("chat",allowed("chat"))
                .put("dual",prefs.flag("dual",true)).put("on",!auth.signingOut()&&TranslationConsent.accepted(prefs)&&prefs.enabled()).put("manual",manualReady());
        }catch(Exception impossible){throw new AssertionError(impossible);}
    }
}

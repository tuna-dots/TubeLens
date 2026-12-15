package kr.tubelens.player;

import android.app.Application;
import android.content.res.Resources;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BooleanSupplier;

/** The web content is never given an account identifier, a model token or an auth endpoint. */
public class LensApplication extends Application {
    private final AppLanguage.LegacyResources languageResources=new AppLanguage.LegacyResources();
    final Handler main=new Handler(Looper.getMainLooper());
    final ExecutorService io=Executors.newFixedThreadPool(4);
    final AtomicInteger revision=new AtomicInteger(1);
    Preferences prefs;
    Credentials credentials;
    AuthManager auth;
    ModelGateway api;
    Translator translator;
    LocalTranslator local;
    volatile Runnable observer;
    volatile String status="",lastError="";
    volatile boolean loading,quota,testing;
    volatile Translator.Sample translationSample;
    volatile boolean translationTestFailed;
    volatile int translationTestError;
    private BooleanSupplier testRequest;
    volatile List<ModelGateway.Model> models=List.of();
    private final AtomicInteger catalogVersion=new AtomicInteger();
    private volatile long loadedAt;
    private volatile boolean switchingConnection;

    @Override public Resources getResources(){
        Resources original=super.getResources();
        return languageResources==null?original:languageResources.get(getBaseContext(),prefs,original);
    }

    @Override public void onCreate(){
        super.onCreate();
        if(!getPackageName().equals(getProcessName()))return;
        prefs=new Preferences(this);
        AppLanguage.migrateLegacySelection(this,prefs);
        credentials=new Credentials(this);
        auth=new AuthManager(this);
        api=makeGateway();
        translator=new Translator(this);
        if(BuildConfig.LOCAL_MODELS)local=new LocalTranslator(this);
        if(automaticPauseMessage()!=0&&!localMode())prefs.setEnabled(false);
        if(provider()==ApiProvider.GEMINI&&!prefs.model().isEmpty()&&!ApiProvider.GEMINI.acceptsModel(prefs.model()))
            clearUnavailableGeminiModel();
    }
    ModelGateway makeGateway(){return new ModelGateway(this);}
    void changed(){main.post(()->{Runnable r=observer;if(r!=null)r.run();});}
    void message(String msg){status=msg;changed();}
    void error(String msg){lastError=status=msg;changed();}
    void failure(Exception e){
        if(e instanceof Net.ApiException err){
            quota=err.status==402||err.status==429||err.code.contains("usage_");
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
    ApiProvider provider() {
        ApiEndpoint endpoint = endpoint();
        return endpoint == null ? null : endpoint.provider();
    }
    ApiEndpoint endpoint() {
        try { return credentials.apiEndpoint(); }
        catch (Exception e) { return null; }
    }
    boolean keyMode(){return provider()!=null;}
    boolean localMode(){return BuildConfig.LOCAL_MODELS&&prefs.flag("localMode",false);}
    boolean switchLocal(boolean enabled){
        if(!BuildConfig.LOCAL_MODELS||switchingConnection||auth.pending()||auth.signingOut())return false;
        if(localMode()==enabled)return true;
        // Suspend this provider without revoking its credentials, model or consent.
        switchingConnection=true;
        try{
            prefs.setEnabled(false);
            prefs.putFlag("localMode",enabled);
            resetTranslations();
            translator.resetConnection();
            if(!enabled){local.cancelDownload();local.release();}
            lastError=status="";
        }finally{switchingConnection=false;changed();}
        return true;
    }
    boolean hasEndpointConsent(ApiEndpoint expected) {
        if (localMode() || switchingConnection) return false;
        try {
            return Objects.equals(credentials.apiEndpoint(), expected) && TranslationConsent.accepted(prefs, expected);
        } catch (Exception e) { return false; }
    }
    boolean chatGptConsent(){return hasEndpointConsent(null);}
    boolean hasConsent(){return hasEndpointConsent(endpoint());}

    void changeConnection(ApiEndpoint endpoint, String key, boolean erase) throws Exception {
        switchingConnection = true;
        try {
            auth.cancel();
            boolean cleared = prefs.clearTranslationConnection();
            resetTranslations();
            translator.resetConnection();
            lastError = status = "";
            if (!cleared) throw new java.io.IOException("Could not save translation settings");
            prefs.putText("apiAutomaticPause","");
            if (endpoint != null || credentials.apiEndpoint() != null) credentials.setApiConnection(endpoint, key, erase);
            if (endpoint != null) TranslationConsent.setAccepted(prefs, endpoint);
        } finally {
            switchingConnection = false;
            changed();
        }
    }

    void refreshModels(boolean force){
        ApiEndpoint endpoint = endpoint();
        ApiProvider provider = endpoint == null ? null : endpoint.provider();
        boolean compatible = provider != null && provider.compatible;
        if(!hasEndpointConsent(endpoint)||auth.signingOut())return;
        if(loading||(!force&&!models.isEmpty()&&SystemClock.elapsedRealtime()-loadedAt<300000))return;
        int generation=catalogVersion.incrementAndGet();
        BooleanSupplier valid=()->generation==catalogVersion.get()&&hasEndpointConsent(endpoint)&&!auth.signingOut();
        loading=true;changed();
        io.execute(()->{
            try{
                if(!valid.getAsBoolean())return;
                if(provider==null&&!usable(credentials.active()))throw new Net.ApiException("authentication",401,"");
                List<ModelGateway.Model> catalog=api.models(provider,valid);
                main.post(()->{
                    if(!valid.getAsBoolean())return;
                    models=new ArrayList<>(catalog);
                    loadedAt=SystemClock.elapsedRealtime();
                    if(compatible){
                        if(catalog.isEmpty())message(getString(R.string.compat_models_unavailable));
                        else if(status.equals(getString(R.string.compat_models_unavailable)))message("");
                    }else if(provider==ApiProvider.GEMINI&&!prefs.model().isEmpty()&&!hasModel(prefs.model())){
                        clearUnavailableGeminiModel();
                    }else if(catalog.isEmpty()){stop();error(getString(R.string.dist_no_models));}
                    else if(!prefs.model().isEmpty()&&!hasModel(prefs.model())){
                        stop();prefs.putText("model","");error(getString(R.string.lens_choose_model));
                    }else{lastError="";quota=false;changed();}
                });
            }catch(Exception e){main.post(()->{
                if(!valid.getAsBoolean())return;
                if(compatible)message(getString(e instanceof Net.ApiException apiError && apiError.status==401
                    ?R.string.lens_api_auth_failed:R.string.compat_models_unavailable));
                else failure(e);
            });}
            finally{main.post(()->{if(generation==catalogVersion.get()){loading=false;changed();}});}
        });
    }
    boolean hasModel(String slug){
        ApiProvider provider = provider();
        if(provider==ApiProvider.GEMINI&&!provider.acceptsModel(slug))return false;
        if(provider!=null&&provider.compatible&&prefs.model().equals(slug)&&provider.acceptsModel(slug))return true;
        for(ModelGateway.Model m:models)if(m.slug().equals(slug))return true;
        return false;
    }
    private void clearUnavailableGeminiModel(){
        stop();
        prefs.putText("model","");
        error(getString(R.string.api_gemini_model_unavailable));
    }
    void selectTranslationModel(String model){
        boolean changed=!model.equals(prefs.model());
        prefs.putText("model",model);
        prefs.putText("reasoning","default");
        lastError="";
        invalidate(true);
        if(changed)translator.resumeAutomatic();
    }
    int automaticPauseMessage(){
        return switch(prefs.text("apiAutomaticPause","")){
            case "invalid_request" -> R.string.api_automatic_invalid_request;
            case "three_failures" -> R.string.api_automatic_three_failures;
            default -> 0;
        };
    }
    boolean canTestTranslation(ApiEndpoint endpoint,String model){
        return endpoint!=null&&endpoint.provider().acceptsModel(model)&&hasModel(model)
            &&hasEndpointConsent(endpoint)&&!auth.signingOut();
    }
    void testTranslation(ApiEndpoint endpoint){
        String model=prefs.model(),target=prefs.target(),style=prefs.style(),prompt=prefs.translationPrompt();
        if(testing||!canTestTranslation(endpoint,model))return;
        int generation=revision.get();
        BooleanSupplier valid=()->generation==revision.get()&&hasEndpointConsent(endpoint)&&!auth.signingOut();
        testRequest=valid;
        testing=true;
        translationSample=null;
        translationTestFailed=false;
        translationTestError=0;
        changed();
        io.execute(()->{
            Translator.Sample sample=null;
            int testError=0;
            try {
                if(!valid.getAsBoolean())return;
                sample=translator.test(endpoint.provider(),model,target,style,prompt,valid);
            } catch(Exception e){testError=testFailureMessage(e);}
            Translator.Sample result=sample;
            int error=testError;
            main.post(()->{
                if(!valid.getAsBoolean())return;
                if(result!=null){
                    if(automaticPauseMessage()!=0||quota){quota=false;lastError=status="";}
                    translator.resumeAutomatic();
                }
                translationSample=result;
                translationTestFailed=result==null;
                translationTestError=error;
                testRequest=null;
                testing=false;
                changed();
            });
        });
    }
    private static int testFailureMessage(Exception error){
        if(error instanceof AccountProtection.Block block)return AppSettings.protectionMessage(block.outcome.code());
        if(error instanceof Net.ApiException api){
            if(api.code.equals("api_key_invalid")||api.status==401)return R.string.lens_api_auth_failed;
            return switch(api.status){
                case 400,404,422 -> R.string.api_test_check_model;
                case 402,429 -> R.string.lens_rate_limited;
                case 403 -> R.string.api_test_check_permissions;
                case 500,502,503,504 -> R.string.api_test_service_unavailable;
                default -> api.refusal()||"translation_format".equals(api.code)||"target_language".equals(api.code)
                    ?R.string.api_test_check_response:R.string.compat_test_failed;
            };
        }
        return Net.networkFailure(error)?R.string.api_test_check_network:R.string.compat_test_failed;
    }
    void setTranslationPrompt(String value){
        String prompt=TranslationPrompt.normalize(value);
        if(prompt.equals(prefs.translationPrompt()))return;
        prefs.setTranslationPrompt(prompt);
        if(local!=null)local.clearTestResult();
        invalidate(true,false);
    }
    void resetTranslations(){
        catalogVersion.incrementAndGet();loading=false;models=List.of();quota=false;
        invalidate(true);
    }
    void invalidate(boolean clear){invalidate(clear,true);}
    private void invalidate(boolean clear,boolean all){
        revision.incrementAndGet();
        if(!all&&testRequest!=null)api.cancelRequest(testRequest);
        testRequest=null;
        testing=false;
        translationSample=null;
        translationTestFailed=false;
        translationTestError=0;
        translator.cancel(clear,all);changed();
    }
    void stop(){
        prefs.setEnabled(false);
        invalidate(true);
    }
    boolean allowed(String category){
        return (localMode()?local.ready():!auth.signingOut()&&hasConsent()&&!prefs.model().isEmpty())&&prefs.enabled()&&
            ("captions".equals(category)||"comments".equals(category)||"chat".equals(category))&&prefs.flag(category,true);
    }
    boolean manualReady(){
        if(localMode())return local.ready();
        if(auth.signingOut()||!hasConsent()||prefs.model().isEmpty())return false;
        try{return keyMode()||usable(credentials.active());}
        catch(Exception e){return false;}
    }
    JSONObject config(){
        try{
            return new JSONObject().put("op","config").put("epoch",revision.get())
                .put("localModel",localMode())
                .put("target",prefs.target()).put("uiLanguage",prefs.uiLanguage())
                .put("captionPriority",new JSONArray(prefs.captionPriority()))
                .put("allowAutoCaptions",prefs.flag(Preferences.ALLOW_AUTO_CAPTIONS,false))
                .put("originalFirst",prefs.flag(Preferences.ORIGINAL_FIRST,false))
                .put("ads",prefs.flag("ads",true)).put("captions",allowed("captions"))
                .put("comments",allowed("comments")).put("commentAhead",prefs.flag("commentAhead",false)).put("chat",allowed("chat"))
                .put("dual",prefs.flag("dual",true)).put("on",prefs.enabled()&&(localMode()?local.ready():!auth.signingOut()&&hasConsent())).put("manual",manualReady());
        }catch(Exception impossible){throw new AssertionError(impossible);}
    }
    @Override public void onTrimMemory(int level){
        super.onTrimMemory(level);
        if(local!=null&&level>=TRIM_MEMORY_UI_HIDDEN)local.release();
    }
}

package kr.tubelens.player;

import android.util.Log;
import java.io.File;
import java.io.StringReader;
import java.util.List;
import java.util.function.BooleanSupplier;
import org.json.JSONArray;
import org.json.JSONObject;

/** Opt-in fixture only in the debuggable variant. No account or external model is used. */
public final class DebugApplication extends LensApplication {
    @Override ModelGateway makeGateway(){
        if(!new File(getFilesDir(),"local-fixtures").isFile())return super.makeGateway();
        return new ModelGateway(this){
            @Override List<Model> models(ApiProvider provider, BooleanSupplier valid){return List.of(new Model("test-stream","테스트 응답"));}
            @Override String complete(ApiProvider provider, JSONObject body, BooleanSupplier valid, ResponseCodec.PartialRows partial)throws Exception{
                if(body.optBoolean("store",true)||!body.optBoolean("stream")||!"test-stream".equals(body.getString("model")))throw new AssertionError("Wrong fixture");
                JSONArray inputs=new JSONObject(body.getJSONArray("input").getJSONObject(0).getString("content")).getJSONArray("items");
                JSONArray translations=new JSONArray();
                for(int i=inputs.length()-1;i>=0;i--){
                    JSONObject row=inputs.getJSONObject(i);String src=row.getString("text");
                    if(row.getInt("id")!=i)throw new AssertionError("IDs");
                    String label="시험 번역 "+(i+1)+"  ·  "+src.length()+"자";
                    if(body.optString("instructions").contains("video description.")){
                        label+="\n두 번째 행\n세 번째 행\n네 번째 행\n다섯 번째 행\n00:00 마지막 행";
                    }
                    translations.put(new JSONObject().put("id",i).put("source_language","und").put("text",label));
                }
                String content=new JSONObject().put("translations",translations).toString();
                JSONObject delta=new JSONObject().put("type","response.output_text.delta").put("delta",content);
                String stream="data: "+delta+"\n\ndata: {\"type\":\"response.completed\"}\n\n";
                Thread.sleep(680);
                if(!valid.getAsBoolean())throw new TranslationCancelled();
                return ResponseCodec.read(new StringReader(stream),partial);
            }
        };
    }
    @Override public void onCreate(){
        super.onCreate();
        if(!getPackageName().equals(getProcessName()))return;
        try{
            if(new File(getFilesDir(),"local-fixtures").isFile()){
                JSONObject account=new JSONObject().put("id","local-only").put("label","로컬 응답 시험")
                   .put("access_token","local-only").put("scope","chatgpt.tokens.use.direct");
                credentials.put(account);
                TranslationConsent.setAccepted(prefs,null);
                prefs.putText("model","test-stream");
                prefs.setEnabled(!new File(getFilesDir(),"manual-only").exists());
                prefs.putFlag("welcome",true);
                models=api.models(null,this::chatGptConsent);
                io.execute(NativeChecks::check);
                Log.i("LensTest","debug fixture active");
            }else if(credentials.active()!=null&&"local-only".equals(credentials.active().optString("id"))){
                prefs.clearTranslationConnection();
                credentials.clearTokens("local-only");prefs.putText("model","");prefs.setEnabled(false);
            }
        }catch(Exception e){throw new AssertionError(e);}
    }
}

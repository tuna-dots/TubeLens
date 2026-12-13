package kr.tubelens.player;

import org.json.JSONArray;
import org.json.JSONObject;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.BooleanSupplier;

/** Only this native transport sends authenticated inference requests. */
class ModelGateway {
    record Model(String slug,String label){}
    private static final String API="https://api.openai.com/v1/";
    private final LensApplication app;
    private final Set<HttpURLConnection> active=ConcurrentHashMap.newKeySet();

    ModelGateway(LensApplication app){this.app=app;}
    private String token(boolean byKey) throws Exception{
        if(!TranslationConsent.accepted(app.prefs)||byKey!=app.keyMode())throw new TranslationCancelled();
        return byKey?app.credentials.apiKey():app.auth.token();
    }
    List<Model> models() throws Exception{
        boolean byKey=app.keyMode();
        JSONObject result=Net.json(API+"models",token(byKey),null,null);
        JSONArray entries=result.getJSONArray(byKey?"data":"models");
        List<Model> available=new ArrayList<>();
        for(int i=0;i<entries.length();i++){
            JSONObject item=entries.getJSONObject(i);
            if(byKey){
                String id=item.optString("id");
                if(id.matches("gpt-[0-9][a-zA-Z0-9._-]{0,110}")&&!id.matches(".*(audio|realtime|transcribe|tts|image|search|codex|deep-research).*"))
                    available.add(new Model(id,id));
                continue;
            }
            String slug=item.optString("slug");
            if("list".equals(item.optString("visibility"))&&slug.matches("[A-Za-z0-9_:.\\-/]{1,128}")){
                available.add(new Model(slug,item.optString("display_name",slug)));
            }
        }
        return available;
    }
    String complete(JSONObject body, BooleanSupplier valid) throws Exception{
        String token=token(app.keyMode());
        if(!valid.getAsBoolean())throw new TranslationCancelled();
        HttpURLConnection c=Net.open(API+"responses",token,body.toString(),"application/json");
        active.add(c);
        try{
            if(!valid.getAsBoolean())throw new TranslationCancelled();
            Net.check(c);
            try(InputStreamReader reader=new InputStreamReader(c.getInputStream(),StandardCharsets.UTF_8)){
                return ResponseCodec.read(reader);
            }
        }finally{active.remove(c);c.disconnect();}
    }
    void cancel(){
        for(HttpURLConnection c:active)app.io.execute(c::disconnect);
    }
}

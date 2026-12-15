package kr.tubelens.player;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Resources;
import java.util.*;

public final class Preferences {
    static final String ALLOW_AUTO_CAPTIONS="allowAutoCaptions";
    static final String ORIGINAL_FIRST="originalFirst";
    private static final String TRANSLATION_PROMPT="translationPrompt";
    private static final String CAPTION_PRIORITY="captionPriority";
    private final Context context;
    final SharedPreferences store;
    public Preferences(Context c){
        Context application=c.getApplicationContext();
        context=application==null?c:application;
        store=c.getSharedPreferences("settings",Context.MODE_PRIVATE);
    }
    public boolean enabled(){return store.getBoolean("enabled",false);}
    public void setEnabled(boolean value){store.edit().putBoolean("enabled",value).apply();}
    public String text(String name,String fallback){return store.getString(name,fallback);}
    public boolean flag(String name,boolean fallback){return store.getBoolean(name,fallback);}
    public int number(String name,int fallback){return store.getInt(name,fallback);}
    public void putText(String name,String value){store.edit().putString(name,value).apply();}
    public void putFlag(String name,boolean value){store.edit().putBoolean(name,value).apply();}
    public void putNumber(String name,int value){store.edit().putInt(name,value).apply();}
    boolean clearTranslationConnection() {
        return store.edit().putBoolean(TranslationConsent.LEGACY_KEY, false)
            .remove(TranslationConsent.SCOPE_KEY).putBoolean("enabled", false)
            .remove("model").remove("reasoning").commit();
    }
    public String model(){return text("model","");}
    public String target(){
        String selected=LanguageRules.supported(text("target",""));
        return selected.isEmpty()?deviceLanguage():selected;
    }
    public String targetSetting(){return LanguageRules.supported(text("target",""));}
    List<String> captionPriority(){
        Set<String> languages=new LinkedHashSet<>();
        for(String code:text(CAPTION_PRIORITY,"").split(",")){
            if(LanguageRules.index(code)>=0)languages.add(code);
        }
        return new ArrayList<>(languages);
    }
    void setCaptionPriority(List<String> languages){
        putText(CAPTION_PRIORITY,String.join(",",languages));
    }
    public String uiLanguage(){return AppLanguage.effective(context,this);}
    static String deviceLanguage(){
        Locale locale=Resources.getSystem().getConfiguration().getLocales().get(0);
        return LanguageRules.deviceDefault(locale==null?Locale.getDefault():locale);
    }
    public String style(){return text("style","default");}
    String translationPrompt(){return TranslationPrompt.normalize(text(TRANSLATION_PROMPT,""));}
    void setTranslationPrompt(String value){
        SharedPreferences.Editor edit=store.edit();
        if(value.isEmpty())edit.remove(TRANSLATION_PROMPT);
        else edit.putString(TRANSLATION_PROMPT,value);
        edit.apply();
    }
    public String reasoning(){return text("reasoning","default");}
    public String identity(){return model()+"|"+target()+"|"+style()+"|"+reasoning();}
}

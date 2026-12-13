package kr.tubelens.player;

import java.lang.Character.UnicodeScript;
import java.text.Normalizer;
import java.util.Arrays;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

public final class LanguageRules {
    public static final String[] CODES={"ko","en","ja","zh-Hans","zh-Hant","es","pt","de","fr","ru","it","tr","ar","vi","id","hi","th"};
    public static final String[] LABELS={"한국어","English","日本語","简体中文","繁體中文","Español","Português","Deutsch","Français","Русский","Italiano","Türkçe","العربية","Tiếng Việt","Bahasa Indonesia","हिन्दी","ไทย"};
    private static final String[] ENGLISH={"Korean","English","Japanese","Simplified Chinese","Traditional Chinese","Spanish","Portuguese","German","French","Russian","Italian","Turkish","Arabic","Vietnamese","Indonesian","Hindi","Thai"};
    private static final Pattern NON_TEXT=Pattern.compile("(?:https?://|www\\.)\\S+|[@#][\\p{L}\\p{N}_.-]+",Pattern.CASE_INSENSITIVE);

    public static int index(String code){return Arrays.asList(CODES).indexOf(code);}
    public static String targetName(String code){return ENGLISH[Math.max(0,index(code))];}

    /** An unqualified Chinese track does not specify a writing system. */
    public static String supported(String tag){
        if(tag==null||tag.trim().isEmpty())return "";
        Locale locale=Locale.forLanguageTag(tag.trim().replace('_','-'));
        String language=locale.getLanguage();
        if(language.equals("in"))language="id";
        if(language.equals("zh")){
            if(locale.getScript().equals("Hant"))return "zh-Hant";
            if(locale.getScript().equals("Hans"))return "zh-Hans";
            return switch(locale.getCountry()){
                case "TW","HK","MO" -> "zh-Hant";
                case "CN","SG","MY" -> "zh-Hans";
                default -> "";
            };
        }
        return index(language)>=0?language:"";
    }

    public static String deviceDefault(Locale locale){
        String code=supported(locale.toLanguageTag());
        return !code.isEmpty()?code:locale.getLanguage().equals("zh")?"zh-Hans":"en";
    }

    static String readable(String text){
        return NON_TEXT.matcher(Normalizer.normalize(text,Normalizer.Form.NFC)).replaceAll("");
    }

    public static boolean readableInput(String text){
        return text!=null&&text.length()<=6000&&readable(text).codePoints().anyMatch(Character::isLetter);
    }

    public static boolean needs(String text,String target){
        if(!readableInput(text))return false;
        int hangul=0,kana=0,han=0,latin=0,other=0;
        for(int c:readable(text).codePoints().toArray()){
            if(!Character.isLetter(c))continue;
            switch(UnicodeScript.of(c)){
                case HANGUL -> hangul++;
                case HIRAGANA,KATAKANA -> kana++;
                case HAN -> han++;
                case LATIN -> latin++;
                case COMMON,INHERITED -> {}
                default -> other++;
            }
        }
        // Leave uncertain cases to model detection. Han, Cyrillic, Arabic,
        // Devanagari and Latin are shared by multiple languages.
        if(target.equals("ko")&&hangul>0&&kana==0&&han==0&&other==0)
            return latin>Math.max(10,hangul*0.7);
        if(target.equals("ja")&&kana>0&&hangul==0&&other==0)
            return latin>Math.max(10,(kana+han)*0.7);
        return !(target.equals("th")&&readable(text).codePoints().filter(Character::isLetter)
            .allMatch(c->UnicodeScript.of(c)==UnicodeScript.THAI));
    }

    public static boolean missing(String original,String translated,String target){
        String source=readable(original).trim(),result=readable(translated).trim();
        if(source.codePoints().noneMatch(Character::isLetter))return false;
        if(source.equals(result)&&(source.matches("(?i)(AI|API|USB|CPU|GPU|GPT|SNS|URL|HTML|CSS|SQL|VR|AR|PC|OpenAI|ChatGPT)")||source.matches("(?=.{1,32}$)(?=.*[A-Za-z])(?=.*\\d)[A-Za-z\\d._+/\\-]+")))return false;
        if(source.matches("(?i)(lol|lmao|rofl|www+|草)[!?.\\s]*")&&result.codePoints().noneMatch(Character::isLetter)&&result.codePoints().anyMatch(c->c>=0x1F300))return false;
        int match=0,foreign=0;
        for(int c:result.codePoints().toArray()){
            if(!Character.isLetter(c))continue;
            UnicodeScript script=UnicodeScript.of(c);
            if(matches(script,target))match++;
            else if(script!=UnicodeScript.COMMON&&script!=UnicodeScript.INHERITED&&script!=UnicodeScript.LATIN)foreign++;
        }
        return match==0||foreign>match;
    }

    private static boolean matches(UnicodeScript script,String code){
        return switch(code){
            case "ko" -> script==UnicodeScript.HANGUL;
            case "ja" -> script==UnicodeScript.HAN||script==UnicodeScript.HIRAGANA||script==UnicodeScript.KATAKANA;
            case "zh-Hans","zh-Hant" -> script==UnicodeScript.HAN;
            case "ru" -> script==UnicodeScript.CYRILLIC;
            case "th" -> script==UnicodeScript.THAI;
            case "ar" -> script==UnicodeScript.ARABIC;
            case "hi" -> script==UnicodeScript.DEVANAGARI;
            default -> script==UnicodeScript.LATIN;
        };
    }

    public static String[] efforts(String model){
        if(Set.of("gpt-6-luna","gpt-6-sol","gpt-5.6-luna","gpt-5.6-terra","gpt-5.6-sol","gpt-5.6").contains(model))return new String[]{"default","none","low","medium","high","xhigh","max"};
        if(Set.of("gpt-6-astra","gpt-6.1-sol").contains(model))return new String[]{"default","low","medium","high","xhigh","max"};return new String[]{"default"};
    }
}

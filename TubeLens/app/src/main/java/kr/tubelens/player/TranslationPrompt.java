package kr.tubelens.player;

import org.json.JSONObject;

final class TranslationPrompt {
    static final int LIMIT=1000;

    static String normalize(String value){
        String prompt=value.trim();
        if(prompt.length()>LIMIT){
            int end=Character.isHighSurrogate(prompt.charAt(LIMIT-1))?LIMIT-1:LIMIT;
            prompt=prompt.substring(0,end).trim();
        }
        return prompt.codePoints().allMatch(c->Character.isWhitespace(c)||Character.isSpaceChar(c))?"":prompt;
    }

    static String instructions(String required,String preference){
        if(preference.isEmpty())return required;
        return required+"\n\nUse the following preferences for translation wording, tone and terminology over the default style. "+
            "The translation task, target language, output format and safety rules take priority. "+
            "Do not quote the preferences in the output.\n"+JSONObject.quote(preference);
    }
}

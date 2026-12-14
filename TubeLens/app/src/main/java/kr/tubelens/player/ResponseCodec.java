package kr.tubelens.player;

import java.io.*;
import java.util.*;
import java.util.function.BiConsumer;
import java.util.function.LongConsumer;
import java.util.regex.Pattern;
import org.json.*;

public final class ResponseCodec {
    public record Item(String text,String language){}
    public static String read(Reader source) throws Exception{
        return read(source,null);
    }
    static String read(Reader source,PartialRows partial) throws Exception{
        return read(source,partial,null);
    }
    static String read(Reader source,PartialRows partial,LongConsumer tokens) throws Exception{
        BufferedReader reader=new BufferedReader(source);StringBuilder data=new StringBuilder(),output=new StringBuilder();boolean completed=false,refused=false;int size=0;
        String line;while((line=reader.readLine())!=null){size+=line.length();if(size>1000000)throw new IOException("번역 응답이 너무 큽니다.");
            if(!line.isEmpty()){if(line.startsWith("data:")){if(data.length()>0)data.append('\n');data.append(line.substring(5).trim());}continue;}
            if(data.length()==0)continue;String raw=data.toString();data.setLength(0);if(raw.equals("[DONE]"))continue;
            JSONObject event=new JSONObject(raw);String type=event.optString("type");
            if(tokens!=null&&(type.equals("response.completed")||type.equals("response.incomplete")||type.equals("response.failed"))){
                JSONObject response=event.optJSONObject("response");
                if(response!=null)tokens.accept(ProviderProtocol.reportedTokens(ApiProvider.OPENAI,response));
            }
            if(type.equals("response.output_text.delta")){
                output.append(event.getString("delta"));
                if(output.length()>120000)throw new Net.ApiException("translation_format",0,"");
                if(partial!=null&&!refused)partial.accept(output);
            }
            else if(type.startsWith("response.refusal.")||type.equals("response.content_part.done")&&event.optJSONObject("part")!=null&&event.getJSONObject("part").optString("type").equals("refusal"))refused=true;
            else if(type.equals("response.failed")||type.equals("error")){JSONObject error=event.optJSONObject("response");if(error==null)error=event;error=error.optJSONObject("error");throw new Net.ApiException(error==null?"response_failed":error.optString("code","response_failed"),0,error==null?"":error.optString("param"));}
            else if(type.equals("response.incomplete"))throw new IOException("번역 응답이 완성되지 않았습니다.");
            else if(type.equals("response.completed")){
                completed=true;JSONObject response=event.optJSONObject("response");JSONArray rows=response==null?null:response.optJSONArray("output");StringBuilder fallback=new StringBuilder();
                if(rows!=null)for(int i=0;i<rows.length();i++){JSONArray content=rows.getJSONObject(i).optJSONArray("content");if(content!=null)for(int j=0;j<content.length();j++){JSONObject part=content.getJSONObject(j);refused|=part.optString("type").equals("refusal");if(part.optString("type").equals("output_text"))fallback.append(part.optString("text"));}}
                if(output.length()==0)output.append(fallback);break;
            }
        }
        if(!completed)throw new EOFException("번역 연결이 도중에 끊겼습니다.");if(refused)throw new Net.ApiException("model_refused",0,"");if(output.length()==0||output.length()>120000)throw new Net.ApiException("translation_format",0,"");return output.toString();
    }
    public static List<Item> parse(String raw,int expected) throws Net.ApiException{
        try{
            JSONArray items=new JSONObject(raw.trim().replaceFirst("^```(?:json)?\\s*","").replaceFirst("\\s*```$","")).getJSONArray("translations");
            if(items.length()!=expected)throw new IllegalArgumentException();Item[] result=new Item[expected];
            for(int i=0;i<items.length();i++){
                Row row=parseRow(items.get(i),expected);
                if(result[row.id()]!=null)throw new IllegalArgumentException();
                result[row.id()]=row.item();
            }
            return Arrays.asList(result);
        }catch(Exception e){throw new Net.ApiException("translation_format",0,"");}
    }
    private record Row(int id,Item item){}
    private static Row parseRow(Object value,int expected) throws JSONException{
        int id;
        Object rawLanguage,rawText;
        if(value instanceof JSONArray tuple){
            if(tuple.length()!=3)throw new IllegalArgumentException();
            id=exactId(tuple.get(0));rawLanguage=tuple.get(1);rawText=tuple.get(2);
        }else{
            JSONObject row=(JSONObject)value;
            id=exactId(row.get("id"));rawLanguage=row.get("source_language");rawText=row.get("text");
        }
        if(id<0||id>=expected||!(rawLanguage instanceof String language)||!(rawText instanceof String text)
            ||text.trim().isEmpty()||text.length()>20000)throw new IllegalArgumentException();
        if(!language.matches("[a-z]{2,3}(-[A-Za-z]{2,8})?|mixed|und"))language="und";
        return new Row(id,new Item(text,language));
    }

    /** Scans appended JSON for complete array rows, without waiting for the closing array. */
    static final class PartialRows {
        private static final Pattern PREFIX=Pattern.compile("\\s*(?:```(?:json)?\\s*)?\\{\\s*\"translations\"\\s*:\\s*\\[");
        private final boolean[] seen;
        private final BiConsumer<Integer,Item> publish;
        private int cursor,start,depth;
        private boolean prefixed,closed,quoted,escaped,separator;

        PartialRows(int expected,BiConsumer<Integer,Item> publish){
            seen=new boolean[expected];
            this.publish=publish;
        }
        void accept(CharSequence output){
            if(closed)return;
            if(!prefixed){
                var match=PREFIX.matcher(output);
                if(!match.lookingAt()){
                    closed=!match.hitEnd();
                    return;
                }
                cursor=match.end();
                prefixed=true;
            }
            while(cursor<output.length()&&!closed){
                char ch=output.charAt(cursor++);
                if(depth==0){
                    if(Character.isWhitespace(ch))continue;
                    if(ch==']'){closed=true;continue;}
                    if(separator){
                        if(ch==',')separator=false;
                        else closed=true;
                    }else if(ch=='{'||ch=='['){
                        start=cursor-1;
                        depth=1;
                    }else closed=true;
                }else if(quoted){
                    if(escaped)escaped=false;
                    else if(ch=='\\')escaped=true;
                    else if(ch=='"')quoted=false;
                }else if(ch=='"'){
                    quoted=true;
                }else if(ch=='{'||ch=='['){
                    depth++;
                }else if((ch=='}'||ch==']')&&--depth==0){
                    separator=true;
                    publishRow(output.subSequence(start,cursor).toString());
                }
            }
        }
        private void publishRow(String raw){
            Row row;
            try{
                row=parseRow(raw.startsWith("{")?new JSONObject(raw):new JSONArray(raw),seen.length);
            }catch(JSONException|IllegalArgumentException invalid){
                return;
            }
            if(!seen[row.id()]){
                seen[row.id()]=true;
                publish.accept(row.id(),row.item());
            }
        }
    }
    private static int exactId(Object id){if(!(id instanceof Number n)||n.doubleValue()!=n.intValue())throw new IllegalArgumentException();return n.intValue();}
    public static JSONObject format() throws JSONException{
        return new JSONObject("{\"type\":\"json_schema\",\"name\":\"translations\",\"strict\":true,\"schema\":{\"type\":\"object\",\"properties\":{\"translations\":{\"type\":\"array\",\"items\":{\"type\":\"object\",\"properties\":{\"id\":{\"type\":\"integer\"},\"source_language\":{\"type\":\"string\"},\"text\":{\"type\":\"string\"}},\"required\":[\"id\",\"source_language\",\"text\"],\"additionalProperties\":false}}},\"required\":[\"translations\"],\"additionalProperties\":false}}");
    }
}

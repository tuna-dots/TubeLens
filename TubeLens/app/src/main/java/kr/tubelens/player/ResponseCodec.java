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
        BufferedReader reader=new BufferedReader(source);
        StringBuilder data=new StringBuilder(),output=new StringBuilder();
        Net.ApiException refused=null;
        boolean completed=false;
        int size=0;
        try{
            while(true){
                String line=reader.readLine();
                if(line==null){
                    if(data.length()==0)break;
                    line="";
                }
                size+=line.length();
                if(size>1000000)throw new IOException("번역 응답이 너무 큽니다.");
                if(!line.isEmpty()){
                    if(line.startsWith("data:")){
                        if(data.length()>0)data.append('\n');
                        data.append(line.substring(5).trim());
                    }
                    continue;
                }
                if(data.length()==0)continue;
                String raw=data.toString();
                data.setLength(0);
                if(raw.equals("[DONE]"))continue;
                JSONObject event=new JSONObject(raw);
                String type=event.optString("type");
                JSONObject response=event.optJSONObject("response");
                if(Set.of("response.completed","response.failed","response.incomplete").contains(type))
                    reportUsage(response,tokens);
                Net.ApiException failure=ProviderFailure.inspect(ApiProvider.OPENAI,event,0);
                if(failure!=null){
                    if(!failure.protectionCode().equals("refusal")||type.equals("response.completed"))throw failure;
                    refused=failure;
                }
                if(type.equals("response.output_text.delta")&&refused==null){
                    output.append(event.getString("delta"));
                    if(output.length()>120000)throw new Net.ApiException("translation_format",0,"");
                    if(partial!=null)partial.accept(output);
                }else if(type.equals("response.completed")){
                    completed=true;
                    if(output.length()==0)appendText(response,output);
                    break;
                }
            }
        }catch(Exception error){
            if(refused!=null&&(!(error instanceof Net.ApiException api)||
                !(api.refusal()||api.protectionCode().startsWith("account_"))))throw refused;
            throw error;
        }
        if(refused!=null)throw refused;
        if(!completed)throw new EOFException("번역 연결이 도중에 끊겼습니다.");
        return completedText(output);
    }

    static String readJson(Reader reader,LongConsumer tokens) throws Exception{
        StringBuilder raw=new StringBuilder();
        char[] buffer=new char[4096];
        int read;
        while((read=reader.read(buffer))!=-1){
            if(raw.length()+read>1000000)throw new IOException("번역 응답이 너무 큽니다.");
            raw.append(buffer,0,read);
        }
        JSONObject response=new JSONObject(raw.toString());
        reportUsage(response,tokens);
        Net.ApiException failure=ProviderFailure.inspect(ApiProvider.OPENAI,response,0);
        if(failure!=null)throw failure;
        if(!"completed".equals(response.optString("status")))throw new Net.ApiException("response_failed",0,"");
        StringBuilder output=new StringBuilder();
        appendText(response,output);
        return completedText(output);
    }

    private static void reportUsage(JSONObject response,LongConsumer tokens){
        if(response!=null&&tokens!=null&&response.optJSONObject("usage")!=null)
            tokens.accept(ProviderProtocol.reportedTokens(ApiProvider.OPENAI,response));
    }

    private static String completedText(StringBuilder output) throws Net.ApiException{
        if(output.length()==0||output.length()>120000)throw new Net.ApiException("translation_format",0,"");
        return output.toString();
    }

    private static void appendText(JSONObject response,StringBuilder output){
        JSONArray rows=response==null?null:response.optJSONArray("output");
        for(int i=0;rows!=null&&i<rows.length();i++){
            JSONObject row=rows.optJSONObject(i);
            JSONArray parts=row==null?null:row.optJSONArray("content");
            for(int j=0;parts!=null&&j<parts.length();j++){
                JSONObject part=parts.optJSONObject(j);
                if(part!=null&&part.optString("type").equals("output_text"))output.append(part.optString("text"));
            }
        }
    }

    public static List<Item> parse(String raw,int expected) throws Net.ApiException{
        try{
            JSONObject reply=new JSONObject(raw.trim().replaceFirst("^```(?:json)?\\s*","").replaceFirst("\\s*```$",""));
            if("refused".equals(reply.optString("status")))throw new Net.ApiException("model_refused",0,"");
            JSONArray items=reply.getJSONArray("translations");
            if(items.length()!=expected)throw new IllegalArgumentException();
            Item[] result=new Item[expected];
            for(int i=0;i<items.length();i++){
                Row row=parseRow(items.get(i),expected);
                if(result[row.id()]!=null)throw new IllegalArgumentException();
                result[row.id()]=row.item();
            }
            return Arrays.asList(result);
        }catch(Net.ApiException e){throw e;}
        catch(Exception e){throw new Net.ApiException("translation_format",0,"");}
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
            if("__TUBELENS_REFUSED__".equals(row.item().text().trim()))return;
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

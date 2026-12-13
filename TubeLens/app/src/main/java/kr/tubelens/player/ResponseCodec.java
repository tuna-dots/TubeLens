package kr.tubelens.player;

import java.io.*;
import java.util.*;
import org.json.*;

public final class ResponseCodec {
    public record Item(String text,String language){}
    public static String read(Reader source) throws Exception{
        BufferedReader reader=new BufferedReader(source);StringBuilder data=new StringBuilder(),output=new StringBuilder();boolean completed=false,refused=false;int size=0;
        String line;while((line=reader.readLine())!=null){size+=line.length();if(size>1000000)throw new IOException("번역 응답이 너무 큽니다.");
            if(!line.isEmpty()){if(line.startsWith("data:")){if(data.length()>0)data.append('\n');data.append(line.substring(5).trim());}continue;}
            if(data.length()==0)continue;String raw=data.toString();data.setLength(0);if(raw.equals("[DONE]"))continue;
            JSONObject event=new JSONObject(raw);String type=event.optString("type");
            if(type.equals("response.output_text.delta"))output.append(event.getString("delta"));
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
                Object value=items.get(i);int id;String language,text;
                if(value instanceof JSONArray tuple){if(tuple.length()!=3)throw new IllegalArgumentException();id=exactId(tuple.get(0));language=tuple.getString(1);text=tuple.getString(2);}
                else{JSONObject row=(JSONObject)value;id=exactId(row.get("id"));language=row.getString("source_language");text=row.getString("text");}
                if(value instanceof JSONObject original && !(original.get("text") instanceof String))throw new IllegalArgumentException();
                if(id<0||id>=expected||result[id]!=null||text.trim().isEmpty()||text.length()>20000)throw new IllegalArgumentException();
                if(!language.matches("[a-z]{2,3}(-[A-Za-z]{2,8})?|mixed|und"))language="und";result[id]=new Item(text,language);
            }
            return Arrays.asList(result);
        }catch(Exception e){throw new Net.ApiException("translation_format",0,"");}
    }
    private static int exactId(Object id){if(!(id instanceof Number n)||n.doubleValue()!=n.intValue())throw new IllegalArgumentException();return n.intValue();}
    public static JSONObject format() throws JSONException{
        return new JSONObject("{\"type\":\"json_schema\",\"name\":\"translations\",\"strict\":true,\"schema\":{\"type\":\"object\",\"properties\":{\"translations\":{\"type\":\"array\",\"items\":{\"type\":\"object\",\"properties\":{\"id\":{\"type\":\"integer\"},\"source_language\":{\"type\":\"string\"},\"text\":{\"type\":\"string\"}},\"required\":[\"id\",\"source_language\",\"text\"],\"additionalProperties\":false}}},\"required\":[\"translations\"],\"additionalProperties\":false}}");
    }
}

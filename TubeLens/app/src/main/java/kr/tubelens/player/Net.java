package kr.tubelens.player;

import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import org.json.*;

public final class Net {
    static long translationRetryDelay(Exception error){
        if(error instanceof TranslationCancelled)return -1;
        if(error instanceof ApiException api){
            if(api.halt()||api.refusal()||!java.util.Set.of(500,502,503,504).contains(api.status)||api.retryAfterMs>10000)return -1;
            return Math.max(750,api.retryAfterMs);
        }
        return networkFailure(error)?750:-1;
    }
    static boolean beforeConnectFailure(Throwable error){for(int i=0;error!=null&&i<8;i++,error=error.getCause())if(error instanceof UnknownHostException||error instanceof ConnectException)return true;return false;}
    static boolean networkFailure(Throwable error){for(int i=0;error!=null&&i<8;i++,error=error.getCause())if(error instanceof UnknownHostException||error instanceof SocketException||error instanceof SocketTimeoutException||error instanceof EOFException)return true;return false;}
    static String connectionMessage(Throwable error){
        for(Throwable cause=error;cause!=null;cause=cause.getCause())if(cause instanceof UnknownHostException)return "로그인 서버(auth.openai.com)의 주소를 찾지 못했습니다. Wi-Fi를 끄고 모바일 데이터로 바꾼 뒤 앱에서 다시 시도해 주세요. 계속되면 VPN·광고 차단·프라이빗 DNS 설정을 확인해 주세요.";
        if(networkFailure(error))return "로그인 서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 앱에서 다시 시도해 주세요.";
        if(error instanceof ApiException api&&api.code.equals("invalid_grant"))return "로그인 응답이 만료되었거나 이미 사용되었습니다. Continue with ChatGPT로 다시 로그인해 주세요.";
        return error instanceof ApiException ? error.getMessage() : "계정 연결을 확인할 수 없습니다. 다시 로그인해 주세요.";
    }
    public static class ApiException extends IOException {
        public final String code;public final int status;public final String param;long retryAfterMs;
        public ApiException(String code,int status,String param){super(message(code,status));this.code=code;this.status=status;this.param=param;}
        public boolean halt(){return status==401||status==402||status==429||(status==400||status==403)&&!refusal()||status==404||code.contains("usage_")||code.startsWith("subscription_sharing_");}
        public boolean refusal(){return code.equals("model_refused")||code.equals("content_filter")||code.equals("content_policy_violation")||code.equals("request_refused");}
        private static String message(String code,int status){if(status==429||code.contains("usage_"))return "사용량 또는 요청 한도에 도달했습니다. 사용량 확인 후 다시 시작해 주세요.";if(status==401)return "계정 연결을 갱신해야 합니다. 다시 로그인해 주세요.";if(code.contains("refus")||code.equals("content_filter")||code.equals("content_policy_violation"))return "모델이 일부 글의 번역을 거부했습니다. 다른 글은 계속 번역합니다.";if(code.equals("translation_format"))return "번역 응답 형식을 확인하지 못했습니다. 재시도를 눌러 주세요.";if(code.equals("target_language"))return "선택한 출력 언어의 번역을 받지 못했습니다.";if(status==400)return "선택한 모델 또는 요청 설정을 지원하지 않습니다. 모델과 추론 설정을 확인해 주세요.";return "번역 연결에 실패했습니다. 잠시 후 재시도해 주세요.";}
    }
    public static HttpURLConnection open(String url,String token,String body,String type) throws Exception{
        URI uri=URI.create(url);if(!uri.getScheme().equals("https")||!(uri.getHost().equals("api.openai.com")||uri.getHost().equals("auth.openai.com"))||uri.getUserInfo()!=null||uri.getPort()!=-1||uri.getFragment()!=null)throw new IOException("허용되지 않은 연결 주소입니다.");
        HttpURLConnection c=(HttpURLConnection)uri.toURL().openConnection();c.setInstanceFollowRedirects(false);c.setConnectTimeout(15000);c.setReadTimeout(60000);
        c.setUseCaches(false);if(token!=null)c.setRequestProperty("Authorization","Bearer "+token);
        if(body!=null){c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type",type);try(OutputStream os=c.getOutputStream()){os.write(body.getBytes(StandardCharsets.UTF_8));}catch(Exception error){c.disconnect();throw error;}}
        return c;
    }
    static HttpURLConnection apiConnection(ApiEndpoint endpoint, String model, String cursor,
                                           String key, String body) throws Exception {
        ApiProvider provider = endpoint.provider();
        String url = endpoint.base() + (body == null ? provider.modelPath(cursor) : provider.inferencePath(model));
        HttpURLConnection connection = (HttpURLConnection) URI.create(url).toURL().openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(60000);
        connection.setUseCaches(false);
        connection.setRequestProperty(provider.keyHeader,
            provider.keyHeader.equals("Authorization") ? "Bearer " + key : key);
        if (provider == ApiProvider.ANTHROPIC)
            connection.setRequestProperty("anthropic-version", "2026-10-21");
        if (body != null) {
            connection.setRequestMethod("POST");
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
        }
        return connection;
    }

    static void writeBody(HttpURLConnection connection, String body) throws IOException {
        if (body == null) return;
        try (OutputStream stream = connection.getOutputStream()) {
            stream.write(body.getBytes(StandardCharsets.UTF_8));
        }
    }

    static ApiException responseError(int status,String body){
        String code="http_"+status,param="";
        long retryAfter=0;
        try{
            Object error=new JSONObject(body).opt("error");
            if(error instanceof JSONObject object){
                code=object.optString("code",code);
                param=object.optString("param","");
                JSONArray details=object.optJSONArray("details");
                for(int i=0;details!=null&&i<details.length();i++){
                    JSONObject detail=details.optJSONObject(i);
                    if(detail==null)continue;
                    switch(detail.optString("@type")){
                        case "type.googleapis.com/google.rpc.ErrorInfo" -> {
                            if("API_KEY_INVALID".equals(detail.optString("reason")))code="api_key_invalid";
                        }
                        case "type.googleapis.com/google.rpc.RetryInfo" -> {
                            String delay=detail.optString("retryDelay");
                            if(delay.matches("[0-9]+(\\.[0-9]{1,9})?s")){
                                java.time.Duration duration=java.time.Duration.parse("PT"+delay);
                                long ms=duration.toMillis();
                                if(duration.getNano()%1_000_000!=0)ms=Math.addExact(ms,1);
                                retryAfter=Math.max(retryAfter,ms);
                            }
                        }
                    }
                }
            }else if(error instanceof String text&&text.matches("[a-zA-Z0-9_]+"))code=text;
        }catch(Exception ignored){}
        ApiException error=new ApiException(code,status,param);
        error.retryAfterMs=retryAfter;
        return error;
    }
    public static void check(HttpURLConnection c) throws Exception{
        int status=c.getResponseCode();
        if(status>=200&&status<300)return;
        String body="";
        try{body=read(c.getErrorStream(),64000);}catch(IOException ignored){}
        ApiException error=responseError(status,body);
        String header=c.getHeaderField("Retry-After");
        if(header!=null){
            String after=header.trim();
            try{
                long delay=after.matches("[0-9]+")?Math.multiplyExact(Long.parseLong(after),1000):
                    java.time.ZonedDateTime.parse(after,java.time.format.DateTimeFormatter.RFC_1123_DATE_TIME)
                        .toInstant().toEpochMilli()-System.currentTimeMillis();
                error.retryAfterMs=Math.max(error.retryAfterMs,delay);
            }catch(ArithmeticException|NumberFormatException tooLarge){
                error.retryAfterMs=Long.MAX_VALUE;
            }catch(java.time.DateTimeException ignored){}
        }
        throw error;
    }
    public static JSONObject json(String url,String token,String body,String type) throws Exception{HttpURLConnection c=open(url,token,body,type);try{check(c);String text=read(c.getInputStream(),1000000);return text.trim().isEmpty()?new JSONObject():new JSONObject(text);}finally{c.disconnect();}}
    public static String read(InputStream in,int max) throws IOException{if(in==null)return "";ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buffer=new byte[4096];int n;while((n=in.read(buffer))!=-1){if(out.size()+n>max)throw new IOException("응답이 너무 큽니다.");out.write(buffer,0,n);}return new String(out.toByteArray(),StandardCharsets.UTF_8);}
    public static String form(String... values){StringBuilder b=new StringBuilder();for(int i=0;i<values.length;i+=2){if(b.length()>0)b.append('&');b.append(android.net.Uri.encode(values[i])).append('=').append(android.net.Uri.encode(values[i+1]));}return b.toString();}
}

package kr.tubelens.player;

import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import org.json.*;

public final class Net {
    static long translationRetryDelay(Exception error){
        if(error instanceof TranslationCancelled)return -1;
        if(error instanceof ApiException api){
            if(!api.protectionCode().equals("server")||api.retryAfterMs>10000)return -1;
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
        public String protectionCode(){return ProviderFailure.classify(code,status);}
        public boolean halt(){return java.util.Set.of("signed_out","quota_exhausted","rate","account_warning","account_suspended")
            .contains(protectionCode())||status==402||status==404||(status==400||status==403)&&!refusal()
            ||code.startsWith("subscription_sharing_");}
        public boolean refusal(){return java.util.Set.of("refusal","safety","policy").contains(protectionCode());}
        private static String message(String code,int status){
            switch(ProviderFailure.classify(code,status)){
                case "rate","quota_exhausted":return "사용량 또는 요청 한도에 도달했습니다. 사용량 확인 후 다시 시작해 주세요.";
                case "signed_out":return "계정 연결을 갱신해야 합니다. 다시 로그인해 주세요.";
                case "refusal":return "선택한 모델이 이 콘텐츠의 번역을 거부했습니다. 자동으로 재시도하지 않습니다.";
                case "safety","policy":return "제공업체가 콘텐츠 정책에 따라 요청을 차단했습니다. 이 콘텐츠의 추가 전송을 중단했습니다.";
                case "account_warning","account_suspended":return "제공업체가 계정 상태를 알렸습니다. 해당 계정의 자동 요청을 중단했습니다.";
            }
            if(code.equals("translation_format"))return "번역 응답 형식을 확인하지 못했습니다. 재시도를 눌러 주세요.";
            if(code.equals("target_language"))return "선택한 출력 언어의 번역을 받지 못했습니다.";
            if(status==400)return "선택한 모델 또는 요청 설정을 지원하지 않습니다. 모델과 추론 설정을 확인해 주세요.";
            return "번역 연결에 실패했습니다. 잠시 후 재시도해 주세요.";
        }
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
        return apiConnection(endpoint, model, cursor, key, body != null);
    }

    static HttpURLConnection apiConnection(ApiEndpoint endpoint, String model, String cursor,
                                           String key, boolean inference) throws Exception {
        ApiProvider provider = endpoint.provider();
        String url = endpoint.base() + (inference ? provider.inferencePath(model) : provider.modelPath(cursor));
        HttpURLConnection connection = (HttpURLConnection) URI.create(url).toURL().openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(60000);
        connection.setUseCaches(false);
        connection.setRequestProperty(provider.keyHeader,
            provider.keyHeader.equals("Authorization") ? "Bearer " + key : key);
        if (provider == ApiProvider.ANTHROPIC)
            connection.setRequestProperty("anthropic-version", "2026-10-21");
        if (inference) {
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
        return responseError(ApiProvider.OPENAI,status,body);
    }

    private static ApiException responseError(ApiProvider provider,int status,String body){
        JSONObject response=null;
        try{response=new JSONObject(body);}catch(Exception ignored){}
        ApiException error=ProviderFailure.inspect(provider,response,status);
        return error==null?new ApiException("http_"+status,status,""):error;
    }

    public static void check(HttpURLConnection c) throws Exception{
        check(c,ApiProvider.OPENAI);
    }

    static void check(HttpURLConnection c,ApiProvider provider) throws Exception{
        int status=c.getResponseCode();
        if(status>=200&&status<300)return;
        String body="";
        try{body=read(c.getErrorStream(),64000);}catch(IOException ignored){}
        ApiException error=responseError(provider,status,body);
        String ms=c.getHeaderField("retry-after-ms");
        if(ms!=null&&ms.trim().matches("[0-9]+")){
            try{error.retryAfterMs=Math.max(error.retryAfterMs,Long.parseLong(ms.trim()));}
            catch(NumberFormatException tooLarge){error.retryAfterMs=Long.MAX_VALUE;}
        }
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

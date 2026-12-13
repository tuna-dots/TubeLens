package kr.tubelens.player;

import android.content.Intent;
import android.net.Uri;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.spec.RSAPublicKeySpec;
import java.math.BigInteger;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.*;

public final class AuthManager {
    private static final String ISSUER="https://auth.openai.com", RESOURCE="https://api.openai.com/v1";
    private final LensApplication app;
    private final LoginCompletion.Request completionRequest;
    private JSONObject metadata;
    private volatile ServerSocket pending;
    private final Object loginLock=new Object();private int loginGeneration;
    private LoginCompletion completion,busyCompletion;private boolean foreground;
    private volatile String retryClient="";
    private final AtomicBoolean signingOut=new AtomicBoolean();
    public AuthManager(LensApplication app){this(app,(url,body)->Net.json(url,null,body,body==null?null:"application/x-www-form-urlencoded"));}
    AuthManager(LensApplication app,LoginCompletion.Request request){this.app=app;completionRequest=request;}
    public boolean pending(){synchronized(loginLock){return pending!=null||completion!=null;}}
    public boolean awaitingCompletion(){synchronized(loginLock){return completion!=null;}}
    public boolean completing(){synchronized(loginLock){return completion!=null&&busyCompletion==completion;}}
    boolean signingOut(){return signingOut.get();}
    public void foreground(boolean value){synchronized(loginLock){foreground=value;}if(value)completeLogin();}
    public void cancel(){synchronized(loginLock){loginGeneration++;completion=null;try{if(pending!=null)pending.close();}catch(IOException ignored){}pending=null;}}
    private static String random(){byte[] b=new byte[32];new SecureRandom().nextBytes(b);return Base64.getUrlEncoder().withoutPadding().encodeToString(b);}
    private synchronized JSONObject metadata() throws Exception{
        if(metadata!=null)return metadata;JSONObject data=Net.json(ISSUER+"/.well-known/openid-configuration",null,null,null);
        if(!ISSUER.equals(data.getString("issuer")))throw new IOException("인증 서버 정보를 확인할 수 없습니다.");
        for(String key:new String[]{"authorization_endpoint","token_endpoint","jwks_uri","revocation_endpoint"}){URI uri=URI.create(data.getString(key));if(!ISSUER.equals(uri.getScheme()+"://"+uri.getHost())||uri.getUserInfo()!=null||uri.getPort()!=-1||uri.getFragment()!=null)throw new IOException("인증 주소가 올바르지 않습니다.");}
        metadata=data;return data;
    }
    public void login(String accountId){
        if(!TranslationConsent.accepted(app.prefs))return;
        if(signingOut())return;
        if(awaitingCompletion()){completeLogin();return;}
        app.stop();final int generation;synchronized(loginLock){if(pending!=null)return;generation=++loginGeneration;}app.io.execute(()->{
            ServerSocket server=null;
            try{
                synchronized(loginLock){if(generation!=loginGeneration)return;if(pending!=null)throw new IOException("브라우저에서 진행 중인 로그인을 완료해 주세요.");server=new ServerSocket(0,4,InetAddress.getByName("127.0.0.1"));pending=server;}
                server.setSoTimeout(600000);JSONObject config=metadata(),previous=app.credentials.account(accountId);
                String state=random(),nonce=random(),verifier=random(),challenge=Base64.getUrlEncoder().withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)));
                String redirect="http://127.0.0.1:"+server.getLocalPort()+"/auth/callback",registered=previous!=null?previous.getString("client_id"):app.credentials.state().optString("pending",retryClient);
                String query=Net.form("client_id",registered.isEmpty()?"dynamic_agent_client":registered,"ext_agent_host_id",app.credentials.state().getString("host"),"response_type","code","redirect_uri",redirect,"scope","openid profile email offline_access resource.invoke chatgpt.tokens.use.direct","resource",RESOURCE,"state",state,"nonce",nonce,"code_challenge_method","S256","code_challenge",challenge);
                if(registered.isEmpty())query+="&"+Net.form("agent_name_hint","TubeLens");
                if(previous!=null&&!previous.optString("id_token").isEmpty())query+="&"+Net.form("id_token_hint",previous.getString("id_token"));
                final String authUrl=config.getString("authorization_endpoint")+"?"+query;
                if(server.isClosed())return;
                app.lastError="";app.message("브라우저에서 로그인한 뒤 튜브렌즈로 돌아와 주세요.");
                app.main.post(()->{synchronized(loginLock){if(generation!=loginGeneration)return;}try{app.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(authUrl)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));}catch(Exception e){cancel();app.error("로그인용 브라우저를 열지 못했습니다.");}});
                long deadline=System.currentTimeMillis()+600000;boolean finished=false;
                while(!server.isClosed()&&System.currentTimeMillis()<deadline&&!finished){
                    server.setSoTimeout((int)Math.max(1,deadline-System.currentTimeMillis()));
                    try(Socket socket=server.accept()){
                        socket.setSoTimeout(3000);BufferedReader reader=new BufferedReader(new InputStreamReader(socket.getInputStream(),StandardCharsets.US_ASCII));
                        String line=boundedLine(reader,12000);if(line==null)continue;
                        String[] words=line.split(" ");if(words.length<2||!words[0].equals("GET")){html(socket,400,"올바르지 않은 요청입니다.");continue;}
                        URI uri;try{uri=URI.create(words[1]);}catch(IllegalArgumentException bad){html(socket,400,"요청 주소를 확인할 수 없습니다.");continue;}if(!"/auth/callback".equals(uri.getRawPath())||uri.getRawAuthority()!=null||uri.getScheme()!=null||uri.getFragment()!=null){html(socket,404,"요청을 찾을 수 없습니다.");continue;}
                        Map<String,String> params;try{params=query(uri.getRawQuery());}catch(IllegalArgumentException bad){html(socket,400,"요청 값을 확인할 수 없습니다.");continue;}
                        if(!MessageDigest.isEqual(state.getBytes(StandardCharsets.UTF_8),params.getOrDefault("state","").getBytes(StandardCharsets.UTF_8))){html(socket,400,"요청 출처를 확인할 수 없습니다.");continue;}
                        finished=true;
                        try{
                            if(params.containsKey("error"))throw new IOException("로그인 또는 사용 권한 동의가 취소되었습니다.");
                            String client=params.getOrDefault("client_id",registered),code=params.getOrDefault("code","");
                            if(!client.matches("oaiapp_[A-Za-z0-9_-]+")||!registered.isEmpty()&&!registered.equals(client)||code.isEmpty()||code.length()>4096)throw new IOException("로그인 응답을 확인할 수 없습니다.");
                            synchronized(loginLock){
                                if(generation!=loginGeneration)return;
                                completion=new LoginCompletion(config,previous,client,code,verifier,redirect,nonce,generation,System.currentTimeMillis());
                                if(previous==null){retryClient=client;app.credentials.savePending(client);}
                                app.lastError="";app.message("로그인 응답을 받았습니다. 튜브렌즈 앱으로 돌아오면 연결을 마무리합니다.");
                            }
                            // Android may restrict this app's network while the browser is foreground.
                            // Acknowledge the loopback callback promptly, then exchange only in our UI.
                            html(socket,200,"로그인 응답을 받았습니다. 아래 버튼을 눌러 튜브렌즈 앱으로 돌아가 주세요. 앱에서 계정 연결을 마무리합니다.");
                            app.main.post(this::completeLogin);
                        }catch(Exception error){html(socket,400,"계정 연결을 완료하지 못했습니다. 튜브렌즈 앱에서 오류를 확인해 주세요.");throw error;}
                    }
                }
            }catch(SocketTimeoutException e){synchronized(loginLock){if(generation==loginGeneration)app.error("로그인 시간이 초과되었습니다. 다시 시작해 주세요.");}}
            catch(Exception e){synchronized(loginLock){if(generation==loginGeneration&&completion==null)app.error(Net.connectionMessage(e));}}
            finally{synchronized(loginLock){if(pending==server)pending=null;}try{if(server!=null)server.close();}catch(Exception ignored){}}
        });
    }
    public void completeLogin(){
        if(!TranslationConsent.accepted(app.prefs))return;
        final LoginCompletion attempt;
        synchronized(loginLock){
            if(!foreground||completion==null||busyCompletion==completion)return;
            if(System.currentTimeMillis()>completion.deadline){completion=null;app.error("로그인 대기 시간이 지났습니다. Continue with ChatGPT로 다시 로그인해 주세요.");return;}
            attempt=completion;busyCompletion=attempt;app.lastError="";app.message("ChatGPT 계정 연결을 마무리하고 있습니다…");
        }
        app.io.execute(()->{
            try{
                LoginCompletion.Request request=(url,body)->{synchronized(loginLock){if(completion!=attempt||attempt.generation!=loginGeneration)throw new InterruptedIOException("로그인을 취소했습니다.");}return completionRequest.json(url,body);};
                JSONObject identity=attempt.identity(request,System.currentTimeMillis()/1000),tokens=attempt.tokens(request);
                if(attempt.previous!=null&&!attempt.previous.getString("subject").equals(identity.getString("sub")))throw new IOException("선택한 계정과 로그인한 계정이 다릅니다.");
                synchronized(loginLock){
                    if(!TranslationConsent.accepted(app.prefs)||completion!=attempt||attempt.generation!=loginGeneration)return;
                    JSONObject account=attempt.previous==null?new JSONObject().put("id",UUID.randomUUID().toString()).put("label","계정 "+(app.credentials.accounts().length()+1)):new JSONObject(attempt.previous.toString());
                    account.put("subject",identity.getString("sub")).put("email",identity.optString("email","")).put("client_id",attempt.client).put("id_token",tokens.getString("id_token"));
                    for(String k:new String[]{"access_token","refresh_token","scope"})account.remove(k);
                    mergeTokens(account,tokens);app.credentials.put(account);completion=null;retryClient="";app.prefs.putText("model","");app.prefs.putText("reasoning","default");app.resetTranslations();app.lastError="";
                    app.signedIn(account);
                }
            }catch(Exception error){synchronized(loginLock){
                if(completion!=attempt||attempt.generation!=loginGeneration)return;
                boolean recoverable=attempt.canRetry(error)&&System.currentTimeMillis()<attempt.deadline;
                if(!recoverable)completion=null;
                app.error(Net.connectionMessage(error)+(recoverable?"\n연결을 바꾼 뒤 ‘계정 연결 재시도’를 누르세요.":Net.networkFailure(error)?"\nContinue with ChatGPT로 다시 로그인해 주세요.":""));
            }}finally{synchronized(loginLock){if(busyCompletion==attempt)busyCompletion=null;}app.changed();}
        });
    }
    static String boundedLine(BufferedReader r,int max) throws IOException{StringBuilder b=new StringBuilder();for(int i=0;i<max;i++){int c=r.read();if(c<0)return b.length()==0?null:b.toString();if(c=='\n')return b.toString().trim();b.append((char)c);}throw new IOException("요청이 너무 큽니다.");}
    static Map<String,String> query(String query){Map<String,String> result=new HashMap<>();if(query==null)return result;for(String pair:query.split("&")){String[] kv=pair.split("=",2);String key=android.net.Uri.decode(kv[0].replace("+"," "));if(result.containsKey(key))throw new IllegalArgumentException("중복된 로그인 응답입니다.");result.put(key,kv.length==2?android.net.Uri.decode(kv[1].replace("+"," ")):"");}return result;}
    static void html(Socket socket,int status,String text) throws IOException{byte[] body=("<!doctype html><html lang='ko'><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>튜브렌즈</title><style>body{font:18px/1.6 sans-serif;background:#f4f4f6;color:#161619;margin:4vh auto;padding:28px;max-width:560px}a{display:inline-block;background:#17171a;color:white;padding:14px 20px;border-radius:24px;text-decoration:none}small{display:block;margin-top:24px}</style><body><h2>튜브렌즈</h2><p>"+text.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;")+"</p><a href='intent://login-return#Intent;scheme=tubelens-community;package="+BuildConfig.APPLICATION_ID+";end'>튜브렌즈로 돌아가기</a><small>버튼이 열리지 않으면 최근 앱에서 튜브렌즈를 선택하세요.</small></body></html>").getBytes(StandardCharsets.UTF_8);OutputStream out=socket.getOutputStream();out.write(("HTTP/1.1 "+status+" Result\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: "+body.length+"\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: default-src 'none'; style-src 'unsafe-inline'\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));out.write(body);out.flush();}
    public static JSONObject verify(String jwt,JSONObject jwks,String client,String nonce,long now) throws Exception{
        String[] pieces=jwt.split("\\.");if(pieces.length!=3)throw new GeneralSecurityException("계정 신원 형식이 올바르지 않습니다.");Base64.Decoder d=Base64.getUrlDecoder();
        JSONObject header=new JSONObject(new String(d.decode(pieces[0]),StandardCharsets.UTF_8)),claims=new JSONObject(new String(d.decode(pieces[1]),StandardCharsets.UTF_8));
        if(!"RS256".equals(header.optString("alg"))||header.has("crit"))throw new GeneralSecurityException("지원하지 않는 계정 서명입니다.");
        JSONObject key=null;JSONArray keys=jwks.getJSONArray("keys");for(int i=0;i<keys.length();i++){JSONObject k=keys.getJSONObject(i);if(header.getString("kid").equals(k.optString("kid"))&&"RSA".equals(k.optString("kty"))){if(key!=null)throw new GeneralSecurityException("중복 인증 키입니다.");key=k;}}
        if(key==null)throw new GeneralSecurityException("인증 서명 키를 찾을 수 없습니다.");
        Signature sig=Signature.getInstance("SHA256withRSA");sig.initVerify(KeyFactory.getInstance("RSA").generatePublic(new RSAPublicKeySpec(new BigInteger(1,d.decode(key.getString("n"))),new BigInteger(1,d.decode(key.getString("e"))))));sig.update((pieces[0]+"."+pieces[1]).getBytes(StandardCharsets.US_ASCII));
        Object aud=claims.get("aud");boolean audience=client.equals(aud);if(aud instanceof JSONArray a){for(int i=0;i<a.length();i++)audience|=client.equals(a.optString(i));if(a.length()>1&&!client.equals(claims.optString("azp")))audience=false;}
        if(!sig.verify(d.decode(pieces[2]))||!ISSUER.equals(claims.optString("iss"))||!audience||claims.getLong("exp")<=now-5||claims.getLong("iat")>now+5||claims.optLong("nbf",0)>now+5||!nonce.equals(claims.optString("nonce"))||claims.optString("sub").isEmpty())throw new GeneralSecurityException("계정 신원 확인에 실패했습니다.");return claims;
    }
    private static void mergeTokens(JSONObject account,JSONObject tokens) throws Exception{
        if(tokens.optString("access_token").isEmpty()||!tokens.optString("token_type").equalsIgnoreCase("Bearer"))throw new IOException("계정 토큰을 확인할 수 없습니다.");
        account.put("access_token",tokens.getString("access_token")).put("expires",System.currentTimeMillis()+tokens.optLong("expires_in",3600)*1000);
        if(tokens.has("refresh_token"))account.put("refresh_token",tokens.getString("refresh_token"));if(tokens.has("scope"))account.put("scope",tokens.getString("scope"));
    }
    public synchronized String token() throws Exception{
        if(!TranslationConsent.accepted(app.prefs))throw new IOException("설정에서 번역 데이터 전송에 동의해 주세요.");
        if(signingOut())throw new TranslationCancelled();
        JSONObject account=app.credentials.active();if(account==null||account.optString("access_token").isEmpty())throw new IOException("먼저 ChatGPT 계정을 연결해 주세요.");
        if(!Arrays.asList(account.optString("scope").split("\\s+")).contains("chatgpt.tokens.use.direct"))throw new IOException("ChatGPT 구독 사용 권한을 허용한 뒤 다시 로그인해 주세요.");
        if(account.optLong("expires")<System.currentTimeMillis()+60000){JSONObject tokens=Net.json(metadata().getString("token_endpoint"),null,Net.form("grant_type","refresh_token","client_id",account.getString("client_id"),"refresh_token",account.getString("refresh_token"),"resource",RESOURCE),"application/x-www-form-urlencoded");mergeTokens(account,tokens);app.credentials.save();if(!Arrays.asList(account.optString("scope").split("\\s+")).contains("chatgpt.tokens.use.direct"))throw new IOException("구독 사용 권한을 다시 허용해 주세요.");}
        if(!TranslationConsent.accepted(app.prefs))throw new InterruptedIOException("번역 동의를 철회했습니다.");
        if(signingOut())throw new TranslationCancelled();
        return account.getString("access_token");
    }

    void logout(String id,String progress){
        if(!signingOut.compareAndSet(false,true))return;
        cancel();
        app.prefs.setEnabled(false);
        app.resetTranslations();
        app.lastError="";
        app.message(progress);
        app.io.execute(()->{
            String result;
            try{
                String refreshToken="",clientId="";
                // Serialize against refresh, then persist local sign-out before remote revocation.
                synchronized(this){
                    JSONObject account=app.credentials.account(id);
                    if(account!=null){
                        refreshToken=account.optString("refresh_token");
                        clientId=account.optString("client_id");
                        app.credentials.clearTokens(id);
                    }
                }
                boolean revoked=refreshToken.isEmpty()||revoke(refreshToken,clientId);
                result=revoked?"로그아웃했습니다.":"로컬 로그아웃 완료. ChatGPT 사용량 설정에서 앱 연결 해제도 확인해 주세요.";
            }catch(Exception e){
                app.error("로그아웃을 완료하지 못했습니다.");
                return;
            }finally{
                signingOut.set(false);
                app.changed();
            }
            app.message(result);
        });
    }

    private boolean revoke(String refreshToken,String clientId){
        for(int attempt=0;attempt<2;attempt++){
            try{
                Net.json(metadata().getString("revocation_endpoint"),null,Net.form(
                    "token",refreshToken,"token_type_hint","refresh_token","client_id",clientId),
                    "application/x-www-form-urlencoded");
                return true;
            }catch(Exception e){
                if(attempt==0){
                    try{Thread.sleep(500);}
                    catch(InterruptedException interrupted){Thread.currentThread().interrupt();return false;}
                }
            }
        }
        return false;
    }
}

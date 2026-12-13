package kr.tubelens.player;

import java.io.IOException;
import org.json.JSONObject;

/** Short-lived, memory-only callback state. Never replay a consumed authorization code. */
final class LoginCompletion {
    interface Request { JSONObject json(String url,String body) throws Exception; }
    final JSONObject config,previous;
    final String client,nonce;
    final int generation;
    final long deadline;
    private final String code,verifier,redirect;
    private JSONObject tokens;
    private boolean exchangeUncertain;
    LoginCompletion(JSONObject config,JSONObject previous,String client,String code,String verifier,String redirect,String nonce,int generation,long now){
        this.config=config;this.previous=previous;this.client=client;this.code=code;this.verifier=verifier;this.redirect=redirect;this.nonce=nonce;this.generation=generation;deadline=now+300000;
    }
    JSONObject tokens(Request request) throws Exception{
        if(tokens!=null)return tokens;
        if(exchangeUncertain)throw new IOException("로그인 요청의 처리 여부를 확인할 수 없습니다. 다시 로그인해 주세요.");
        try{tokens=request.json(config.getString("token_endpoint"),Net.form("grant_type","authorization_code","code",code,"client_id",client,"code_verifier",verifier,"redirect_uri",redirect,"resource","https://api.openai.com/v1"));return tokens;}
        catch(Exception error){exchangeUncertain=!Net.beforeConnectFailure(error);throw error;}
    }
    JSONObject identity(Request request,long now) throws Exception{
        JSONObject received=tokens(request);
        return AuthManager.verify(received.getString("id_token"),request.json(config.getString("jwks_uri"),null),client,nonce,now);
    }
    boolean canRetry(Exception error){return Net.networkFailure(error)&&(!exchangeUncertain||tokens!=null);}
}

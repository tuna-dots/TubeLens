package kr.tubelens.player;

import android.util.Log;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.EOFException;
import java.io.StringReader;
import java.net.URI;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.security.interfaces.RSAPublicKey;
import java.util.Base64;
import java.util.concurrent.atomic.AtomicInteger;

/** Offline checks on Android's own Uri, JSON and crypto implementations. No user account. */
final class NativeChecks {
    private int passed;
    private interface Case {void run()throws Exception;}
    private void yes(boolean v){
        if(!v)throw new AssertionError("native fixture "+(passed+1));
        passed++;
    }
    private void reject(Case action){
        try{action.run();}catch(Exception e){passed++;return;}
        throw new AssertionError("negative fixture "+(passed+1));
    }
    private String encode(byte[] b){return Base64.getUrlEncoder().withoutPadding().encodeToString(b);}
    private String pack(JSONObject o){return encode(o.toString().getBytes(StandardCharsets.UTF_8));}
    private static String frame(JSONObject event){return "data: "+event+"\r\n\r\n";}
    private void run()throws Exception{
        yes(!PlayerService.requiresPause(android.media.AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK));
        yes(!PlayerService.requiresPause(android.media.AudioManager.AUDIOFOCUS_GAIN));
        yes(PlayerService.requiresPause(android.media.AudioManager.AUDIOFOCUS_LOSS));
        yes(PlayerService.requiresPause(android.media.AudioManager.AUDIOFOCUS_LOSS_TRANSIENT));
        JSONObject manual=new JSONObject().put("kind","manual").put("category","title")
            .put("items",new JSONArray().put("A title"));
        yes(Translator.manualRequest(manual));
        yes(Translator.manualRequest(manual.put("category","description")));
        yes(!Translator.manualRequest(manual.put("kind","translate")));
        yes(!Translator.manualRequest(manual.put("kind","manual").put("category","comments")));
        yes(!Translator.manualRequest(manual.put("category","title").put("items",new JSONArray().put("A").put("B"))));
        yes(!Translator.manualRequest(manual.put("items",new JSONArray().put(" "))));
        yes(!Translator.manualRequest(manual.put("items",new JSONArray().put("x".repeat(6001)))));
        yes(!Translator.manualRequest(manual.put("items",new JSONArray().put(7))));
        URI shortUrl=Routes.parse("https://youtu.be/abcdefghijk?t=1m30s");
        yes(Routes.watch(shortUrl).endsWith("&t=90s"));
        yes(Routes.seconds("2h10m4s")==7804);
        yes(Routes.seconds("-10")==0);
        yes(Routes.seconds("999h")==604800);
        yes(Routes.watch(Routes.parse("https://www.youtube.com/shorts/abcdefghijk"))==null);
        yes("abcdefghijk".equals(Routes.id(Routes.parse("https://www.youtube.com/shorts/abcdefghijk"),true)));
        yes(!Routes.youtube(Routes.parse("https://www.youtube.com.e.invalid/watch?v=abcdefghijk")));
        yes(Routes.parse("https://www.youtube.com@bad.invalid/path")==null);
        yes(Routes.parse("http://www.youtube.com/watch?v=abcdefghijk")==null);
        yes(Routes.parse("https://www.youtube.com:8181/watch?v=abcdefghijk")==null);
        yes(Routes.watch(Routes.parse("https://www.youtube.com/watch?v=abcdefghijk%26t=1"))==null);
        yes(Routes.watch(Routes.parse("https://www.youtube.com/live/abcdefghijk?foo=1")).contains("?v=abcdefghijk"));
        URI login=Routes.parse(Routes.LOGIN);
        yes(Routes.account(login)&&"youtube".equals(Routes.param(login,"service")));
        URI finish=Routes.parse(Routes.param(login,"continue"));
        yes("www.youtube.com".equals(finish.getHost())&&"/signin".equals(finish.getPath()));
        yes("m".equals(Routes.param(finish,"app"))&&"/".equals(Routes.param(finish,"next")));
        yes(Routes.loginDocument(finish)&&Routes.mobile(finish)==null);
        for(String path:new String[]{"accounts.google.com/CheckCookie","accounts.google.co.kr/accounts/SetSID",
            "accounts.youtube.com/accounts/SetSID","accounts.google.com/v3/signin/challenge","consent.youtube.com/"}){
            URI hop=Routes.parse("https://"+path);
            yes(Routes.loginDocument(hop)&&!Routes.youtube(hop)&&Routes.mobile(hop)==null);
        }
        for(String path:new String[]{"http://accounts.youtube.com/","https://accounts.youtube.com.example.invalid/",
            "https://accounts.google.co.kr.example.invalid/","https://accounts.youtube.com@unrelated.invalid/",
            "https://accounts.youtube.com:444/","https://other.google.com/","https://youtube.com.example.invalid/signin",
            "https://m.youtube.com/watch?v=abcdefghijk&next=https://accounts.google.com",
            "https://m.youtube.com/feed/you","https://youtu.be/abcdefghijk"}){
            yes(!Routes.loginDocument(Routes.parse(path)));
        }
        yes(Routes.loginDocument(Routes.parse("https://m.youtube.com/signin?next=%2F")));
        yes("https://m.youtube.com/feed/you".equals(Routes.mobile(Routes.parse("https://www.youtube.com/feed/you"))));
        yes(!LanguageRules.needs("한글 자막입니다","ko"));
        yes(!LanguageRules.needs("@user https://example.invalid 🔊","ko"));
        yes(LanguageRules.needs("こんにちは","ko"));
        yes(LanguageRules.needs("here is my question","ko"));
        yes(!LanguageRules.missing("hello","안녕하세요","ko"));
        yes(LanguageRules.missing("hello","bonjour","ko"));
        yes(Net.form("value","a b + 한글").contains("%2B"));
        yes("a b + 한글".equals(AuthManager.query(Net.form("v","a b + 한글")).get("v")));
        reject(()->AuthManager.query("state=x&state=y"));
        reject(()->AuthManager.boundedLine(new java.io.BufferedReader(new StringReader("123456789\n")),4));
        yes(Net.responseError(429,"{}").halt());
        yes(Net.responseError(400,"{\"error\":{\"code\":\"content_policy_violation\"}}").refusal());
        yes(!LensApplication.usable(new JSONObject().put("access_token","fixture").put("scope","openid")));
        yes(LensApplication.usable(new JSONObject().put("access_token","fixture").put("scope","openid chatgpt.tokens.use.direct")));
        JSONObject a=new JSONObject().put("id",0).put("text","첫 번째").put("source_language","en");
        JSONObject b=new JSONObject().put("id",1).put("text","두 번째").put("source_language","ja");
        String answer=new JSONObject().put("translations",new JSONArray().put(b).put(a)).toString();
        yes(ResponseCodec.parse(answer,2).get(0).text().equals("첫 번째"));
        reject(()->ResponseCodec.parse(answer,1));
        reject(()->ResponseCodec.parse("{\"translations\":["+a+","+a+"]}",2));
        reject(()->ResponseCodec.parse("{\"translations\":["+new JSONObject(a.toString()).put("id",0.5)+"]}",1));
        reject(()->ResponseCodec.parse("{\"translations\":["+new JSONObject(a.toString()).put("text",JSONObject.NULL)+"]}",1));
        String delta=frame(new JSONObject().put("type","response.output_text.delta").put("delta",answer));
        String done=frame(new JSONObject().put("type","response.completed"));
        yes(answer.equals(ResponseCodec.read(new StringReader(delta+done))));
        checkPartialRows(a,b,done);
        reject(()->ResponseCodec.read(new StringReader(delta)));
        reject(()->ResponseCodec.read(new StringReader(delta+frame(new JSONObject().put("type","response.incomplete")))));
        reject(()->ResponseCodec.read(new StringReader(delta+frame(new JSONObject().put("type","response.refusal.done"))+done)));
        try{
            ResponseCodec.read(new StringReader(delta+frame(new JSONObject().put("type","response.failed")
                .put("response",new JSONObject().put("error",new JSONObject().put("code","subscription_sharing_usage_limit_exceeded"))))));
            throw new AssertionError("usage limit accepted");
        }catch(Net.ApiException e){yes(e.halt());}

        // An ephemeral test issuer key. Nothing is transmitted or saved.
        var keygen=KeyPairGenerator.getInstance("RSA");
        keygen.initialize(2048);
        var pair=keygen.generateKeyPair();RSAPublicKey pub=(RSAPublicKey)pair.getPublic();
        JSONObject config=new JSONObject().put("token_endpoint","local:token").put("jwks_uri","local:jwks");
        JSONObject jwk=new JSONObject().put("kid","unit").put("kty","RSA")
            .put("n",encode(pub.getModulus().toByteArray())).put("e",encode(pub.getPublicExponent().toByteArray()));
        JSONObject keys=new JSONObject().put("keys",new JSONArray().put(jwk));
        long now=System.currentTimeMillis()/1000;
        String input=pack(new JSONObject().put("kid","unit").put("alg","RS256"))+"."+
            pack(new JSONObject().put("sub","mock").put("aud","local").put("nonce","sample")
                 .put("iss","https://auth.openai.com").put("iat",now).put("exp",now+3600));
        Signature signer=Signature.getInstance("SHA256withRSA");
        signer.initSign(pair.getPrivate());signer.update(input.getBytes(StandardCharsets.US_ASCII));
        String jwt=input+"."+encode(signer.sign());
        yes(AuthManager.verify(jwt,keys,"local","sample",now).getString("sub").equals("mock"));
        reject(()->AuthManager.verify(jwt,keys,"other","sample",now));
        reject(()->AuthManager.verify(jwt,keys,"local","mismatch",now));
        reject(()->AuthManager.verify(jwt,keys,"local","sample",now+7200));
        reject(()->AuthManager.verify(jwt,new JSONObject().put("keys",new JSONArray().put(jwk).put(jwk)),"local","sample",now));
        LoginCompletion flow=new LoginCompletion(config,null,"local","test","proof","http://127.0.0.1:3456/auth/callback","sample",1,now*1000);
        AtomicInteger exchange=new AtomicInteger(),discovery=new AtomicInteger();
        LoginCompletion.Request request=(url,body)->{
            if(url.equals("local:token")){
                exchange.incrementAndGet();
                yes(AuthManager.query(body).get("code_verifier").equals("proof"));
                return new JSONObject().put("id_token",jwt);
            }
            if(discovery.incrementAndGet()==1)throw new UnknownHostException();
            return keys;
        };
        reject(()->flow.identity(request,now));
        yes(flow.canRetry(new UnknownHostException()));
        yes(flow.identity(request,now).getString("sub").equals("mock"));
        yes(exchange.get()==1&&discovery.get()==2);
        LoginCompletion interrupted=new LoginCompletion(config,null,"local","unused","proof","local:only","sample",1,now*1000);
        reject(()->interrupted.tokens((url,body)->{throw new EOFException();}));
        yes(!interrupted.canRetry(new EOFException()));
        reject(()->interrupted.tokens(request));
        yes(exchange.get()==1);
        Log.i("LensTest","nativeChecks PASS count="+passed);
    }

    private void checkPartialRows(JSONObject a,JSONObject b,String done) throws Exception{
        String text="인용: \"}]\" \\ 끝\n🙂";
        JSONArray row=new JSONArray().put(1).put("ja").put(text);
        String prefix="```json\n{ \"translations\" : [";
        StringBuilder fragments=new StringBuilder();
        java.util.ArrayList<String> received=new java.util.ArrayList<>();
        ResponseCodec.PartialRows partial=new ResponseCodec.PartialRows(2,
            (id,item)->received.add(id+":"+item.text()));
        for(char ch:(prefix+row).toCharArray()){
            fragments.append(frame(new JSONObject().put("type","response.output_text.delta").put("delta",String.valueOf(ch))));
        }
        reject(()->ResponseCodec.read(new StringReader(fragments.toString()),partial));
        yes(received.equals(java.util.List.of("1:"+text)));
        String malformed=new JSONObject(b.toString()).put("id",2).toString();
        String keep=prefix+row+","+malformed+","+new JSONArray().put(0).put("en").put(JSONObject.NULL)
            +","+b+","+a+"]}\n```";
        received.clear();
        String complete=frame(new JSONObject().put("type","response.output_text.delta").put("delta",keep));
        yes(keep.equals(ResponseCodec.read(new StringReader(complete+done),
            new ResponseCodec.PartialRows(2,(id,item)->received.add(id+":"+item.text())))));
        yes(received.equals(java.util.List.of("1:"+text,"0:"+a.getString("text"))));
        reject(()->ResponseCodec.parse(keep,2));
    }
    static void check(){try{new NativeChecks().run();}catch(Exception e){throw new AssertionError(e);}}
}

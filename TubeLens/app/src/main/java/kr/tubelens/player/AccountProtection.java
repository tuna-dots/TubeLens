// SPDX-License-Identifier: GPL-3.0-only
package kr.tubelens.player;

import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONObject;

/** Application-private, per-credential protection. No model input or account identifiers persisted. */
final class AccountProtection {
    private static final long DAY=86400000L, WINDOW=600000L;
    private static final Set<String> HOLDS=Set.of("paused","emergency","signed_out","quota_exhausted","protection_unavailable");
    private final LensApplication app;
    static boolean held(String code){return HOLDS.contains(code);}
    private final byte[] secret;
    java.util.function.LongSupplier clock=System::currentTimeMillis;
    record Outcome(String code,long waitMs,boolean stop){}
    record ApiAccount(String scope,ApiProvider provider){}
    static final class Block extends Exception {
        final Outcome outcome;
        Block(String code,long delay){outcome=new Outcome(code,delay,HOLDS.contains(code));}
    }
    AccountProtection(LensApplication app){
        this.app=app;
        String salt=app.prefs.text("guard.v1.salt","");
        if(salt.isEmpty()){salt=UUID.randomUUID().toString();app.prefs.putText("guard.v1.salt",salt);}
        secret=salt.getBytes(StandardCharsets.UTF_8);
    }
    private String hash(String input){
        try{
            Mac mac=Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret,"HmacSHA256"));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(input.getBytes(StandardCharsets.UTF_8)));
        }catch(Exception failure){throw new IllegalStateException("Protection unavailable");}
    }
    String scope(){
        try{
            ApiEndpoint endpoint=app.credentials.apiEndpoint();
            if(endpoint!=null)return apiAccount(endpoint,app.credentials.apiKey(endpoint)).scope();
            JSONObject active=app.credentials.active();
            if(active==null)return "";
            return "guard.v1."+hash("oauth\0"+active.optString("subject",active.optString("id","active")));
        }catch(Exception unavailable){return "";}
    }
    ApiAccount apiAccount(ApiEndpoint endpoint,String credential){
        return new ApiAccount("guard.v1."+hash(endpoint.scope()+"\0"+credential),endpoint.provider());
    }
    private String key(String text){return hash("text\0"+Normalizer.normalize(text.trim(),Normalizer.Form.NFC).replaceAll("\\s+"," "));}
    private long number(String name){
        try{return Long.parseLong(app.prefs.text(name,"0"));}catch(NumberFormatException e){return 0;}
    }
    private String status(String id){
        if(id.isEmpty())return "normal";
        String hold=app.prefs.text(id+".hold","");
        if(!hold.isEmpty())return HOLDS.contains(hold)?hold:"protection_unavailable";
        if(number(id+".second")>clock.getAsLong()-WINDOW)return "caution";
        return number(id+".at")>clock.getAsLong()-7*DAY?app.prefs.text(id+".last","normal"):"normal";
    }
    synchronized String status(){return status(scope());}
    synchronized String status(ApiAccount account){return status(account.scope());}
    synchronized long lastAt(){long time=number(scope()+".at");return time>clock.getAsLong()-7*DAY?time:0;}
    synchronized boolean resume(){return resume(scope());}
    synchronized boolean resume(ApiAccount account){return resume(account.scope());}
    private boolean resume(String id){
        if(id.isEmpty())return false;
        for(String field:List.of(".hold",".first",".second",".last",".at"))app.prefs.putText(id+field,"");
        app.changed();
        return true;
    }
    synchronized void clearHistory(){
        String id=scope();
        if(id.isEmpty())return;
        for(String field:List.of(".last",".at",".event"))app.prefs.putText(id+field,"");
        app.changed();
    }
    private final LinkedHashMap<String,Long> negative=new LinkedHashMap<>();
    private String loaded;
    private void load(String id){
        if(id.equals(loaded))return;
        negative.clear();
        for(String entry:app.prefs.text(id+".denied","").split(",")){
            if(entry.isEmpty())continue;
            String[] pair=entry.split(":");
            long until=Long.parseLong(pair[1]);
            if(until>clock.getAsLong())negative.put(pair[0],until);
        }
        loaded=id;
    }
    synchronized boolean denied(String id,String line){
        load(id);
        return negative.getOrDefault(key(line),0L)>clock.getAsLong();
    }
    synchronized void check(String id,List<String> lines)throws Block{
        if(id.isEmpty()||!id.equals(scope()))throw new Block("protection_unavailable",0);
        checkScope(id,lines);
    }
    synchronized void check(ApiAccount account,List<String> lines)throws Block{
        checkScope(account.scope(),lines);
    }
    private void checkScope(String id,List<String> lines)throws Block{
        String state=status(id);
        if(HOLDS.contains(state))throw new Block(state,0);
        long wait=number(id+".until")-clock.getAsLong();
        if(wait>0)throw new Block("rate",wait);
        for(String line:lines)if(denied(id,line))throw new Block("blocked",0);
    }
    synchronized Outcome failure(String id,List<String> lines,String model,Exception error){
        ApiEndpoint endpoint=app.endpoint();
        return failure(id,lines,model,error,endpoint==null?null:endpoint.provider());
    }
    synchronized Outcome failure(ApiAccount account,List<String> lines,String model,Exception error){
        return failure(account.scope(),lines,model,error,account.provider());
    }
    private Outcome failure(String id,List<String> lines,String model,Exception error,ApiProvider provider){
        long now=clock.getAsLong();
        Net.ApiException api=error instanceof Net.ApiException e?e:null;
        String code=api!=null?api.protectionCode():Net.networkFailure(error)?"network":"response";
        boolean emergency=code.equals("account_warning")||code.equals("account_suspended");
        boolean policy=code.equals("policy")||code.equals("safety");
        boolean transientError=Set.of("network","server","rate").contains(code);
        boolean denied=policy||emergency||code.equals("refusal")||code.equals("response")&&(api==null||api.status==0||api.status==200);
        String hold=app.prefs.text(id+".hold","");
        int retries=0;
        long wait=0;
        if(transientError){
            String last=app.prefs.text(id+".failedHash","");
            String signature=hash("batch\0"+String.join("\0",lines));
            retries=last.equals(signature)&&number(id+".failedAt")>now-DAY?(int)Math.min(2,number(id+".count")):0;
            app.prefs.putText(id+".failedHash",signature);
            app.prefs.putText(id+".failedAt",""+now);
            app.prefs.putText(id+".count",""+(retries+1));
            wait=Math.max(1000L<<retries,api!=null?api.retryAfterMs:0);
            if(code.equals("rate")){
                long until=Math.max(number(id+".until"),now+Math.min(Long.MAX_VALUE-now,wait));
                app.prefs.putText(id+".until",""+until);
                wait=until-now;
            }
            denied=retries>=(code.equals("rate")?1:2);
        }
        if(emergency)hold="emergency";
        else if(hold.isEmpty()&&(code.equals("signed_out")||code.equals("quota_exhausted")))hold=code;
        else if(hold.isEmpty()&&policy&&lines.stream().anyMatch(line->!denied(id,line))){
            long first=number(id+".first"),second=number(id+".second");
            if(first>now-WINDOW&&second>now-WINDOW)hold="paused";
            else if(first>now-WINDOW)app.prefs.putText(id+".second",""+now);
            else{
                app.prefs.putText(id+".first",""+(second>now-WINDOW?second:now));
                app.prefs.putText(id+".second",second>now-WINDOW?""+now:"0");
            }
        }
        if(!hold.isEmpty())app.prefs.putText(id+".hold",hold);
        if(denied){
            load(id);
            for(String line:lines)negative.put(key(line),now+(transientError?DAY:30*DAY));
            negative.values().removeIf(expiry->expiry<=now);
            while(negative.size()>4096)negative.remove(negative.keySet().iterator().next());
            StringJoiner records=new StringJoiner(",");
            negative.forEach((k,t)->records.add(k+":"+t));
            app.prefs.putText(id+".denied",records.toString());
        }
        String outcome=hold.isEmpty()?code:hold;
        app.prefs.putText(id+".last",code);
        app.prefs.putText(id+".at",""+now);
        String name=model.matches("[A-Za-z0-9_./:-]{1,120}")&&!model.startsWith("sk-")?model:"other";
        app.prefs.putText(id+".event",UUID.randomUUID()+"|"+(provider==null?"oauth":provider.name())+"|"+name+"|"+code+"|"+retries);
        app.changed();
        return new Outcome(denied&&transientError?"blocked":outcome,denied?0:wait,!hold.isEmpty());
    }
}

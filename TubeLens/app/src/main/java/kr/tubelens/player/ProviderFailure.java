package kr.tubelens.player;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Locale;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/** Interprets provider-controlled fields without retaining error messages or reflected content. */
final class ProviderFailure {
    private static final Set<String> ACCOUNT_WARNING=Set.of("account_warning","account_policy_warning","policy_warning");
    private static final Set<String> ACCOUNT_SUSPENSION=Set.of("account_suspended","account_deactivated");
    private static final Set<String> REFUSAL=Set.of("model_refused","request_refused","refusal","recitation");
    private static final Set<String> SAFETY=Set.of("content_filter","content_filtered","safety","safety_filter",
        "moderation_blocked","image_safety","model_armor","jailbreak");
    private static final Set<String> POLICY=Set.of("content_policy_violation","policy_violation","usage_policy_violation",
        "responsible_ai_policy_violation","prohibited_content","blocklist","spii","image_prohibited_content");
    private static final Set<String> USAGE=Set.of("insufficient_quota","insufficient_balance","billing_hard_limit_reached",
        "billing_error","enforced_spend_limit_reached","contract_spend_limit_reached","workspace_spend_limit_reached",
        "openrouter_key_limit","openrouter_credits","openrouter_guardrail_budget","openrouter_workspace_budget",
        "insufficient_credits","token_limit_exceeded");
    private static final Set<String> AUTH=Set.of("authentication","authentication_error","invalid_api_key",
        "api_key_invalid","api_key_expired","invalid_token","token_expired","unauthenticated","invalid_grant");
    private static final Set<String> RATE=Set.of("rate_limit_exceeded","rate_limit_error","ramp_limit_exceeded",
        "rate_limited","provider_rate_limited","openrouter_in_flight_budget","in_flight_budget_exhausted");
    private static final Set<String> SERVER=Set.of("server_error","service_unavailable","overloaded_error","api_error",
        "internal","unavailable","deadline_exceeded");
    private static final Set<Integer> SERVER_STATUS=Set.of(408,500,502,503,504,529);

    static String classify(String code,int status){
        String structured=structured(code);
        if(!structured.isEmpty())return structured;
        if(status==401)return "signed_out";
        if(status==429)return "rate";
        if(SERVER_STATUS.contains(status))return "server";
        return "response";
    }

    private static String structured(String raw){
        String code=raw.toLowerCase(Locale.ROOT);
        if(ACCOUNT_WARNING.contains(code))return "account_warning";
        if(ACCOUNT_SUSPENSION.contains(code))return "account_suspended";
        if(REFUSAL.contains(code))return "refusal";
        if(SAFETY.contains(code))return "safety";
        if(POLICY.contains(code))return "policy";
        if(USAGE.contains(code))return "quota_exhausted";
        if(AUTH.contains(code))return "signed_out";
        if(RATE.contains(code))return "rate";
        if(SERVER.contains(code))return "server";
        return "";
    }

    static Net.ApiException inspect(ApiProvider provider,JSONObject body,int status){
        if(body==null)return status>=300?error("http_"+status,status,"",0):null;
        JSONObject response=body.optJSONObject("response");
        if(response==null)response=body;
        String event=body.optString("type");
        JSONObject envelope=response.optJSONObject("error");
        JSONArray choices=response.optJSONArray("choices");
        for(int i=0;envelope==null&&choices!=null&&i<choices.length();i++){
            JSONObject choice=choices.optJSONObject(i);
            if(choice!=null)envelope=choice.optJSONObject("error");
        }
        if(envelope==null&&event.equals("error"))envelope=body;
        ArrayList<String> codes=new ArrayList<>();
        long wait=0;
        String param="";
        boolean dailyQuota=false,perMinuteQuota=false;
        if(envelope!=null){
            param=envelope.optString("param");
            if(status<300&&envelope.opt("code") instanceof Number number&&number.intValue()>=400&&number.intValue()<=599)
                status=number.intValue();
            JSONObject metadata=envelope.optJSONObject("metadata");
            if(provider==ApiProvider.OPENROUTER&&metadata!=null){
                for(String key:new String[]{"limit_source","reason","error_type","provider_code"}){
                    // Explicitly classify content filters reported by the router as filters.
                    String value=metadata.optString(key);
                    codes.add(value.equals("content_policy_violation")?"content_filter":value);
                }
                if(metadata.opt("flagged_input") instanceof String&&metadata.optJSONArray("reasons")!=null)
                    codes.add("content_filter");
                if(metadata.optJSONArray("patterns")!=null&&metadata.optJSONArray("patterns").length()>0)
                    codes.add("policy_violation");
            }
            for(String key:new String[]{"error_code","code","type","status"}){
                if(envelope.opt(key) instanceof String code)codes.add(code);
            }
            JSONArray details=envelope.optJSONArray("details");
            for(int i=0;details!=null&&i<details.length();i++){
                JSONObject detail=details.optJSONObject(i);
                if(detail==null)continue;
                switch(detail.optString("@type")){
                    case "type.googleapis.com/google.rpc.ErrorInfo" -> codes.add(0,detail.optString("reason"));
                    case "type.googleapis.com/google.rpc.RetryInfo" -> wait=Math.max(wait,delay(detail.optString("retryDelay")));
                    case "type.googleapis.com/google.rpc.QuotaFailure" -> {
                        if(provider!=ApiProvider.GEMINI)continue;
                        JSONArray violations=detail.optJSONArray("violations");
                        for(int j=0;violations!=null&&j<violations.length();j++){
                            JSONObject violation=violations.optJSONObject(j);
                            if(violation==null)continue;
                            String id=violation.optString("quotaId").toLowerCase(Locale.ROOT);
                            String metric=violation.optString("quotaMetric").toLowerCase(Locale.ROOT);
                            dailyQuota|=violation.optLong("quotaValue",-1)==0||
                                (id+metric).matches(".*(perday|per_day|daily).*");
                            perMinuteQuota|=id.matches(".*(perminute|per_minute).*");
                        }
                    }
                }
            }
        }
        Object stringError=response.opt("error");
        if(stringError instanceof String code&&code.matches("[A-Za-z0-9_]{1,64}"))codes.add(code);
        JSONObject incomplete=response.optJSONObject("incomplete_details");
        if(incomplete!=null)codes.add(incomplete.optString("reason"));
        for(String code:codes){
            String reason=structured(code);
            if(reason.startsWith("account_"))return error(code,status,param,wait);
        }
        for(String code:codes){
            if(!structured(code).isEmpty())return error(code,status,param,wait);
            if(provider==ApiProvider.GEMINI&&code.equals("RESOURCE_EXHAUSTED"))
                return error(dailyQuota||wait==0&&!perMinuteQuota?"insufficient_quota":"rate_limit_exceeded",status,param,wait);
        }
        if(provider==ApiProvider.GEMINI){
            String reason=geminiReason(response.optJSONObject("promptFeedback"),"blockReason");
            if(!reason.isEmpty())return error(reason,status,param,wait);
            JSONArray candidates=response.optJSONArray("candidates");
            for(int i=0;candidates!=null&&i<candidates.length();i++){
                reason=geminiReason(candidates.optJSONObject(i),"finishReason");
                if(!reason.isEmpty())return error(reason,status,param,wait);
            }
        }
        if(provider==ApiProvider.ANTHROPIC&&response.optString("stop_reason").equals("refusal")){
            JSONObject details=response.optJSONObject("stop_details");
            return error(details!=null&&!details.optString("category").isEmpty()?"policy_violation":"model_refused",status,param,0);
        }
        if(event.startsWith("response.refusal.")||refusal(body.optJSONObject("part"))||
            refusalInItem(body.optJSONObject("item"))||refusalInOutput(response.optJSONArray("output")))
            return error("model_refused",status,param,0);
        for(int i=0;choices!=null&&i<choices.length();i++){
            JSONObject choice=choices.optJSONObject(i);
            if(choice==null)continue;
            String reason=choice.optString("finish_reason");
            if(Set.of("content_filter","refusal").contains(reason))return error(reason,status,param,0);
            JSONObject message=choice.optJSONObject("message");
            if(message!=null&&message.opt("refusal") instanceof String text&&!text.isBlank())
                return error("model_refused",status,param,0);
        }
        if(status==402&&(provider==ApiProvider.DEEPSEEK||provider==ApiProvider.OPENROUTER||
            provider==ApiProvider.ANTHROPIC))return error("insufficient_balance",status,param,0);
        if(status>=300)return error("http_"+status,status,param,wait);
        if(envelope!=null||stringError instanceof String||stringError instanceof Number||stringError instanceof JSONArray||
            Set.of("failed","incomplete","cancelled").contains(response.optString("status"))||
            Set.of("response.failed","response.incomplete","error").contains(event))
            return error("response_failed",status,param,wait);
        return null;
    }

    private static long delay(String value){
        if(!value.matches("[0-9]+(\\.[0-9]{1,9})?s"))return 0;
        try{
            Duration duration=Duration.parse("PT"+value);
            return Math.addExact(duration.toMillis(),duration.getNano()%1_000_000==0?0:1);
        }catch(ArithmeticException overflow){return Long.MAX_VALUE;}
        catch(java.time.DateTimeException invalid){return 0;}
    }

    private static String geminiReason(JSONObject result,String field){
        if(result==null)return "";
        String reason=result.optString(field).toLowerCase(Locale.ROOT);
        if(SAFETY.contains(reason)||POLICY.contains(reason)||REFUSAL.contains(reason))return reason;
        JSONArray ratings=result.optJSONArray("safetyRatings");
        for(int i=0;ratings!=null&&i<ratings.length();i++){
            JSONObject rating=ratings.optJSONObject(i);
            if(rating!=null&&rating.optBoolean("blocked"))return "safety";
        }
        return "";
    }

    private static boolean refusalInOutput(JSONArray rows){
        for(int i=0;rows!=null&&i<rows.length();i++)if(refusalInItem(rows.optJSONObject(i)))return true;
        return false;
    }
    private static boolean refusalInItem(JSONObject item){
        JSONArray parts=item==null?null:item.optJSONArray("content");
        for(int i=0;parts!=null&&i<parts.length();i++)if(refusal(parts.optJSONObject(i)))return true;
        return false;
    }
    private static boolean refusal(JSONObject item){
        return item!=null&&item.optString("type").equals("refusal");
    }

    private static Net.ApiException error(String code,int status,String param,long wait){
        Net.ApiException error=new Net.ApiException(code.toLowerCase(Locale.ROOT),status,param);
        error.retryAfterMs=wait;
        return error;
    }
}

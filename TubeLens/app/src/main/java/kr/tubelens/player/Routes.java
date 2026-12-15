package kr.tubelens.player;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Only pass a video ID and optional starting position across the activity boundary. */
final class Routes {
    static final String HOME = "https://m.youtube.com/?hl=ko&gl=KR";
    // Same public start page as the mobile YouTube login link. Never save or
    // re-submit a challenge, one-time cookie transfer, or the last failing URL.
    static final String LOGIN = "https://accounts.google.com/ServiceLogin?service=youtube&uilel=3&passive=true&hl=ko"
        +"&continue=https%3A%2F%2Fwww.youtube.com%2Fsignin%3Faction_handle_signin%3Dtrue%26app%3Dm%26hl%3Dko%26next%3D%252F";
    private static final Pattern URL = Pattern.compile("https://[^\\s<>\"']+", Pattern.CASE_INSENSITIVE);
    private static final Pattern ID = Pattern.compile("[a-zA-Z0-9_-]{11}");
    private static final Pattern TIME = Pattern.compile("(?:(\\d{1,3})h)?(?:(\\d{1,3})m)?(?:(\\d{1,6})s?)?");
    private static final Pattern PATH = Pattern.compile("^/(shorts|live|embed)/([a-zA-Z0-9_-]{11})/?$");
    static URI parse(String raw) {
        return parseHttps(raw,8192);
    }
    // Account redirects can carry a long opaque continuation. Only the
    // browser's own login documents get the larger budget, never shared links.
    static URI navigation(String raw) {
        URI u=parseHttps(raw,65536);
        return u!=null && (raw.length()<=8192 || loginDocument(u)) ? u : null;
    }
    private static URI parseHttps(String raw,int limit) {
        if (raw==null || raw.length()>limit) return null;
        try {
            URI u = new URI(raw);
            if (!"https".equalsIgnoreCase(u.getScheme()) || u.getHost()==null || u.getRawUserInfo()!=null
                    || (u.getPort()!=-1 && u.getPort()!=443)) return null;
            return u;
        } catch(Exception ignored){return null;}
    }
    static boolean youtube(URI u) {
        if(u==null)return false;
        String h=u.getHost().toLowerCase(Locale.ROOT);
        return h.equals("m.youtube.com")||h.equals("www.youtube.com")||h.equals("youtube.com")||h.equals("youtu.be");
    }
    static boolean account(URI u){
        if(u==null||u.getHost()==null||!"https".equalsIgnoreCase(u.getScheme())||
           u.getRawUserInfo()!=null||(u.getPort()!=-1&&u.getPort()!=443))return false;
        // Google completes sign-in across first-party hosts after CheckCookie.
        // Keep these out of the YouTube content bridge and video URL rewriting.
        return switch(u.getHost().toLowerCase(Locale.ROOT)){
            case "accounts.google.com","accounts.google.co.kr","accounts.youtube.com",
                 "consent.youtube.com","consent.google.com" -> true;
            case "www.google.com","www.google.co.kr" ->
                "/accounts/SetSID".equals(u.getRawPath())||"/accounts/CheckCookie".equals(u.getRawPath());
            default -> false;
        };
    }
    // Fixed diagnostic categories only. Never expose a URL, path, hostname,
    // account identifier or challenge data in errors or logs.
    static String deniedRedirect(String raw) {
        if(raw==null||raw.isBlank())return "R01";
        if(raw.length()>65536)return "R02";
        if(!raw.regionMatches(true,0,"https://",0,8))return "R03";
        URI u=parseHttps(raw,65536);
        if(u==null)return "R04";
        if(raw.length()>8192)return "R05";
        return switch(u.getHost().toLowerCase(Locale.ROOT)){
            case "www.google.com","www.google.co.kr" -> "R06";
            case "myaccount.google.com" -> "R07";
            case "accounts.googleusercontent.com" -> "R08";
            default -> "R09";
        };
    }
    static boolean loginDocument(URI u){
        if(account(u))return true;
        if(!youtube(u)||"youtu.be".equalsIgnoreCase(u.getHost()))return false;
        // Match the built-in extension's exclusions, including intermediate redirects.
        String path=u.getPath();
        return path.startsWith("/signin")||path.startsWith("/login")||path.startsWith("/logout")
            ||path.startsWith("/accounts")||path.startsWith("/consent");
    }
    static String param(URI uri,String name) {
        if (uri==null || uri.getRawQuery()==null)return "";
        for(String item:uri.getRawQuery().split("&")){
            if (item.startsWith(name+"=")) try {
                return URLDecoder.decode(item.substring(name.length()+1),StandardCharsets.UTF_8.name());
            } catch(Exception ignored){return "";}
        }
        return "";
    }
    static int seconds(String s) {
        if(s==null)return 0;
        Matcher m=TIME.matcher(s);
        if(!m.matches())return 0;
        int v=0;
        for(int i=1;i<=3;i++)v=v*60+(m.group(i)==null?0:Integer.parseInt(m.group(i)));
        return Math.min(v,604800);
    }
    static String id(URI uri,boolean shorts) {
        if (!youtube(uri))return null;
        String path=uri.getRawPath();
        String id="";
        if("youtu.be".equalsIgnoreCase(uri.getHost()))id=path.replaceFirst("^/","").replaceFirst("/$","");
        else if(path.equals("/watch") || path.equals("/watch/"))id=param(uri,"v");
        else {
            Matcher m=PATH.matcher(path);
            if(m.matches() && (shorts||!m.group(1).equals("shorts")))id=m.group(2);
        }
        return ID.matcher(id).matches()?id:null;
    }
    static String sharedVideoId(String uri,String text) {
        return id(uri==null||uri.trim().isEmpty()?shared(text):parse(uri),true);
    }
    // Rebuild the link from the active feed, never forward arbitrary page text or tracking parameters.
    static String shortsShareUrl(String address,String requestedId) {
        URI current=parse(address);
        if(current==null||!"m.youtube.com".equalsIgnoreCase(current.getHost())
            ||!current.getRawPath().startsWith("/shorts/"))return null;
        String id=id(current,true);
        return id!=null&&id.equals(requestedId)?"https://www.youtube.com/shorts/"+id:null;
    }
    static String watch(URI uri) {
        String id=id(uri,false);
        if(id==null)return null;
        int t=seconds(param(uri,"t"));
        if(t==0)t=seconds(param(uri,"start"));
        if(t==0 && uri.getRawFragment()!=null && uri.getRawFragment().startsWith("t="))
            t=seconds(uri.getRawFragment().substring(2));
        String list=param(uri,"list");
        String idx=param(uri,"index");
        return "https://www.youtube.com/watch?v="+id+"&hl=ko&gl=KR"
            +(t>0?"&t="+t+"s":"")+(list.matches("[a-zA-Z0-9_-]{2,100}")?
             "&list="+list+(idx.matches("[0-9]{1,5}")?"&index="+idx:""):"");
    }
    // Only the canonical home and watch URLs created here carry this marker.
    // Leave arbitrary queries, signed links and login continuations unchanged.
    static String displayUrl(String url,String language){
        if(!HOME.equals(url)&&!url.startsWith("https://www.youtube.com/watch?v="))return url;
        if(!HOME.equals(url)&&!url.equals(watch(parse(url))))return url;
        if(language==null||!language.matches("[a-z]{2}|zh-Hans|zh-Hant"))return url;
        String hl=switch(language){case "zh-Hans"->"zh-CN";case "zh-Hant"->"zh-TW";default->language;};
        return url.replace("hl=ko&gl=KR","hl="+hl+"&gl=KR");
    }
    static String mobile(URI uri) {
        if(!youtube(uri)||loginDocument(uri))return null;
        String path=uri.getRawPath();
        if(path==null || !path.startsWith("/") || path.startsWith("//") || path.contains("\\"))return null;
        String q=uri.getRawQuery();
        return "https://m.youtube.com"+path+(q==null?"":"?"+q);
    }
    static URI shared(String input) {
        if(input==null||input.length()>65536)return null;
        Matcher find=URL.matcher(input);
        while(find.find()){
            URI u=parse(find.group().replaceFirst("[)\\]}>.!,，。]+$",""));
            if (id(u,true)!=null)return u;
        }
        return null;
    }
    private Routes(){}
}

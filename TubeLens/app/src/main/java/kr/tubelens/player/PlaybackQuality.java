package kr.tubelens.player;

import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import java.util.List;

/** Only this activity's default transport and the chosen resolution cross the player bridge.
 * No network name, address, SIM identifier or location permission is needed. */
final class PlaybackQuality {
    static final String WIFI="wifi", MOBILE="mobile", OTHER="other";
    static final List<String> choices=List.of("auto","best","hd4320","hd2160","hd1440",
        "hd1080","hd720","large","medium","small","tiny");
    static final String[] labels={"자동","최고 화질","4320p","2160p","1440p",
        "1080p","720p","480p","360p","240p","144p"};
    private final ConnectivityManager manager;
    private final Preferences prefs;
    private final Runnable changed;
    private String transport=OTHER;
    private Network current;
    private boolean listening,closed;

    PlaybackQuality(MainActivity host,Runnable changed){
        manager=host.getSystemService(ConnectivityManager.class);
        prefs=host.app.prefs;
        this.changed=changed;
        if(manager==null)return;
        refresh();
        try{
            manager.registerDefaultNetworkCallback(callback,host.main);
            listening=true;
        }catch(RuntimeException ignored){/* Refresh on foreground if monitoring is unavailable. */}
    }
    private final ConnectivityManager.NetworkCallback callback=new ConnectivityManager.NetworkCallback(){
        @Override public void onAvailable(Network network){
            if(!closed)current=network;
        }
        @Override public void onCapabilitiesChanged(Network network,NetworkCapabilities info){
            if(!closed&&network.equals(current))set(classify(info));
        }
        @Override public void onLost(Network network){
            if(!closed&&network.equals(current)){current=null;set(OTHER);}
        }
    };
    private static String classify(NetworkCapabilities info){
        if(info==null)return OTHER;
        // A VPN may report both underlying transports. Prefer the mobile budget.
        if(info.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR))return MOBILE;
        if(info.hasTransport(NetworkCapabilities.TRANSPORT_WIFI))return WIFI;
        return OTHER;
    }
    boolean unmeteredWifi(){
        try{return manager!=null&&WIFI.equals(transport)&&!manager.isActiveNetworkMetered();}
        catch(RuntimeException unavailable){return false;}
    }
    void refresh(){
        if(manager==null||closed)return;
        try{
            current=manager.getActiveNetwork();
            set(classify(current==null?null:manager.getNetworkCapabilities(current)));
        }catch(SecurityException ignored){set(OTHER);}
    }
    private void set(String next){
        if(next.equals(transport))return;
        transport=next;
        if(listening)changed.run();
    }
    String network(){return transport;}
    String preference(String profile){
        if(!WIFI.equals(profile)&&!MOBILE.equals(profile))return "auto";
        String stored=prefs.text("quality."+profile,"auto");
        return choices.contains(stored)?stored:"auto";
    }
    int index(String profile){return choices.indexOf(preference(profile));}
    String label(String profile){return labels[index(profile)];}
    void choose(String profile,int index){
        if((!WIFI.equals(profile)&&!MOBILE.equals(profile))||index<0||index>=choices.size())return;
        prefs.putText("quality."+profile,choices.get(index));
        changed.run();
    }
    void close(){
        closed=true;
        if(listening){
            manager.unregisterNetworkCallback(callback);
            listening=false;
        }
    }
}

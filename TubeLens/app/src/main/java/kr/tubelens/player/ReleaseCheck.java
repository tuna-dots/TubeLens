// SPDX-License-Identifier: GPL-3.0-only
package kr.tubelens.player;

import android.widget.*;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;
import org.json.*;

final class ReleaseCheck {
    private static final AtomicBoolean running=new AtomicBoolean();
    private static String source(MainActivity host){return host.getString(R.string.dist_repository);}
    static void daily(MainActivity host){
        Preferences p=host.app.prefs;
        long delta=System.currentTimeMillis()-p.store.getLong("releaseLast",0);
        if(source(host).isEmpty()||!p.flag("releaseDaily",false)||(delta>=0&&delta<86400000L))return;
        check(host,tag->{
            if(tag!=null&&!tag.isEmpty()&&p.flag("releaseDaily",false))
                Toast.makeText(host,host.getString(R.string.dist_available)+" · "+tag,Toast.LENGTH_LONG).show();
        });
    }
    static void controls(AppSettings d,LinearLayout parent){
        boolean enabled=!source(d.host).isEmpty();
        TextView status=d.label(parent,enabled?"":d.text(R.string.dist_notready),14,d.muted);
        Button link=d.button(parent,d.text(R.string.dist_available),false,()->{
            String tag=d.prefs.text("releaseTag","");
            if(enabled&&ReleaseVersion.newer(tag,BuildConfig.VERSION_NAME))
                d.openWeb("https://github.com/"+source(d.host)+"/releases/tag/"+tag);
        });
        Consumer<String> show=tag->{
            boolean fresh=enabled&&tag!=null&&ReleaseVersion.newer(tag,BuildConfig.VERSION_NAME);
            link.setVisibility(fresh?android.view.View.VISIBLE:android.view.View.GONE);
            if(fresh)link.setText(d.text(R.string.dist_version,d.text(R.string.dist_available),tag));
        };
        show.accept(d.prefs.text("releaseTag",""));
        d.button(parent,d.text(R.string.dist_update),false,()->{
            status.setText("…");
            check(d.host,tag->{
                status.setText(tag==null?d.text(R.string.dist_failed):tag.isEmpty()?d.text(R.string.dist_latest):"");
                if(tag!=null)show.accept(tag);
            });
        }).setEnabled(enabled);
        CheckBox daily=new CheckBox(d.host);
        daily.setText(d.text(R.string.dist_daily));daily.setTextColor(d.muted);
        daily.setEnabled(enabled);daily.setChecked(enabled&&d.prefs.flag("releaseDaily",false));
        daily.setOnCheckedChangeListener((view,value)->d.prefs.putFlag("releaseDaily",value));
        parent.addView(daily);
    }
    private static void check(MainActivity host,Consumer<String> done){
        String repo=source(host);
        if(repo.isEmpty()||!running.compareAndSet(false,true)){done.accept(null);return;}
        Preferences p=host.app.prefs;
        p.store.edit().putLong("releaseLast",System.currentTimeMillis()).apply();
        host.app.io.execute(()->{
            String result=null;
            try{result=query(repo);p.putText("releaseTag",result);}
            catch(Exception ignored){}finally{running.set(false);}
            String tag=result;
            host.runOnUiThread(()->{if(!host.isFinishing()&&!host.isDestroyed())done.accept(tag);});
        });
    }
    private static String query(String repo)throws Exception{
        HttpsURLConnection c=(HttpsURLConnection)new URL("https://api.github.com/repos/"+repo+"/releases?per_page=30").openConnection();
        c.setInstanceFollowRedirects(false);c.setConnectTimeout(8000);c.setReadTimeout(10000);
        c.setUseCaches(false);c.setRequestProperty("Accept","application/vnd.github+json");
        try{
            if(c.getResponseCode()!=200)throw new java.io.IOException();
            JSONArray list=new JSONArray(Net.read(c.getInputStream(),2000000));
            String best=BuildConfig.VERSION_NAME,found="";
            for(int i=0;i<list.length();i++){
                JSONObject r=list.getJSONObject(i);
                String tag=r.optString("tag_name","");
                if(Boolean.FALSE.equals(r.opt("draft"))&&Boolean.FALSE.equals(r.opt("prerelease"))&&ReleaseVersion.newer(tag,best)){
                    found=tag;best=tag.substring("android-v".length());
                }
            }
            return found;
        }finally{c.disconnect();}
    }
}

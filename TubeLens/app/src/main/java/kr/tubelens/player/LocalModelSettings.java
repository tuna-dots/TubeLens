package kr.tubelens.player;

import android.app.ActivityManager;
import android.app.AlertDialog;
import android.graphics.Typeface;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Handler;
import android.os.Looper;
import android.text.format.Formatter;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.Switch;
import android.widget.TextView;

final class LocalModelSettings {
    private final AppSettings settings;
    private final LocalTranslator translator;
    private LocalModels.Model recommended;
    private final String totalRam;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final Runnable tick;
    private final Switch consent;
    private final TextView hardware,notice,testResult;
    private final ProgressBar progressBar;
    private final Button cancel,test,disconnect;
    private final ModelRow small,large;
    private AlertDialog confirmation;

    LocalModelSettings(AppSettings settings,LinearLayout parent,int ink){
        this.settings=settings;
        translator=settings.app.local;
        recommended=translator.models.recommended();
        tick=()->{
            if(!settings.isShowing())return;
            if(translator.downloading()==null&&!translator.testing())settings.update();
            else refresh();
        };
        ActivityManager manager=settings.host.getSystemService(ActivityManager.class);
        ActivityManager.MemoryInfo memory=new ActivityManager.MemoryInfo();
        manager.getMemoryInfo(memory);
        totalRam=fileSize(memory.totalMem);
        consent=new Switch(settings.host);
        consent.setText(R.string.local_lab_allow);
        consent.setTextSize(16);
        consent.setTextColor(ink);
        consent.setSwitchPadding(settings.host.dp(12));
        consent.setMinHeight(settings.host.dp(52));
        consent.setOnCheckedChangeListener((button,checked)->{
            if(checked==translator.consented())return;
            translator.setConsent(checked);
            settings.update();
        });
        parent.addView(consent,new LinearLayout.LayoutParams(-1,-2));
        settings.label(parent,settings.text(R.string.local_lab_disclosure),14,settings.muted);
        hardware=settings.label(parent,"",14,settings.muted);
        settings.label(parent,settings.text(R.string.local_lab_memory_caveat),14,settings.muted);
        test=settings.button(parent,settings.text(R.string.local_lab_test),false,()->{
            translator.testConnection();
            settings.update();
        });
        testResult=settings.label(parent,"",14,settings.muted);
        testResult.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        disconnect=settings.button(parent,"",false,()->{
            translator.disconnect();
            settings.update();
        });
        notice=settings.label(parent,"",14,settings.muted);
        progressBar=new ProgressBar(settings.host,null,android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        progressBar.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        parent.addView(progressBar,new LinearLayout.LayoutParams(-1,-2));
        cancel=settings.button(parent,settings.text(R.string.local_lab_model_cancel),false,()->{
            translator.cancelDownload();
            settings.update();
        });
        small=new ModelRow(parent,LocalModels.SMALL,ink);
        large=new ModelRow(parent,LocalModels.LARGE,ink);
    }

    void start(){handler.post(tick);}

    void close(){
        handler.removeCallbacks(tick);
        if(confirmation!=null){
            confirmation.dismiss();
            confirmation=null;
        }
    }

    void refresh(){
        boolean allowed=translator.consented();
        consent.setChecked(allowed);
        long available=settings.host.getFilesDir().getUsableSpace();
        setText(hardware,settings.text(R.string.local_lab_hardware,totalRam,fileSize(available)));
        LocalModels.Model active=translator.downloading();
        boolean testing=translator.testing();
        if(active==null&&!testing)recommended=translator.models.recommended();
        boolean connected=translator.connected();
        LocalModels.Model selected=translator.models.selected();
        show(test,allowed&&connected);
        enable(test,!testing&&active==null&&!translator.isFailed());
        String result=translator.testResult();
        String testStatus=testing?settings.text(R.string.local_lab_test_running):
            result==null||result.isEmpty()?"":settings.text(R.string.local_lab_test_result,result);
        setText(testResult,testStatus);
        show(testResult,allowed&&selected!=null&&!testStatus.isEmpty());
        show(disconnect,allowed&&selected!=null);
        if(selected!=null)setText(disconnect,settings.text(R.string.local_lab_model_disconnect,selected.name()));

        LocalModels.Model failed=translator.failedDownload();
        boolean downloading=active!=null;
        String message="";
        if(downloading){
            int percent=translator.progress();
            message=settings.text(R.string.local_lab_model_downloading,active.name(),percent);
            progressBar.setProgress(percent);
        }else if(allowed&&failed!=null){
            message=settings.text(R.string.local_lab_model_download_failed,failed.name());
        }
        setText(notice,message);
        show(notice,!message.isEmpty());
        show(progressBar,downloading);
        show(cancel,downloading);

        small.refresh(selected,active,failed,available,allowed,testing);
        large.refresh(selected,active,failed,available,allowed,testing);

        if((downloading||testing)&&settings.isShowing()&&!handler.hasCallbacks(tick))handler.postDelayed(tick,500);
    }

    private void requestDownload(LocalModels.Model model){
        if(!canDownload(model))return;
        ConnectivityManager manager=settings.host.getSystemService(ConnectivityManager.class);
        Network network=manager.getActiveNetwork();
        NetworkCapabilities capabilities=network==null?null:manager.getNetworkCapabilities(network);
        boolean cellular=capabilities!=null&&capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR);
        if(cellular||manager.isActiveNetworkMetered()){
            confirmation=settings.dialog().setTitle(cellular?R.string.local_lab_model_cellular_title:R.string.local_lab_model_metered_title)
                .setMessage(settings.text(R.string.local_lab_model_metered_message,model.name(),size(model)))
                .setNegativeButton(R.string.lens_cancel,null)
                .setPositiveButton(settings.text(R.string.local_lab_model_download,model.name()),(d,i)->download(model))
                .show();
        }else download(model);
    }

    private void download(LocalModels.Model model){
        if(canDownload(model))translator.download(model);
        settings.update();
    }

    private boolean canDownload(LocalModels.Model model){
        return translator.consented()&&translator.downloading()==null&&!translator.testing()&&
            !translator.models.installed(model)&&translator.models.supported(model)&&
            settings.host.getFilesDir().getUsableSpace()>=model.bytes();
    }

    private void requestRemoval(LocalModels.Model model){
        String title=settings.text(R.string.local_lab_model_delete,model.name());
        confirmation=settings.dialog().setTitle(title)
            .setMessage(R.string.local_lab_model_delete_confirm)
            .setNegativeButton(R.string.lens_cancel,null)
            .setPositiveButton(title,(d,i)->{
                translator.remove(model);
                settings.update();
            }).show();
    }

    private String size(LocalModels.Model model){
        return fileSize(model.bytes());
    }

    private String fileSize(long bytes){
        return Formatter.formatFileSize(settings.host,bytes);
    }

    private static void show(View view,boolean visible){
        view.setVisibility(visible?View.VISIBLE:View.GONE);
    }

    private static void enable(Button button,boolean enabled){
        button.setEnabled(enabled);
        button.setAlpha(enabled?1f:.45f);
    }

    private static void setText(TextView view,String value){
        if(!value.contentEquals(view.getText()))view.setText(value);
    }

    private final class ModelRow {
        private final LocalModels.Model model;
        private final String size;
        private final boolean supported;
        private final TextView details,limit;
        private final Button download,use,delete;

        ModelRow(LinearLayout parent,LocalModels.Model model,int ink){
            this.model=model;
            size=size(model);
            supported=translator.models.supported(model);
            TextView title=settings.label(parent,model.name(),16,ink);
            title.setTypeface(Typeface.DEFAULT_BOLD);
            title.setAccessibilityHeading(true);
            details=settings.label(parent,"",14,settings.muted);
            if(model.equals(LocalModels.SMALL))
                settings.label(parent,settings.text(R.string.local_lab_model_small_quality),14,settings.muted);
            limit=settings.label(parent,"",14,settings.muted);
            download=settings.button(parent,"",false,()->requestDownload(model));
            use=settings.button(parent,settings.text(R.string.local_lab_model_use,model.name()),false,()->{
                translator.select(model);
                settings.update();
            });
            delete=settings.button(parent,settings.text(R.string.local_lab_model_delete,model.name()),false,()->requestRemoval(model));
        }

        void refresh(LocalModels.Model selected,LocalModels.Model active,LocalModels.Model failed,
                     long available,boolean allowed,boolean testing){
            boolean installed=translator.models.installed(model);
            boolean current=model.equals(selected);
            boolean needsRetry=current&&translator.isFailed();
            String state=settings.text(needsRetry?R.string.local_lab_model_connection_failed:
                current?R.string.local_lab_model_selected:
                installed?R.string.local_lab_model_installed:R.string.local_lab_model_not_installed);
            String info=settings.text(R.string.local_lab_model_size_status,size,state);
            if(model.equals(recommended))info=settings.text(R.string.local_lab_model_recommended,info);
            setText(details,info);
            boolean enoughSpace=available>=model.bytes();
            String limitation=!supported?settings.text(R.string.local_lab_model_ram_limit):
                !installed&&!enoughSpace?settings.text(R.string.local_lab_model_no_space,size):"";
            setText(limit,limitation);
            show(limit,!limitation.isEmpty()&&!model.equals(active));
            setText(download,settings.text(model.equals(failed)?R.string.local_lab_model_retry:R.string.local_lab_model_download,model.name()));
            show(download,allowed&&!installed&&!model.equals(active));
            enable(download,supported&&enoughSpace&&active==null&&!testing);
            setText(use,settings.text(needsRetry?R.string.local_lab_model_reconnect:R.string.local_lab_model_use,model.name()));
            show(use,allowed&&installed&&(!current||needsRetry));
            enable(use,supported&&active==null&&!testing);
            show(delete,installed);
            enable(delete,active==null&&!testing);
        }
    }
}

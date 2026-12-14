// SPDX-License-Identifier: GPL-3.0-only
package kr.tubelens.player;

import android.app.AlertDialog;
import android.content.Intent;
import android.net.Uri;
import android.text.InputType;
import android.view.View;
import android.view.WindowManager;
import android.widget.*;

final class DistributionSettings {
    static String disclosure(AppSettings d, ApiProvider provider){
        return d.text(R.string.dist_api_notice,provider.label)+"\n\n"+cost(d,provider)+
            "\n\n"+d.text(R.string.dist_api_consent,provider.label);
    }

    static String cost(AppSettings d, ApiProvider provider){
        return d.text(R.string.dist_api_cost,provider.label)+"\n"+d.text(R.string.dist_encrypted)+
            (provider==ApiProvider.OPENROUTER?"\n"+d.text(R.string.dist_api_routing):"");
    }

    static void addConnection(AppSettings d,LinearLayout identity){
        ApiProvider provider=d.app.provider();
        d.button(identity,d.text(provider==null?R.string.dist_api_choose:R.string.dist_api_replace),
            false,()->chooseProvider(d));
        if(provider!=null)d.button(identity,d.text(R.string.dist_erase),false,()->{
            d.dialog().setTitle(d.text(R.string.dist_erase)).setMessage(d.text(R.string.dist_api_remove,provider.label))
                .setNegativeButton(d.text(R.string.dist_cancel),null)
                .setPositiveButton(d.text(R.string.dist_erase),(dialog,i)->{
                    if(d.app.provider()==provider)change(d,null,null);
                }).show();
        });
    }

    static void addInformation(AppSettings d,LinearLayout information){
        ReleaseCheck.controls(d,information);
        if(d.app.localMode())return;
        String sponsor=d.host.getString(R.string.dist_sponsor_url);
        if(!sponsor.isEmpty()){
            d.button(information,d.text(R.string.dist_version,"GitHub Sponsors",d.text(R.string.dist_support)),
                false,()->d.openWeb(sponsor));
        }
    }

    private static void chooseProvider(AppSettings d){
        ApiProvider[] options=ApiProvider.values();
        String[] names=new String[options.length];
        for(int i=0;i<options.length;i++)names[i]=options[i].label;
        d.dialog().setTitle(d.text(R.string.dist_api_choose)).setItems(names,(dialog,i)->prompt(d,options[i]))
            .setNegativeButton(d.text(R.string.dist_cancel),null).show();
    }

    private static void prompt(AppSettings d,ApiProvider provider){
        EditText input=new EditText(d.host);
        input.setHint(d.text(R.string.dist_api_key));
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
        input.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        input.setImportantForContentCapture(View.IMPORTANT_FOR_CONTENT_CAPTURE_NO);
        input.setImeOptions(android.view.inputmethod.EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
        input.setSaveEnabled(false);
        ApiProvider previous=d.app.provider();
        String message=disclosure(d,provider);
        if(previous!=null)message+="\n\n"+d.text(R.string.dist_api_remove,previous.label);
        AlertDialog dialog=d.dialog().setTitle(provider.label)
            .setMessage(message)
            .setView(input).setNegativeButton(d.text(R.string.dist_cancel),null)
            .setNeutralButton(d.text(R.string.dist_api_get_key),null)
            .setPositiveButton(d.text(R.string.dist_connect),null).create();
        dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.setOnDismissListener(v->input.getText().clear());
        dialog.show();
        dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(v->openKeyPage(d,provider));
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String key=input.getText().toString().trim();
            if(!provider.acceptsKey(key)){input.setError(d.text(R.string.dist_failed));return;}
            dialog.dismiss();
            if(d.app.provider()==previous)change(d,provider,key);
        });
    }

    private static void openKeyPage(AppSettings d,ApiProvider provider){
        Intent browser = Intent.makeMainSelectorActivity(Intent.ACTION_MAIN,Intent.CATEGORY_APP_BROWSER)
            .setAction(Intent.ACTION_VIEW).setData(Uri.parse(provider.keyPageUrl));
        try{d.host.startActivity(browser);}
        catch(android.content.ActivityNotFoundException e){
            Toast.makeText(d.host,d.text(R.string.lens_browser_unavailable),Toast.LENGTH_SHORT).show();
        }
    }

    static void resume(AppSettings d,ApiProvider provider){
        d.dialog().setTitle(provider.label).setMessage(disclosure(d,provider))
            .setNegativeButton(d.text(R.string.dist_cancel),null)
            .setPositiveButton(d.text(R.string.lens_allow_translate),(dialog,i)->{
                if(d.app.provider()!=provider)return;
                TranslationConsent.setAccepted(d.prefs,provider);
                d.app.refreshModels(true);
                d.update();
            }).show();
    }

    static boolean change(AppSettings d,ApiProvider provider,String key){
        boolean saved=false;
        try{
            d.app.changeConnection(provider,key);
            saved=true;
        }catch(Exception e){
            Toast.makeText(d.host,d.text(R.string.dist_failed),Toast.LENGTH_LONG).show();
        }
        if(saved&&key!=null)d.app.refreshModels(true);
        d.scheme();
        return saved;
    }
}

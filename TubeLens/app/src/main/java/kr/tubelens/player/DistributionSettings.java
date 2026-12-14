// SPDX-License-Identifier: GPL-3.0-only
package kr.tubelens.player;

import android.app.AlertDialog;
import android.content.Intent;
import android.net.Uri;
import android.text.InputType;
import android.view.View;
import android.view.WindowManager;
import android.widget.*;
import java.util.List;
import java.util.Objects;

final class DistributionSettings {
    static String label(AppSettings d,ApiProvider provider){
        return provider==ApiProvider.CUSTOM?d.text(R.string.compat_custom):provider.label;
    }

    static String disclosure(AppSettings d,ApiEndpoint endpoint){
        String recipient=endpoint.provider()==ApiProvider.CUSTOM?endpoint.base():label(d,endpoint.provider());
        return d.text(R.string.compat_destination,endpoint.base())+"\n\n"+
            (endpoint.provider()==ApiProvider.CUSTOM?d.text(R.string.compat_endpoint_warning)+"\n\n":"")+
            d.text(R.string.dist_api_notice,recipient)+"\n\n"+cost(d,endpoint.provider())+
            "\n\n"+d.text(R.string.dist_api_consent,recipient);
    }

    static String cost(AppSettings d,ApiProvider provider){
        return d.text(R.string.dist_api_cost,label(d,provider))+"\n"+d.text(R.string.dist_encrypted)+
            (provider==ApiProvider.OPENROUTER?"\n"+d.text(R.string.dist_api_routing):"");
    }

    static void addConnection(AppSettings d,LinearLayout identity){
        LinearLayout controls=new LinearLayout(d.host);
        controls.setOrientation(LinearLayout.VERTICAL);
        identity.addView(controls);
        connectionControls(d,controls);
    }

    private static void connectionControls(AppSettings d,LinearLayout identity){
        identity.removeAllViews();
        ApiEndpoint endpoint=d.app.endpoint();
        d.button(identity,d.text(endpoint==null?R.string.dist_api_choose:R.string.dist_api_replace),
            false,()->chooseProvider(d));
        List<ApiEndpoint> saved;
        try {
            saved=d.app.credentials.savedApiEndpoints().stream().filter(item->!item.equals(endpoint))
                .collect(java.util.stream.Collectors.toList());
        } catch(Exception e){saved=List.of();}
        if(!saved.isEmpty()){
            List<ApiEndpoint> choices=saved;
            d.button(identity,d.text(R.string.compat_use_saved),false,()->chooseSaved(d,choices,endpoint));
            d.button(identity,d.text(R.string.compat_erase_saved),false,()->eraseSaved(d,identity,choices));
        }
        if(endpoint==null)return;
        d.button(identity,d.text(R.string.compat_use_chatgpt),false,()->{
            if(endpoint.equals(d.app.endpoint()))change(d,null,null,false);
        });
        d.button(identity,d.text(R.string.dist_erase),false,()->{
            d.dialog().setTitle(d.text(R.string.dist_erase))
                .setMessage(d.text(R.string.dist_api_remove,displayName(d,endpoint)))
                .setNegativeButton(d.text(R.string.dist_cancel),null)
                .setPositiveButton(d.text(R.string.dist_erase),(dialog,i)->{
                    if(endpoint.equals(d.app.endpoint()))change(d,null,null,true);
                }).show();
        });
    }

    private static String displayName(AppSettings d,ApiEndpoint endpoint){
        return endpoint.provider()==ApiProvider.CUSTOM?endpoint.base():label(d,endpoint.provider());
    }

    private static void chooseSaved(AppSettings d,List<ApiEndpoint> endpoints,ApiEndpoint previous){
        String[] names=endpoints.stream().map(endpoint->displayName(d,endpoint)).toArray(String[]::new);
        d.dialog().setTitle(R.string.compat_use_saved).setItems(names,(dialog,i)->confirm(d,previous,endpoints.get(i),null))
            .setNegativeButton(R.string.dist_cancel,null).show();
    }

    private static void eraseSaved(AppSettings d,LinearLayout controls,List<ApiEndpoint> endpoints){
        String[] names=endpoints.stream().map(endpoint->displayName(d,endpoint)).toArray(String[]::new);
        d.dialog().setTitle(R.string.compat_erase_saved).setItems(names,(dialog,i)->{
            ApiEndpoint endpoint=endpoints.get(i);
            d.dialog().setTitle(R.string.dist_erase)
                .setMessage(d.text(R.string.compat_erase_saved_confirm,displayName(d,endpoint)))
                .setNegativeButton(R.string.dist_cancel,null)
                .setPositiveButton(R.string.dist_erase,(confirmation,which)->{
                    try{
                        d.app.credentials.removeInactiveApiConnection(endpoint);
                    }catch(Exception e){
                        Toast.makeText(d.host,d.text(R.string.dist_failed),Toast.LENGTH_LONG).show();
                    }
                    connectionControls(d,controls);
                }).show();
        }).setNegativeButton(R.string.dist_cancel,null).show();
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
        for(int i=0;i<options.length;i++)names[i]=label(d,options[i]);
        d.dialog().setTitle(d.text(R.string.dist_api_choose)).setItems(names,(dialog,i)->prompt(d,options[i]))
            .setNegativeButton(d.text(R.string.dist_cancel),null).show();
    }

    private static void prompt(AppSettings d,ApiProvider provider){
        ApiEndpoint previous=d.app.endpoint();
        EditText address=new EditText(d.host);
        boolean custom=provider==ApiProvider.CUSTOM;
        LinearLayout fields=new LinearLayout(d.host);
        fields.setOrientation(LinearLayout.VERTICAL);
        fields.setPadding(d.host.dp(20),0,d.host.dp(20),0);
        if(custom){
            address.setHint(R.string.compat_base);
            address.setSingleLine(true);
            address.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_URI);
            if(previous!=null&&previous.provider()==provider)address.setText(previous.base());
            protectInput(address);
            fields.addView(address);
        }
        EditText input=new EditText(d.host);
        input.setHint(d.text(R.string.dist_api_key));
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
        protectInput(input);
        fields.addView(input);
        AlertDialog.Builder builder=d.dialog().setTitle(label(d,provider))
            .setView(fields).setNegativeButton(R.string.dist_cancel,null)
            .setPositiveButton(R.string.lens_done,null);
        if(!custom)builder.setNeutralButton(R.string.dist_api_get_key,null);
        AlertDialog dialog=builder.create();
        dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.setOnDismissListener(v->input.getText().clear());
        dialog.show();
        if(!custom)dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(v->openKeyPage(d,provider));
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            ApiEndpoint endpoint;
            try{
                endpoint=custom?new ApiEndpoint(provider,address.getText().toString()):ApiEndpoint.preset(provider);
            }catch(IllegalArgumentException e){address.setError(d.text(R.string.compat_base_invalid));return;}
            String key=input.getText().toString().trim();
            if(!provider.acceptsKey(key)){input.setError(d.text(R.string.dist_failed));return;}
            dialog.dismiss();
            if(Objects.equals(previous,d.app.endpoint()))confirm(d,previous,endpoint,key);
        });
    }

    private static void protectInput(EditText input){
        input.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        input.setImportantForContentCapture(View.IMPORTANT_FOR_CONTENT_CAPTURE_NO);
        input.setImeOptions(android.view.inputmethod.EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
        input.setSaveEnabled(false);
    }

    private static void openKeyPage(AppSettings d,ApiProvider provider){
        Intent browser = Intent.makeMainSelectorActivity(Intent.ACTION_MAIN,Intent.CATEGORY_APP_BROWSER)
            .setAction(Intent.ACTION_VIEW).setData(Uri.parse(provider.keyPageUrl));
        try{d.host.startActivity(browser);}
        catch(android.content.ActivityNotFoundException e){
            Toast.makeText(d.host,d.text(R.string.lens_browser_unavailable),Toast.LENGTH_SHORT).show();
        }
    }

    private static void confirm(AppSettings d,ApiEndpoint previous,ApiEndpoint endpoint,String key){
        d.dialog().setTitle(label(d,endpoint.provider())).setMessage(disclosure(d,endpoint))
            .setNegativeButton(R.string.lens_decline,null)
            .setPositiveButton(R.string.dist_connect,(dialog,i)->{
                if(Objects.equals(previous,d.app.endpoint()))change(d,endpoint,key,false);
            }).show();
    }

    static void resume(AppSettings d,ApiEndpoint endpoint){
        d.dialog().setTitle(label(d,endpoint.provider())).setMessage(disclosure(d,endpoint))
            .setNegativeButton(R.string.lens_decline,null)
            .setPositiveButton(R.string.lens_allow_translate,(dialog,i)->{
                if(!endpoint.equals(d.app.endpoint()))return;
                TranslationConsent.setAccepted(d.prefs,endpoint);
                d.app.refreshModels(true);
                d.update();
            }).show();
    }

    static boolean change(AppSettings d,ApiEndpoint endpoint,String key,boolean erase){
        boolean saved=false;
        try{
            d.app.changeConnection(endpoint,key,erase);
            saved=true;
        }catch(Exception e){
            Toast.makeText(d.host,d.text(R.string.dist_failed),Toast.LENGTH_LONG).show();
        }
        if(saved&&endpoint!=null)d.app.refreshModels(true);
        d.scheme();
        return saved;
    }
}

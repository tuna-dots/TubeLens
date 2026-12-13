// SPDX-License-Identifier: GPL-3.0-only
package kr.tubelens.player;

import android.app.AlertDialog;
import android.text.InputType;
import android.view.View;
import android.view.WindowManager;
import android.widget.*;

final class DistributionSettings {
    static String disclosure(AppSettings d){
        return d.text(R.string.dist_notice)+"\n\n"+cost(d)+"\n\n"+d.text(R.string.dist_consent);
    }
    static String cost(AppSettings d){
        return d.text(R.string.dist_cost)+"\n"+d.text(R.string.dist_encrypted);
    }
    static void add(AppSettings d,LinearLayout identity,LinearLayout information){
        boolean api=d.app.keyMode();
        d.button(identity,api?d.text(R.string.dist_erase):"OpenAI API · "+d.text(R.string.dist_connect),false,()->{
            if(d.app.keyMode()){
                d.dialog().setTitle(d.text(R.string.dist_erase)).setMessage(cost(d))
                    .setNegativeButton(d.text(R.string.dist_cancel),null)
                    .setPositiveButton(d.text(R.string.dist_erase),(dialog,i)->withdraw(d)).show();
            }else prompt(d);
        });
        ReleaseCheck.controls(d,information);
        String sponsor=d.host.getString(R.string.dist_sponsor_url);
        if(!sponsor.isEmpty()){
            d.button(information,d.text(R.string.dist_version,"GitHub Sponsors",d.text(R.string.dist_support)),
                false,()->d.openWeb(sponsor));
        }
    }
    private static void prompt(AppSettings d){
        EditText input=new EditText(d.host);
        input.setHint("sk-…");
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
        input.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        input.setImportantForContentCapture(View.IMPORTANT_FOR_CONTENT_CAPTURE_NO);
        input.setImeOptions(android.view.inputmethod.EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
        input.setSaveEnabled(false);
        AlertDialog dialog=d.dialog().setTitle("OpenAI API")
            .setMessage(disclosure(d))
            .setView(input).setNegativeButton(d.text(R.string.dist_cancel),null)
            .setPositiveButton(d.text(R.string.dist_connect),null).create();
        dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.setOnDismissListener(v->input.getText().clear());
        dialog.show();
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String key=input.getText().toString().trim();
            if(!key.matches("sk-[A-Za-z0-9_-]{16,512}")){input.setError(d.text(R.string.dist_failed));return;}
            dialog.dismiss();
            change(d,key);
        });
    }
    static void withdraw(AppSettings d){if(d.app.keyMode())change(d,null);}
    private static void change(AppSettings d,String key){
        TranslationConsent.setAccepted(d.prefs,false);
        d.app.auth.cancel();
        d.prefs.setEnabled(false);
        d.prefs.putText("model","");
        d.app.resetTranslations();
        d.app.lastError="";
        d.app.status="";
        try{
            d.app.credentials.setApiKey(key);
            if(key!=null){
                TranslationConsent.setAccepted(d.prefs,true);
                d.app.refreshModels(true);
            }
        }catch(Exception e){
            Toast.makeText(d.host,d.text(R.string.dist_failed),Toast.LENGTH_LONG).show();
        }
        d.scheme();
    }
}

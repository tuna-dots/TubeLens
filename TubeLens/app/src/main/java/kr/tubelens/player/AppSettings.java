package kr.tubelens.player;

import android.app.AlertDialog;
import android.app.Dialog;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Rect;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.net.Uri;
import android.text.InputFilter;
import android.text.InputType;
import android.view.*;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.*;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;
import java.util.EnumMap;
import java.util.List;
import java.util.function.IntConsumer;

final class AppSettings extends Dialog {
    final MainActivity host;
    final LensApplication app;
    final Preferences prefs;
    private int paper,card,ink,accent,quiet;
    int muted;
    private TextView account,description,status,stats,testResult;
    private TextView wifiValue,mobileValue;
    private Button connect,resumeConsent,other,cancel,retry,usage,models,chooseModel,toggle,target,displayOrder,style,rpm,effort;
    private Button manualModel,testModel,appLanguage;
    private LinearLayout protectionPanel;
    private TextView protectionStatus,protectionReview;
    private Button protectionResume,protectionClear;
    private String[] appLanguageTags,appLanguageNames;
    private EditText translationPrompt;
    private enum Tab {
        PLAYBACK(R.string.lens_tab_playback), CONNECTION(R.string.dist_connection),
        TRANSLATION(R.string.lens_translation), TRANSLATION_PROMPT(R.string.lens_prompt_tab),
        ABOUT(R.string.lens_about);

        final int title;
        Tab(int title){this.title=title;}
    }
    private final EnumMap<Tab,ScrollView> pages=new EnumMap<>(Tab.class);
    private final EnumMap<Tab,Button> tabs=new EnumMap<>(Tab.class);
    private final EnumMap<Tab,Integer> scrollPositions=new EnumMap<>(Tab.class);
    private Tab activeTab;
    Runnable runUpdate;
    void scrollToUpdate(View button){
        selectTab(Tab.ABOUT);
        ScrollView viewport=pages.get(Tab.ABOUT);
        afterLayout(viewport,()->{
            if(!button.isAttachedToWindow()||activeTab!=Tab.ABOUT||viewport!=pages.get(Tab.ABOUT))return;
            Rect rect=new Rect();
            button.getDrawingRect(rect);
            viewport.offsetDescendantRectToMyCoords(button,rect);
            viewport.scrollTo(0,Math.max(0,rect.top-dp(36)));
        });
    }
    private LocalModelSettings localModels;
    private SpeechSettings speechSettings;
    private View speechHeading;
    void showSpeechSetup(){
        selectTab(Tab.TRANSLATION);
        ScrollView viewport=pages.get(Tab.TRANSLATION);
        View heading=speechHeading;
        afterLayout(viewport,()->{
            if(!heading.isAttachedToWindow()||activeTab!=Tab.TRANSLATION||viewport!=pages.get(Tab.TRANSLATION))return;
            Rect rect=new Rect();
            heading.getDrawingRect(rect);
            viewport.offsetDescendantRectToMyCoords(heading,rect);
            viewport.scrollTo(0,Math.max(0,rect.top-dp(8)));
        });
    }
    private String activeId="";

    AppSettings(MainActivity activity){
        super(activity,R.style.AppTheme);
        host=activity;app=host.app;prefs=app.prefs;
        activeTab=app.auth.pending()?Tab.CONNECTION:Tab.PLAYBACK;
        setTitle(text(R.string.lens_settings));
        scheme();
    }
    String text(int id,Object... args){return host.getString(id,args);}
    private int dp(int n){return host.dp(n);}
    private GradientDrawable bg(int color,int radius){
        GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));return d;
    }
    private LinearLayout column(LinearLayout parent){
        LinearLayout l=new LinearLayout(host);l.setOrientation(LinearLayout.VERTICAL);
        if(parent!=null)parent.addView(l,new LinearLayout.LayoutParams(-1,-2));return l;
    }
    LinearLayout section(LinearLayout parent,String heading){
        TextView title=label(parent,heading,14,muted);
        title.setTypeface(Typeface.DEFAULT_BOLD);title.setPaddingRelative(dp(8),dp(20),0,dp(9));
        LinearLayout l=column(parent);l.setPadding(dp(16),dp(8),dp(16),dp(8));
        l.setBackground(bg(card,18));return l;
    }
    TextView label(LinearLayout parent,String text,int size,int color){
        TextView t=new TextView(host);t.setTextSize(size);t.setTextColor(color);t.setText(text);
        if(android.os.Build.VERSION.SDK_INT>=33)t.setLineBreakWordStyle(android.graphics.text.LineBreakConfig.LINE_BREAK_WORD_STYLE_PHRASE);
        t.setLineSpacing(dp(2),1f);t.setPadding(0,dp(5),0,dp(5));
        parent.addView(t,new LinearLayout.LayoutParams(-1,-2));return t;
    }
    Button button(LinearLayout parent,String text,boolean primary,Runnable click){
        Button b=new Button(host);b.setAllCaps(false);b.setTextSize(15);b.setText(text);
        b.setGravity(Gravity.CENTER);b.setMinWidth(dp(48));b.setMinimumHeight(dp(48));b.setMinHeight(dp(48));
        b.setPadding(dp(10),dp(10),dp(10),dp(10));b.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));
        b.setTextColor(primary?card:ink);b.setElevation(0);b.setStateListAnimator(null);
        b.setBackground(new RippleDrawable(ColorStateList.valueOf(0x26848484),bg(primary?ink:quiet,22),null));
        b.setOnClickListener(v->click.run());
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);
        lp.setMargins(0,dp(4),0,dp(4));parent.addView(b,lp);return b;
    }
    private TextView qualityRow(LinearLayout parent,String title,String profile,int icon){
        LinearLayout row=new LinearLayout(host);
        row.setGravity(Gravity.CENTER_VERTICAL);row.setMinimumHeight(dp(54));
        row.setPadding(dp(3),dp(3),dp(3),dp(3));row.setFocusable(true);
        row.setBackground(new RippleDrawable(ColorStateList.valueOf(0x26848484),null,bg(Color.WHITE,12)));
        ImageView symbol=new ImageView(host);symbol.setImageResource(icon);
        symbol.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        row.addView(symbol,new LinearLayout.LayoutParams(dp(22),dp(22)));
        TextView name=label(row,title,16,ink);
        name.setPadding(dp(11),dp(6),dp(6),dp(6));
        name.setLayoutParams(new LinearLayout.LayoutParams(0,-2,1));
        TextView value=label(row,"",15,ink);
        value.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));
        value.setLayoutParams(new LinearLayout.LayoutParams(-2,-2));
        ImageView arrow=new ImageView(host);arrow.setImageResource(R.drawable.row_next);arrow.setColorFilter(muted);
        arrow.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        LinearLayout.LayoutParams ap=new LinearLayout.LayoutParams(dp(18),dp(18));
        ap.setMarginStart(dp(6));row.addView(arrow,ap);
        row.setOnClickListener(v->choose(text(R.string.lens_quality_profile,title),qualityLabels(),host.quality.index(profile),
            i->host.quality.choose(profile,i)));
        parent.addView(row,new LinearLayout.LayoutParams(-1,-2));
        return value;
    }
    private void updateRow(TextView value,String title,String profile){
        boolean active=profile.equals(host.quality.network());
        String selection=qualityLabels()[host.quality.index(profile)];
        LinearLayout row=(LinearLayout)value.getParent();
        ((ImageView)row.getChildAt(0)).setColorFilter(active?accent:muted);
        value.setText(selection);value.setTextColor(active?accent:ink);
        String quality=text(R.string.lens_quality_profile,title);
        row.setContentDescription(text(active?R.string.lens_quality_connected:R.string.lens_quality_description,quality,selection));
    }
    private String[] qualityLabels(){
        String[] labels=PlaybackQuality.labels.clone();
        labels[0]=text(R.string.lens_quality_auto);labels[1]=text(R.string.lens_quality_best);
        return labels;
    }
    void updateQuality(){
        updateRow(wifiValue,"Wi-Fi",PlaybackQuality.WIFI);
        updateRow(mobileValue,text(R.string.lens_mobile_data),PlaybackQuality.MOBILE);
    }
    private Switch option(LinearLayout parent,String text,String key){
        return option(parent,text,key,true);
    }
    private Switch option(LinearLayout parent,String text,String key,boolean fallback){
        Switch s=switchControl(parent,text);
        s.setChecked(prefs.flag(key,fallback));
        s.setOnCheckedChangeListener((v,value)->{
            prefs.putFlag(key,value);app.invalidate(false);
            if(key.equals("ads"))Toast.makeText(host,text(R.string.lens_ads_changed),Toast.LENGTH_SHORT).show();
        });
        return s;
    }
    Switch switchControl(LinearLayout parent,String text){
        Switch s=new Switch(host);s.setText(text);s.setTextSize(16);s.setTextColor(ink);
        s.setPadding(0,dp(8),0,dp(8));s.setSwitchPadding(dp(12));s.setMinHeight(dp(52));
        s.setThumbTintList(new ColorStateList(new int[][]{{android.R.attr.state_checked},{}},new int[]{accent,muted}));
        s.setTrackTintList(new ColorStateList(new int[][]{{android.R.attr.state_checked},{}},new int[]{(accent&0xffffff)|0x60000000,0x507f7f7f}));
        parent.addView(s,new LinearLayout.LayoutParams(-1,-2));return s;
    }
    private void makeTabBar(LinearLayout root,int gutter){
        HorizontalScrollView strip=new HorizontalScrollView(host);
        strip.setHorizontalScrollBarEnabled(false);
        strip.setFillViewport(true);
        LinearLayout.LayoutParams stripParams=new LinearLayout.LayoutParams(-1,-2);
        stripParams.setMarginStart(dp(gutter));
        stripParams.setMarginEnd(dp(gutter));
        stripParams.bottomMargin=dp(4);
        root.addView(strip,stripParams);

        LinearLayout row=new LinearLayout(host);
        row.setBaselineAligned(false);
        row.setAccessibilityDelegate(new View.AccessibilityDelegate(){
            @Override public void onInitializeAccessibilityNodeInfo(View view,AccessibilityNodeInfo info){
                super.onInitializeAccessibilityNodeInfo(view,info);
                info.setCollectionInfo(AccessibilityNodeInfo.CollectionInfo.obtain(
                    1,Tab.values().length,false,AccessibilityNodeInfo.CollectionInfo.SELECTION_MODE_SINGLE));
            }
        });
        strip.addView(row,new HorizontalScrollView.LayoutParams(-2,-2));

        for(Tab tab:Tab.values()){
            Button item=button(row,text(tab.title),false,()->selectTab(tab));
            LinearLayout.LayoutParams tabParams=new LinearLayout.LayoutParams(-2,-1,1);
            tabParams.setMarginEnd(dp(4));
            item.setLayoutParams(tabParams);
            item.setMaxWidth(dp(260));
            item.setMinWidth(dp(64));
            item.setPaddingRelative(dp(13),dp(8),dp(13),dp(8));
            item.setAccessibilityDelegate(new View.AccessibilityDelegate(){
                @Override public void onInitializeAccessibilityNodeInfo(View view,AccessibilityNodeInfo info){
                    super.onInitializeAccessibilityNodeInfo(view,info);
                    info.setCollectionItemInfo(AccessibilityNodeInfo.CollectionItemInfo.obtain(
                        0,1,tab.ordinal(),1,false,view.isSelected()));
                }
            });
            tabs.put(tab,item);
        }
        updateTabs();
    }

    private void updateTabs(){
        for(Tab tab:Tab.values()){
            Button item=tabs.get(tab);
            boolean selected=tab==activeTab;
            item.setSelected(selected);
            item.setTextColor(selected?card:ink);
            item.setTypeface(Typeface.DEFAULT,selected?Typeface.BOLD:Typeface.NORMAL);
            item.setBackground(new RippleDrawable(ColorStateList.valueOf(0x26848484),
                bg(selected?ink:quiet,16),null));
        }
        Button selected=tabs.get(activeTab);
        selected.post(()->{
            if(selected!=tabs.get(activeTab))return;
            Rect bounds=new Rect();
            selected.getDrawingRect(bounds);
            selected.requestRectangleOnScreen(bounds,true);
        });
    }

    private LinearLayout tabPage(FrameLayout container,Tab tab,int gutter){
        ScrollView viewport=new ScrollView(host);
        viewport.setFillViewport(true);
        viewport.setVisibility(tab==activeTab?View.VISIBLE:View.GONE);
        container.addView(viewport,new FrameLayout.LayoutParams(-1,-1));
        pages.put(tab,viewport);
        LinearLayout content=column(null);
        content.setPaddingRelative(dp(gutter),0,dp(gutter),dp(34));
        viewport.addView(content);
        return content;
    }

    private void rememberScroll(){
        ScrollView viewport=pages.get(activeTab);
        if(viewport!=null&&viewport.isLaidOut())scrollPositions.put(activeTab,viewport.getScrollY());
    }

    private void restoreScroll(Tab tab){
        ScrollView viewport=pages.get(tab);
        Integer position=scrollPositions.get(tab);
        if(position!=null)afterLayout(viewport,()->{
            if(activeTab==tab&&viewport==pages.get(tab))viewport.scrollTo(0,position);
        });
    }

    private void selectTab(Tab tab){
        if(tab==activeTab)return;
        rememberScroll();
        if(activeTab==Tab.TRANSLATION_PROMPT)closePromptKeyboard();
        pages.get(activeTab).setVisibility(View.GONE);
        activeTab=tab;
        pages.get(tab).setVisibility(View.VISIBLE);
        updateTabs();
        restoreScroll(tab);
    }

    private static void afterLayout(View view,Runnable action){
        ViewTreeObserver observer=view.getViewTreeObserver();
        observer.addOnPreDrawListener(new ViewTreeObserver.OnPreDrawListener(){
            @Override public boolean onPreDraw(){
                view.getViewTreeObserver().removeOnPreDrawListener(this);
                action.run();
                return true;
            }
        });
        view.invalidate();
    }

    private LinearLayout[] settingColumns(LinearLayout page,boolean split){
        if(!split)return new LinearLayout[]{page,page};
        LinearLayout row=new LinearLayout(host);
        row.setBaselineAligned(false);
        page.addView(row,new LinearLayout.LayoutParams(-1,-2));
        LinearLayout leading=column(null),trailing=column(null);
        row.addView(leading,new LinearLayout.LayoutParams(0,-2,1));
        LinearLayout.LayoutParams right=new LinearLayout.LayoutParams(0,-2,1);
        right.setMarginStart(dp(24));
        row.addView(trailing,right);
        return new LinearLayout[]{leading,trailing};
    }

    void scheme(){
        rememberScroll();
        setTitle(text(R.string.lens_settings));
        String promptDraft=translationPrompt==null?prefs.translationPrompt():translationPrompt.getText().toString();
        pages.clear();
        tabs.clear();
        if(localModels!=null){localModels.close();localModels=null;}
        boolean dark=host.dark();
        paper=dark?0xff101012:0xfff4f4f6;card=dark?0xff1e1e22:Color.WHITE;
        ink=dark?0xfffafafa:0xff161619;muted=dark?0xffb9bac1:0xff585861;
        accent=dark?0xffff7890:0xffbd123d;quiet=dark?0xff303036:0xffeeeeF2;
        Window w=getWindow();w.setDecorFitsSystemWindows(false);w.setBackgroundDrawable(bg(paper,0));
        w.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        LinearLayout root=column(null);root.setBackgroundColor(paper);
        root.setFocusableInTouchMode(true);
        root.setOnApplyWindowInsetsListener((v,insets)->{
            android.graphics.Insets i=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
            v.setPadding(i.left,i.top,i.right,i.bottom);return insets;
        });
        android.content.res.Configuration cfg=host.getResources().getConfiguration();
        boolean split=cfg.smallestScreenWidthDp>=600&&cfg.screenWidthDp>=960&&cfg.screenWidthDp>cfg.screenHeightDp;
        int gutter=Math.max(split?28:16,(cfg.screenWidthDp-(split?1050:650))/2);
        root.setLayoutDirection(cfg.getLayoutDirection());
        LinearLayout head=new LinearLayout(host);head.setGravity(Gravity.CENTER_VERTICAL);
        head.setPaddingRelative(dp(split?gutter:16),dp(4),dp(split?gutter:12),dp(4));root.addView(head,new LinearLayout.LayoutParams(-1,-2));
        ImageView mark=new ImageView(host);mark.setImageResource(R.drawable.mark);
        head.addView(mark,new LinearLayout.LayoutParams(dp(30),dp(30)));
        TextView title=label(head,host.getString(R.string.app_name),20,ink);title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setPaddingRelative(dp(9),0,0,0);title.setLayoutParams(new LinearLayout.LayoutParams(0,-2,1));
        Button done=button(head,text(R.string.lens_done),false,this::dismiss);
        done.setLayoutParams(new LinearLayout.LayoutParams(-2,-2));
        done.setPadding(dp(18),dp(8),dp(18),dp(8));
        makeTabBar(root,gutter);
        FrameLayout content=new FrameLayout(host);
        root.addView(content,new LinearLayout.LayoutParams(-1,0,1));
        int singleGutter=Math.max(16,(cfg.screenWidthDp-650)/2);
        LinearLayout[] playbackTabs=settingColumns(tabPage(content,Tab.PLAYBACK,gutter),split);
        LinearLayout connectionPage=tabPage(content,Tab.CONNECTION,singleGutter);
        LinearLayout[] translationTabs=settingColumns(tabPage(content,Tab.TRANSLATION,gutter),split);
        LinearLayout promptPage=tabPage(content,Tab.TRANSLATION_PROMPT,singleGutter);
        LinearLayout aboutPage=tabPage(content,Tab.ABOUT,singleGutter);
        LinearLayout appearance=section(playbackTabs[0],text(R.string.lens_app_language));
        appLanguageTags=host.getResources().getStringArray(R.array.lens_app_language_tags);
        String[] nativeNames=host.getResources().getStringArray(R.array.lens_app_language_names);
        appLanguageNames=new String[nativeNames.length+1];
        appLanguageNames[0]=text(R.string.lens_system_language);
        System.arraycopy(nativeNames,0,appLanguageNames,1,nativeNames.length);
        appLanguage=button(appearance,"",false,this::selectAppLanguage);
        updateAppLanguage();
        LinearLayout playback=section(playbackTabs[0],text(R.string.lens_quality));
        wifiValue=qualityRow(playback,"Wi-Fi",PlaybackQuality.WIFI,R.drawable.network_wifi);
        mobileValue=qualityRow(playback,text(R.string.lens_mobile_data),PlaybackQuality.MOBILE,R.drawable.network_mobile);
        updateQuality();
        label(playback,text(R.string.lens_quality_help),14,muted);
        LinearLayout identity=section(connectionPage,text(R.string.dist_connection));
        if(BuildConfig.LOCAL_MODELS){
            boolean local=app.localMode();
            button(identity,text(local?R.string.local_lab_to_cloud:R.string.local_lab_to_local),false,()->{
                if(!app.switchLocal(!local)){
                    Toast.makeText(host,text(R.string.local_lab_wait_account),Toast.LENGTH_SHORT).show();
                    return;
                }
                activeId="";
                scheme();
            });
            label(identity,text(R.string.local_lab_mode_note),14,muted);
        }
        account=label(identity,"",17,ink);account.setTypeface(Typeface.DEFAULT_BOLD);
        description=label(identity,"",14,muted);
        connect=button(identity,text(R.string.lens_continue_chatgpt),true,()->signIn(""));
        resumeConsent=button(identity,text(R.string.lens_resume),true,
            ()->requestConsent(text(R.string.lens_allow_translate),()->{
                app.lastError="";
                app.message(text(R.string.lens_allowed_message));
                update();
            }));
        other=button(identity,text(R.string.lens_manage_accounts),false,this::accounts);
        retry=button(identity,text(R.string.lens_retry_connection),false,app.auth::completeLogin);
        cancel=button(identity,text(R.string.lens_cancel_login),false,()->{
            app.auth.cancel();app.lastError="";app.message(text(R.string.lens_login_canceled));
        });
        chooseModel=button(identity,text(R.string.lens_choose_model),false,this::pickModel);
        models=button(identity,text(R.string.lens_refresh_models),false,()->app.refreshModels(true));
        manualModel=button(identity,text(R.string.compat_model_edit),false,this::editModel);
        testModel=button(identity,text(R.string.compat_test),false,this::testModel);
        testResult=label(identity,"",14,muted);
        testResult.setTextIsSelectable(true);
        testResult.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        usage=button(identity,text(R.string.lens_manage_usage),false,this::manage);
        status=label(identity,"",14,muted);status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        stats=label(identity,"",13,muted);
        if(app.localMode())localModels=new LocalModelSettings(this,identity,ink);

        LinearLayout ad=section(playbackTabs[1],text(R.string.lens_ads));
        option(ad,text(R.string.lens_block_ads),"ads");
        label(ad,text(R.string.lens_ads_help),14,muted);
        LinearLayout types=section(translationTabs[0],text(R.string.lens_automatic_items));
        toggle=button(types,text(R.string.lens_automatic_on),true,this::toggle);
        option(types,text(R.string.lens_captions),"captions");
        option(types,text(R.string.lens_allow_auto_captions),Preferences.ALLOW_AUTO_CAPTIONS,false);
        button(types,text(R.string.lens_caption_priority),false,this::selectCaptionPriority);
        label(types,text(R.string.lens_caption_help),14,muted);
        option(types,text(R.string.lens_comments),"comments");
        option(types,text(R.string.lens_comment_ahead),"commentAhead",false);
        option(types,text(R.string.lens_live_chat),"chat");
        int speechIndex=translationTabs[0].getChildCount();
        speechSettings=new SpeechSettings(this,translationTabs[0]);
        speechHeading=translationTabs[0].getChildAt(speechIndex);

        LinearLayout limits=section(translationTabs[1],text(R.string.lens_translation));
        target=button(limits,"",false,this::selectTarget);
        option(limits,text(R.string.lens_dual),"dual");
        displayOrder=button(limits,"",false,this::selectDisplayOrder);
        style=button(limits,"",false,()->choose(text(R.string.lens_style),new String[]{text(R.string.lens_natural),text(R.string.lens_literal),text(R.string.lens_community)},
            List.of("default","literal","community").indexOf(prefs.style()),i->{
                prefs.putText("style",new String[]{"default","literal","community"}[i]);app.invalidate(true);
            }));
        effort=button(limits,"",false,this::selectEffort);
        rpm=button(limits,"",false,()->choose(text(R.string.lens_request_limit),java.util.stream.IntStream.of(6,12,20,30,60).mapToObj(i->java.text.NumberFormat.getIntegerInstance(cfg.getLocales().get(0)).format(i)).toArray(String[]::new),
            List.of(6,12,20,30,60).indexOf(prefs.number("rpm",12)),i->{
                prefs.putNumber("rpm",new int[]{6,12,20,30,60}[i]);app.invalidate(false);
            }));
        if(app.localMode())show(rpm,false);
        else label(limits,text(R.string.lens_batch_help),14,muted);
        accountProtection(translationTabs[1]);

        translationPromptEditor(promptPage,promptDraft);
        LinearLayout information=section(aboutPage,text(R.string.lens_about));
        button(information,text(R.string.lens_privacy_title),false,this::privacy);
        button(information,text(R.string.lens_terms_title),false,this::serviceNotice);
        if(!app.localMode())DistributionSettings.addConnection(this,identity);
        DistributionSettings.addInformation(this,information);
        label(aboutPage,host.getString(R.string.app_name)+"  "+BuildConfig.VERSION_NAME+"    ·    "+text(R.string.lens_free_edition),13,muted).setGravity(Gravity.CENTER);
        setContentView(root);
        root.requestFocus();
        WindowInsetsController ctrl=w.getInsetsController();
        int mask=WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS|WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
        if(ctrl!=null)ctrl.setSystemBarsAppearance(dark?0:mask,mask);
        root.requestApplyInsets();
        restoreScroll(activeTab);
        if(isShowing()&&localModels!=null)localModels.start();
        update();
    }
    static int protectionMessage(String code){
        return switch(code){
            case "normal" -> R.string.lens_protection_normal;
            case "caution" -> R.string.lens_protection_caution;
            case "paused" -> R.string.lens_protection_paused;
            case "emergency" -> R.string.lens_protection_emergency;
            case "account_warning" -> R.string.lens_protection_warning;
            case "account_suspended" -> R.string.lens_protection_suspended;
            case "quota_exhausted" -> R.string.lens_protection_quota;
            case "signed_out" -> R.string.lens_retry_sign_in;
            case "key_rejected" -> R.string.lens_api_auth_failed;
            case "refusal" -> R.string.lens_model_refused;
            case "safety" -> R.string.lens_protection_safety;
            case "policy" -> R.string.lens_protection_policy;
            case "network" -> R.string.lens_protection_network;
            case "server" -> R.string.lens_protection_server;
            case "rate" -> R.string.lens_rate_limited;
            case "protection_unavailable" -> R.string.lens_protection_unavailable;
            default -> R.string.lens_protection_response;
        };
    }
    private void accountProtection(LinearLayout page){
        protectionPanel=column(page);
        LinearLayout card=section(protectionPanel,text(R.string.lens_protection_title));
        protectionStatus=label(card,"",15,ink);
        protectionStatus.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        protectionReview=label(card,text(R.string.lens_protection_review),14,muted);
        protectionResume=button(card,text(R.string.lens_protection_resume),false,()->{
            if(app.localMode())return;
            if(!app.translator.protection.resume()){
                Toast.makeText(host,text(R.string.lens_protection_unavailable),Toast.LENGTH_SHORT).show();
            }
            refreshProtection();
        });
        protectionClear=button(card,text(R.string.lens_protection_clear),false,()->{
            if(app.localMode())return;
            app.translator.protection.clearHistory();
            refreshProtection();
        });
    }
    private void refreshProtection(){
        boolean cloud=!app.localMode();
        show(protectionPanel,cloud);
        if(!cloud)return;
        String code=app.translator.protection.status();
        String summary=text(protectionMessage(code));
        long at=app.translator.protection.lastAt();
        if(at>0){
            Date date=new Date(at);
            summary+="\n"+android.text.format.DateFormat.getDateFormat(host).format(date)+" · "+
                android.text.format.DateFormat.getTimeFormat(host).format(date);
        }
        if(!summary.contentEquals(protectionStatus.getText()))protectionStatus.setText(summary);
        boolean paused=AccountProtection.held(code);
        show(protectionReview,paused);
        show(protectionResume,paused);
        show(protectionClear,at>0);
    }
    private void translationPromptEditor(LinearLayout page,String draft){
        LinearLayout prompt=section(page,text(R.string.lens_prompt_tab));
        label(prompt,text(R.string.lens_prompt_help,TranslationPrompt.LIMIT),14,muted);
        TextView fieldLabel=label(prompt,text(R.string.lens_prompt_field),15,ink);
        translationPrompt=new EditText(host);
        translationPrompt.setId(View.generateViewId());
        fieldLabel.setLabelFor(translationPrompt.getId());
        translationPrompt.setTextColor(ink);
        translationPrompt.setHintTextColor(muted);
        translationPrompt.setTextSize(16);
        translationPrompt.setGravity(Gravity.TOP|Gravity.START);
        translationPrompt.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_MULTI_LINE|
            InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        translationPrompt.setHorizontallyScrolling(false);
        translationPrompt.setMinLines(4);
        translationPrompt.setMaxLines(8);
        translationPrompt.setPadding(dp(12),dp(10),dp(12),dp(10));
        translationPrompt.setBackground(bg(quiet,12));
        translationPrompt.setFilters(new InputFilter[]{new InputFilter.LengthFilter(TranslationPrompt.LIMIT)});
        translationPrompt.setHint(R.string.lens_prompt_example);
        translationPrompt.setText(draft);
        prompt.addView(translationPrompt,new LinearLayout.LayoutParams(-1,-2));
        label(prompt,text(R.string.lens_prompt_privacy),14,muted);
        button(prompt,text(R.string.lens_prompt_save),true,()->savePrompt(translationPrompt.getText().toString()));
        button(prompt,text(R.string.lens_prompt_reset),false,()->savePrompt(""));
    }
    private void savePrompt(String value){
        app.setTranslationPrompt(value);
        translationPrompt.setText(prefs.translationPrompt());
        closePromptKeyboard();
        Toast.makeText(host,text(R.string.lens_prompt_saved),Toast.LENGTH_SHORT).show();
    }
    private void closePromptKeyboard(){
        if(!translationPrompt.hasFocus())return;
        translationPrompt.clearFocus();
        WindowInsetsController controller=getWindow().getInsetsController();
        if(controller!=null)controller.hide(WindowInsets.Type.ime());
    }
    @Override protected void onStart(){
        super.onStart();
        if(localModels!=null)localModels.start();
    }
    @Override protected void onStop(){
        if(localModels!=null)localModels.close();
        super.onStop();
    }
    AlertDialog.Builder dialog(){
        return new AlertDialog.Builder(host,host.dark()?android.R.style.Theme_Material_Dialog_Alert:android.R.style.Theme_Material_Light_Dialog_Alert);
    }
    void choose(String title,String[] labels,int current,IntConsumer picked){
        dialog().setTitle(title).setSingleChoiceItems(labels,current,(d,i)->{
            d.dismiss();picked.accept(i);update();
        }).setNegativeButton(text(R.string.lens_cancel),null).show();
    }
    private int appLanguageChoice(){
        return Arrays.asList(appLanguageTags).indexOf(AppLanguage.selection(host,prefs))+1;
    }
    private void updateAppLanguage(){
        String label=appLanguageNames[appLanguageChoice()];
        appLanguage.setText(label);
        appLanguage.setContentDescription(text(R.string.lens_app_language)+" · "+label);
    }
    private void selectAppLanguage(){
        choose(text(R.string.lens_app_language),appLanguageNames,appLanguageChoice(),i->{
            host.setAppLanguage(i==0?"":appLanguageTags[i-1]);
            updateAppLanguage();
        });
    }
    private String targetHome(){
        String device=Preferences.deviceLanguage();
        return text(R.string.lens_device_language,LanguageRules.LABELS[LanguageRules.index(device)]);
    }
    private void selectTarget(){
        String[] labels=new String[LanguageRules.LABELS.length+1];
        labels[0]=targetHome();
        System.arraycopy(LanguageRules.LABELS,0,labels,1,LanguageRules.LABELS.length);
        choose(text(R.string.lens_target_language),labels,LanguageRules.index(prefs.targetSetting())+1,i->{
            prefs.putText("target",i==0?"":LanguageRules.CODES[i-1]);app.invalidate(true);
        });
    }
    private void selectCaptionPriority(){
        new CaptionPriorityEditor().show();
    }
    private void selectDisplayOrder(){
        choose(text(R.string.lens_display_order),new String[]{text(R.string.lens_translation_first),text(R.string.lens_original_first)},
            prefs.flag(Preferences.ORIGINAL_FIRST,false)?1:0,i->{
                prefs.putFlag(Preferences.ORIGINAL_FIRST,i==1);app.changed();
            });
    }
    private final class CaptionPriorityEditor {
        private final List<String> original=prefs.captionPriority();
        private final List<String> priority=new ArrayList<>(original);
        private final LinearLayout content=column(null);
        private final LinearLayout rows=column(null);
        private final ScrollView list=new ScrollView(host);
        private final Button add,reset;

        CaptionPriorityEditor(){
            content.setPadding(dp(20),dp(8),dp(20),dp(8));
            add=button(content,text(R.string.lens_caption_add),false,this::addLanguage);
            reset=button(content,text(R.string.lens_caption_reset),false,()->{
                priority.clear();refresh();
            });
            list.addView(rows);
            content.addView(list,new LinearLayout.LayoutParams(-1,-2,1));
        }
        void show(){
            refresh();
            dialog().setTitle(text(R.string.lens_caption_priority)).setView(content)
                .setNegativeButton(text(R.string.lens_cancel),null)
                .setPositiveButton(text(R.string.lens_done),(d,i)->{
                    if(priority.equals(original))return;
                    prefs.setCaptionPriority(priority);
                    app.invalidate(false);
                }).show();
        }
        private void addLanguage(){
            List<String> available=new ArrayList<>();
            List<String> names=new ArrayList<>();
            for(int i=0;i<LanguageRules.CODES.length;i++){
                if(priority.contains(LanguageRules.CODES[i]))continue;
                available.add(LanguageRules.CODES[i]);names.add(LanguageRules.LABELS[i]);
            }
            dialog().setTitle(text(R.string.lens_caption_add))
                .setItems(names.toArray(new String[0]),(d,i)->{
                    priority.add(available.get(i));
                    refresh();
                    list.post(()->list.fullScroll(View.FOCUS_DOWN));
                })
                .setNegativeButton(text(R.string.lens_cancel),null).show();
        }
        private void refresh(){
            add.setEnabled(priority.size()<LanguageRules.CODES.length);
            reset.setEnabled(!priority.isEmpty());
            add.setAlpha(add.isEnabled()?1f:.45f);
            reset.setAlpha(reset.isEnabled()?1f:.45f);
            rows.removeAllViews();
            if(priority.isEmpty()){
                label(rows,text(R.string.lens_caption_default),14,muted);
                return;
            }
            for(int i=0;i<priority.size();i++){
                int index=i;
                String name=LanguageRules.LABELS[LanguageRules.index(priority.get(i))];
                LinearLayout row=new LinearLayout(host);
                row.setGravity(Gravity.CENTER_VERTICAL);
                rows.addView(row,new LinearLayout.LayoutParams(-1,-2));
                TextView language=label(row,name,16,ink);
                language.setLayoutParams(new LinearLayout.LayoutParams(0,-2,1));
                captionAction(row,"↑",text(R.string.lens_caption_move_up,name),i>0,()->{
                    Collections.swap(priority,index,index-1);refresh();
                });
                captionAction(row,"↓",text(R.string.lens_caption_move_down,name),i<priority.size()-1,()->{
                    Collections.swap(priority,index,index+1);refresh();
                });
                captionAction(row,"×",text(R.string.lens_caption_remove,name),true,()->{
                    priority.remove(index);refresh();
                });
            }
        }
    }
    private void captionAction(LinearLayout row,String symbol,String label,boolean enabled,Runnable action){
        Button control=button(row,symbol,false,action);
        control.setLayoutParams(new LinearLayout.LayoutParams(dp(48),-2));
        control.setContentDescription(label);
        control.setEnabled(enabled);
        control.setAlpha(enabled?1f:.45f);
    }
    private void selectEffort(){
        String[] options=java.util.Arrays.stream(LanguageRules.efforts(prefs.model()))
            .filter(s->List.of("default","none","low","medium","high").contains(s)).toArray(String[]::new);
        String[] labels=java.util.Arrays.stream(options).map(this::effortName).toArray(String[]::new);
        choose(text(R.string.lens_effort),labels,java.util.Arrays.asList(options).indexOf(prefs.reasoning()),i->{
            prefs.putText("reasoning",options[i]);app.invalidate(true);
        });
    }
    private String effortName(String name){
        return switch(name){case "none"->text(R.string.lens_none);case "low"->text(R.string.lens_low);case "medium"->text(R.string.lens_medium);case "high"->text(R.string.lens_high);default->text(R.string.lens_model_default);};
    }
    private void signIn(String accountId){
        if(app.auth.pending())return;
        requestConsent(text(R.string.lens_agree_connect),()->{
            if(app.auth.pending())return;
            app.auth.login(accountId);connect.setEnabled(false);
            host.main.postDelayed(()->{if(isShowing())update();},700);
        });
    }
    private void requestConsent(String action,Runnable accepted){
        if(app.keyMode())return;
        dialog().setTitle(text(R.string.lens_disclosure_title))
            .setMessage(text(R.string.lens_disclosure_content))
            .setNegativeButton(text(R.string.lens_decline),null)
            .setPositiveButton(action,(d,i)->{
                if(app.keyMode())return;
                TranslationConsent.setAccepted(prefs,null);
                accepted.run();
            }).show();
    }
    private void privacy(){
        if(app.localMode()){
            dialog().setTitle(R.string.lens_privacy_title).setMessage(R.string.local_lab_disclosure)
                .setPositiveButton(R.string.lens_close,null).show();
            return;
        }
        ApiEndpoint endpoint = app.endpoint();
        ApiProvider provider = endpoint==null?null:endpoint.provider();
        String disclosure = provider == null
            ? text(R.string.lens_disclosure_content)+"\n\n"+text(R.string.lens_privacy_details)
            : DistributionSettings.disclosure(this,endpoint)+"\n\n"+text(R.string.dist_api_privacy);
        String policy = provider == null ? (prefs.uiLanguage().equals("ko")
            ? "https://openai.com/ko-KR/policies/kr-privacy-policy/" : "https://openai.com/policies/privacy-policy/")
            : provider.privacyUrl;
        AlertDialog.Builder details=dialog().setTitle(text(R.string.lens_privacy_title))
            .setMessage(disclosure).setPositiveButton(text(R.string.lens_close),null);
        if(!policy.isEmpty())details.setNeutralButton(text(provider==null?R.string.lens_openai_policy:R.string.dist_api_policy),
            (d,i)->openWeb(policy));
        if(app.hasEndpointConsent(endpoint))details.setNegativeButton(text(R.string.lens_withdraw),(d,i)->{
            if(java.util.Objects.equals(endpoint,app.endpoint()))withdrawConsent();
        });
        details.show();
    }
    private void withdrawConsent(){
        if(DistributionSettings.change(this,null,null,true))app.message(text(R.string.lens_withdrawn));
        update();
    }
    private void serviceNotice(){
        dialog().setTitle(text(R.string.lens_terms_title)).setMessage(text(R.string.lens_service_notice))
            .setPositiveButton(text(R.string.lens_close),null)
            .setNeutralButton(text(R.string.lens_youtube_terms),(d,i)->openWeb("https://www.youtube.com/t/terms?hl="+prefs.uiLanguage()))
            .show();
    }
    private void manage(){
        openWeb("https://chatgpt.com/settings/usage");
    }
    void openWeb(String url){
        try{host.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)));}
        catch(Exception e){Toast.makeText(host,text(R.string.lens_browser_unavailable),Toast.LENGTH_SHORT).show();}
    }
    private void accounts(){
        if(app.auth.signingOut())return;
        try{
            JSONArray records=app.credentials.accounts();
            String[] items=new String[records.length()+1];
            for(int i=0;i<records.length();i++){
                JSONObject a=records.getJSONObject(i);
                items[i]=label(a)+(a.has("access_token")?"":"  ·  "+text(R.string.lens_signed_out));
            }
            items[records.length()]=text(R.string.lens_add_account);
            dialog().setTitle(text(R.string.lens_accounts)).setItems(items,(d,i)->{
                if(i==records.length()){signIn("");return;}
                JSONObject a=records.optJSONObject(i);String id=a.optString("id");
                String[] actions=a.has("access_token")?new String[]{text(R.string.lens_select_account),text(R.string.lens_sign_in_again),text(R.string.lens_sign_out)}:new String[]{text(R.string.lens_sign_in_again)};
                dialog().setTitle(items[i]).setItems(actions,(q,n)->{
                    if(!a.has("access_token")||n==1){signIn(id);}
                    else if(n==2)app.auth.logout(id,text(R.string.lens_signing_out));
                    else if(app.chatGptConsent())activateAccount(a);
                    else requestConsent(text(R.string.lens_allow_translate),()->activateAccount(a));
                }).show();
            }).show();
        }catch(Exception e){app.error(text(R.string.lens_accounts_unavailable));}
    }
    private void activateAccount(JSONObject account){
        if(app.auth.signingOut()||!app.chatGptConsent())return;
        try{
            app.stop();app.credentials.activate(account.getString("id"));prefs.putText("model","");
            app.resetTranslations();app.signedIn(account);
        }catch(Exception e){app.error(text(R.string.lens_account_switch_failed));}
    }
    private String label(JSONObject a){String email=a.optString("email");return email.isEmpty()?a.optString("label",text(R.string.lens_linked_account)):email;}
    private void pickModel(){
        List<ModelGateway.Model> choices=app.models;
        ApiEndpoint endpoint=app.endpoint();
        if(choices.isEmpty()){
            if(endpoint!=null&&endpoint.provider().compatible)editModel();
            else app.refreshModels(true);
            return;
        }
        String[] items=new String[choices.size()];int selected=-1;
        for(int i=0;i<items.length;i++){
            ModelGateway.Model m=choices.get(i);items[i]=m.label();
            if(m.slug().equals(prefs.model()))selected=i;
        }
        choose(text(app.keyMode()?R.string.lens_choose_model:R.string.lens_chatgpt_models),items,selected,i->{
            if(choices!=app.models||!app.hasEndpointConsent(endpoint))return;
            selectModel(choices.get(i).slug());
        });
    }
    private void selectModel(String model){
        app.selectTranslationModel(model);
        app.message(text(prefs.enabled()?R.string.lens_translating:R.string.lens_model_selected));
    }
    private void editModel(){
        ApiEndpoint endpoint=app.endpoint();
        if(endpoint==null||!endpoint.provider().compatible||!app.hasEndpointConsent(endpoint))return;
        android.widget.EditText input=new android.widget.EditText(host);
        input.setSingleLine(true);
        input.setHint(R.string.compat_model_id);
        input.setText(prefs.model());
        AlertDialog editor=dialog().setTitle(R.string.compat_model_edit).setView(input)
            .setNegativeButton(R.string.lens_cancel,null).setPositiveButton(R.string.lens_done,null).show();
        editor.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            if(!app.hasEndpointConsent(endpoint)){editor.dismiss();return;}
            String model=input.getText().toString().trim();
            if(!endpoint.provider().acceptsModel(model)){input.setError(text(R.string.compat_model_invalid));return;}
            editor.dismiss();
            selectModel(model);
        });
    }
    private void testModel(){
        ApiEndpoint endpoint=app.endpoint();
        String model=prefs.model();
        String targetCode=prefs.target(),tone=prefs.style();
        if(!app.canTestTranslation(endpoint,model))return;
        dialog().setTitle(R.string.compat_test).setMessage(text(R.string.compat_test_notice,endpoint.base(),model))
            .setNegativeButton(R.string.lens_cancel,null).setPositiveButton(R.string.compat_test,(d,i)->{
                if(model.equals(prefs.model())&&targetCode.equals(prefs.target())&&tone.equals(prefs.style()))
                    app.testTranslation(endpoint);
            }).show();
    }
    private void toggle(){
        if(prefs.enabled()){app.stop();app.message(text(R.string.lens_automatic_stopped));return;}
        if(app.localMode()){if(!app.local.ready())return;}
        else if(AccountProtection.held(app.translator.protection.status())){
            app.error(text(protectionMessage(app.translator.protection.status())));return;
        }
        else if(app.automaticPauseMessage()!=0)return;
        else if(!app.hasModel(prefs.model())){pickModel();return;}
        if(!prefs.flag("captions",true)&&!prefs.flag("comments",true)&&!prefs.flag("chat",true)){
            Toast.makeText(host,text(R.string.lens_select_items),Toast.LENGTH_SHORT).show();return;
        }
        app.lastError="";app.quota=false;
        prefs.setEnabled(true);app.invalidate(false);app.message(text(R.string.lens_translating));
    }
    private static void show(View view,boolean visible){view.setVisibility(visible?View.VISIBLE:View.GONE);}
    Runnable releaseAutoUi;
    void updateRelease(){if(releaseAutoUi!=null)releaseAutoUi.run();}
    void update(){
        updateRelease();
        refreshProtection();
        speechSettings.update();
        boolean pending=app.auth.pending();
        boolean signingOut=app.auth.signingOut();
        JSONObject a=null;boolean saved=false;
        try{a=app.credentials.active();saved=app.credentials.accounts().length()>0;}
        catch(Exception e){status.setText(text(R.string.lens_credentials_unavailable));}
        ApiEndpoint endpoint=app.endpoint();
        ApiProvider provider=endpoint==null?null:endpoint.provider();
        boolean consent=!signingOut&&app.hasEndpointConsent(endpoint),keyMode=endpoint!=null;
        boolean linked=a!=null&&a.has("access_token"),ready=consent&&LensApplication.usable(a);
        String uid=consent&&keyMode?endpoint.scope():consent&&linked?a.optString("id"):"";
        if(!uid.equals(activeId)){activeId=uid;if(ready||(consent&&keyMode))app.refreshModels(false);}
        account.setText(pending?text(R.string.lens_signing_in):linked?label(a):text(R.string.lens_translate_chatgpt));
        String privacy=text(R.string.lens_privacy_summary);
        description.setText(ready?text(R.string.lens_using_plan,privacy):linked&&!consent
            ?text(R.string.lens_sharing_stopped):privacy);
        connect.setEnabled(!pending&&!signingOut);
        show(connect,!pending&&!signingOut&&!linked);show(other,!pending&&!signingOut&&saved);
        show(resumeConsent,!pending&&!signingOut&&linked&&!consent);
        show(cancel,pending);show(retry,app.auth.awaitingCompletion());
        retry.setEnabled(!app.auth.completing());retry.setText(app.auth.completing()?text(R.string.lens_connecting):text(R.string.lens_retry_connection));
        show(usage,linked||app.quota);
        show(chooseModel,ready&&!pending);show(models,ready&&!pending);
        models.setEnabled(!app.loading);models.setText(app.loading?text(R.string.lens_loading_models):text(R.string.lens_refresh_models));
        String current=prefs.model();
        boolean compatible=consent&&keyMode&&provider.compatible;
        boolean apiTest=consent&&keyMode;
        show(manualModel,compatible&&!pending);
        show(testModel,apiTest&&!pending);
        testModel.setText(text(app.testing?R.string.compat_test_wait:R.string.compat_test));
        testModel.setEnabled(apiTest&&!app.testing&&app.canTestTranslation(endpoint,current));
        Translator.Sample sample=app.translationSample;
        show(testResult,apiTest&&!pending&&(sample!=null||app.translationTestFailed));
        testResult.setText(sample!=null?text(R.string.compat_test_result,
            LanguageRules.LABELS[LanguageRules.index(sample.target())],sample.source(),sample.response())
            :app.translationTestError!=0?text(app.translationTestError):"");
        for(ModelGateway.Model m:app.models)if(m.slug().equals(current)){current=m.label();break;}
        chooseModel.setText(current.isEmpty()?text(R.string.lens_choose_model):text(R.string.lens_model_title,current));
        toggle.setText(prefs.enabled()?text(R.string.lens_automatic_off):text(R.string.lens_automatic_on));
        int automaticPause=keyMode&&consent&&!app.localMode()?app.automaticPauseMessage():0;
        boolean canToggle=!pending&&(prefs.enabled()||
            (automaticPause==0&&(ready||(keyMode&&consent))&&!current.isEmpty()));
        toggle.setEnabled(canToggle);
        toggle.setAlpha(canToggle?1f:.45f);
        status.setTextColor(app.lastError.isEmpty()&&automaticPause==0?muted:accent);
        String notice=automaticPause!=0?text(automaticPause):app.lastError.isEmpty()?app.status:app.lastError;
        show(status,!notice.isEmpty());status.setText(statusText(notice));
        stats.setText(text(R.string.lens_usage_summary,app.translator.calls.get(),app.translator.lines.get()));
        show(stats,ready&&app.translator.calls.get()>0);
        String tone=switch(prefs.style()){case "literal"->text(R.string.lens_literal);case "community"->text(R.string.lens_community);default->text(R.string.lens_natural);};
        target.setText(text(R.string.lens_target_label,prefs.targetSetting().isEmpty()?targetHome():LanguageRules.LABELS[LanguageRules.index(prefs.target())]));
        displayOrder.setText(text(R.string.lens_display_order)+"\n"+text(
            prefs.flag(Preferences.ORIGINAL_FIRST,false)?R.string.lens_original_first:R.string.lens_translation_first));
        boolean showOriginal=prefs.flag("dual",true);
        displayOrder.setEnabled(showOriginal);displayOrder.setAlpha(showOriginal?1f:.45f);
        style.setText(text(R.string.lens_style_title,tone));
        rpm.setText(text(R.string.lens_rpm_title,prefs.number("rpm",12)));
        show(effort,ready&&LanguageRules.efforts(prefs.model()).length>1);
        effort.setText(text(R.string.lens_effort_title,effortName(prefs.reasoning())));
        if(keyMode){
            account.setText(DistributionSettings.label(this,provider));
            description.setText(text(R.string.compat_destination,endpoint.base())+"\n"+DistributionSettings.cost(this,provider));
            for(View view:new View[]{connect,other,cancel,retry,usage})show(view,false);
            resumeConsent.setOnClickListener(v->DistributionSettings.resume(this,endpoint));
            show(resumeConsent,!consent&&!pending&&!signingOut);
            show(chooseModel,consent&&!pending&&(!compatible||!app.models.isEmpty()||!current.isEmpty()));
            show(models,consent&&!pending);
            ModelGateway.Usage session=app.api.usage(endpoint);
            String tokens=session.reports()==0?text(R.string.api_tokens_unavailable):
                text(R.string.api_tokens_reported,session.tokens(),session.reports());
            stats.setText(text(R.string.api_usage_summary,session.requests(),tokens));
            show(stats,consent);
            show(effort,provider==ApiProvider.OPENAI&&consent&&LanguageRules.efforts(prefs.model()).length>1);
        }
        if(app.localMode()){
            for(View view:new View[]{connect,other,cancel,retry,usage,resumeConsent,chooseModel,models,effort})show(view,false);
            account.setText(text(R.string.local_lab_models));
            boolean available=app.local.ready();
            description.setText(text(available?R.string.local_lab_ready:app.local.isFailed()?R.string.local_lab_failed:R.string.local_lab_missing));
            toggle.setEnabled(available||prefs.enabled());
            toggle.setAlpha(toggle.isEnabled()?1f:.45f);
            stats.setText(text(R.string.lens_usage_summary,app.translator.calls.get(),app.translator.lines.get()));
            show(stats,app.translator.calls.get()>0);
            localModels.refresh();
        }
    }

    private String statusText(String notice){
        if(prefs.uiLanguage().equals("ko")||notice.codePoints().noneMatch(c->
            Character.UnicodeScript.of(c)==Character.UnicodeScript.HANGUL))return notice;

        // Older connection helpers report Korean display messages. Keep their
        // actionable categories in the localized settings surface.
        String first=notice.split("\n",2)[0];
        if(first.startsWith("사용량 또는 요청 한도"))return text(R.string.lens_rate_limited);
        if(first.startsWith("연결되었습니다")||first.startsWith("현재 계정에서 사용할 모델"))return text(R.string.lens_choose_model);
        if(first.startsWith("사용 가능한 모델이"))return text(R.string.lens_no_models);
        if(first.startsWith("모델이 일부 글의 번역을 거부"))return text(R.string.lens_model_refused);
        if(first.startsWith("선택한 모델 또는 요청 설정"))return text(R.string.lens_model_request_unsupported);
        if(first.startsWith("브라우저에서 로그인한 뒤")||first.startsWith("로그인 응답을 받았습니다"))
            return text(R.string.lens_browser_resume);
        if(first.startsWith("ChatGPT 계정 연결을 마무리"))return text(R.string.lens_connecting);
        if(first.startsWith("로그아웃했습니다"))return text(R.string.lens_signed_out);
        if(first.startsWith("로컬 로그아웃 완료"))return text(R.string.lens_signed_out_locally);
        if(first.startsWith("로그인용 브라우저"))return text(R.string.lens_browser_unavailable);
        if(first.startsWith("로그인 시간")||first.startsWith("로그인 대기")||first.startsWith("로그인 응답이 만료")
            ||first.startsWith("계정 연결을 갱신")||first.startsWith("ChatGPT 요금제 사용 권한"))
            return text(app.keyMode()?R.string.lens_api_auth_failed:R.string.lens_retry_sign_in);
        if(first.startsWith("번역")||first.startsWith("선택한 출력 언어"))
            return text(R.string.lens_translation_failed);
        return text(R.string.lens_connection_failed);
    }
}

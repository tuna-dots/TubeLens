// SPDX-License-Identifier: GPL-3.0-only
package kr.tubelens.player;

import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.Switch;
import android.widget.TextView;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

final class SpeechSettings {
    private static final String MODE = "speechMode";
    private static final String MODEL = "speechModel";
    private static final String TEXT_MODEL = "speechTextModel";
    private static final String PREFER_CREATOR = "speechPreferCreator";
    private static final String UNCOMPRESSED_AUDIO = "speechUncompressedAudio";
    private static final String DELAY_VIDEO = "speechDelayVideo";
    private static final String DELAY_CHAT = "speechDelayChat";

    private static final String TRANSCRIBE = "gpt-transcribe";
    private static final String ASTRA = "gpt-6.3-astra";
    private static final String MINI = "gpt-4.1-mini";
    private static final String ACTIVE = "active";
    private static final String GEMINI_FLASH = SpeechApi.GEMINI_FLASH;
    private static final String GEMINI_LITE = SpeechApi.GEMINI_LITE;
    private static final String GEMINI_PRO = SpeechApi.GEMINI_PRO;
    private static final List<String> TEXT_MODELS = List.of(ACTIVE, MINI, ASTRA);

    private enum Mode {
        REALTIME("realtime", R.string.speech_realtime, TRANSCRIBE, MINI),
        BALANCED("balanced", R.string.speech_balanced, TRANSCRIBE, ACTIVE),
        QUALITY("quality", R.string.speech_quality, ASTRA, ASTRA),
        CUSTOM("custom", R.string.speech_custom, "", "");

        final String key;
        final int label;
        final String model;
        final String textModel;

        Mode(String key, int label, String model, String textModel) {
            this.key = key;
            this.label = label;
            this.model = model;
            this.textModel = textModel;
        }
    }

    private record Plan(Mode mode, String model, String textModel) {}

    private final AppSettings ui;
    private final Preferences prefs;
    private final Button modeButton;
    private final Button modelButton;
    private final Button textModelButton;
    private final TextView connectionNotice;
    private final TextView protectionStatus;
    private final TextView protectionReview;
    private final Button protectionResume;
    private final Switch uncompressedAudio;
    private final Switch delayVideo;
    private final Switch delayChat;

    SpeechSettings(AppSettings ui, LinearLayout parent) {
        this.ui = ui;
        prefs = ui.prefs;
        LinearLayout card = ui.section(parent, ui.text(R.string.speech_settings));
        connectionNotice = ui.label(card, ui.text(R.string.speech_connect_provider), 14, ui.muted);
        protectionStatus = ui.label(card, "", 14, ui.muted);
        protectionStatus.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        protectionReview = ui.label(card, ui.text(R.string.lens_protection_review), 14, ui.muted);
        protectionResume = ui.button(card, ui.text(R.string.lens_protection_resume), false, () -> {
            AccountProtection.ApiAccount account = blockedAccount(plan(ui.app));
            if (account != null) ui.app.translator.protection.resume(account);
            update();
        });
        modeButton = ui.button(card, "", false, this::pickMode);
        modelButton = ui.button(card, "", false, this::pickSpeechModel);
        textModelButton = ui.button(card, "", false, this::pickTextModel);
        uncompressedAudio = option(card, R.string.speech_uncompressed_audio, UNCOMPRESSED_AUDIO, false);
        uncompressedAudio.setVisibility(View.GONE);
        option(card, R.string.speech_prefer_creator, PREFER_CREATOR, true);
        ui.label(card, ui.text(R.string.speech_prefer_creator_hint), 14, ui.muted);
        delayVideo = option(card, R.string.speech_delay_video, DELAY_VIDEO, false);
        delayChat = option(card, R.string.speech_delay_chat, DELAY_CHAT, false);
    }

    static boolean delayEnabled(LensApplication app) {
        return app.prefs.flag(DELAY_VIDEO, false);
    }

    static JSONObject read(LensApplication app) {
        Preferences prefs = app.prefs;
        Plan plan = plan(app);
        boolean delayVideo = delayEnabled(app);
        try {
            return new JSONObject()
                .put("model", plan.model())
                .put("textModel", plan.textModel())
                .put("uncompressedAudio", plan.mode() == Mode.QUALITY && prefs.flag(UNCOMPRESSED_AUDIO, false))
                .put("preferCreator", prefs.flag(PREFER_CREATOR, true))
                .put("delayVideo", delayVideo)
                .put("delayChat", delayVideo && prefs.flag(DELAY_CHAT, false))
                .put("mode", plan.mode().key);
        } catch (JSONException impossible) {
            throw new AssertionError(impossible);
        }
    }

    private static Plan plan(LensApplication app) {
        Preferences prefs = app.prefs;
        Mode defaultMode = Mode.BALANCED;
        String key = prefs.text(MODE, defaultMode.key);
        Mode mode = defaultMode;
        for (Mode candidate : Mode.values()) {
            if (candidate.key.equals(key)) {
                mode = candidate;
                break;
            }
        }
        return mode == Mode.CUSTOM
            ? customPlan(prefs, new Plan(Mode.CUSTOM, "", ""))
            : preset(app, mode);
    }

    // Prefer an explicitly active voice provider. High quality keeps Astra first
    // when there is a separate OpenAI key for audio. A preset is never a retry list.
    private static Plan preset(LensApplication app, Mode mode) {
        boolean openAI = SpeechApi.available(app, ApiProvider.OPENAI);
        if (openAI && mode == Mode.QUALITY) return new Plan(mode, ASTRA, ASTRA);
        ApiProvider active = app.provider();
        boolean textReady = app.manualReady();
        if (active != null && !app.localMode() && !SpeechApi.speechModels(active).isEmpty()
                && SpeechApi.available(app, active)) {
            String text = ACTIVE;
            if (!textReady && openAI) text = MINI;
            else if (!textReady && SpeechApi.available(app, ApiProvider.GEMINI)) text = GEMINI_FLASH;
            return new Plan(mode, preferredModel(active, mode), text);
        }
        if (openAI) return new Plan(mode, mode.model, mode == Mode.BALANCED && !textReady ? MINI : mode.textModel);
        if (SpeechApi.available(app, ApiProvider.GEMINI)) {
            String model = mode == Mode.REALTIME ? GEMINI_LITE : mode == Mode.QUALITY ? GEMINI_PRO : GEMINI_FLASH;
            String preferred = active == ApiProvider.GEMINI ? app.prefs.model() : "";
            if (mode == Mode.BALANCED && SpeechApi.geminiModel(preferred)) model = preferred;
            boolean useActive = textReady && (mode == Mode.BALANCED ||
                mode == Mode.QUALITY && !app.localMode() && ASTRA.equals(app.prefs.model()));
            return new Plan(mode, model, useActive ? ACTIVE : model);
        }
        for (ApiProvider provider : ApiProvider.values()) {
            if (!SpeechApi.speechModels(provider).isEmpty() && SpeechApi.available(app, provider)) {
                return new Plan(mode, preferredModel(provider, mode), ACTIVE);
            }
        }
        return new Plan(mode, mode.model, mode.textModel);
    }

    private static String preferredModel(ApiProvider provider, Mode mode) {
        List<String> options = SpeechApi.speechModels(provider);
        if (mode == Mode.QUALITY && provider == ApiProvider.QWEN) return "qwen-audio-3.1-asr-flash";
        if (mode == Mode.QUALITY && (provider == ApiProvider.GROQ || provider == ApiProvider.OPENROUTER)) {
            for (String model : options) if (model.endsWith("whisper-large-v3")) return model;
        }
        return options.get(0);
    }

    private static Plan customPlan(Preferences prefs, Plan fallback) {
        String model = prefs.text(MODEL, fallback.model());
        String textModel = prefs.text(TEXT_MODEL, fallback.textModel());
        return new Plan(Mode.CUSTOM, model, textModel);
    }

    private void save(Plan plan) {
        var edit = prefs.store.edit().putString(MODE, plan.mode().key);
        if (plan.mode() == Mode.CUSTOM) edit.putString(MODEL, plan.model()).putString(TEXT_MODEL, plan.textModel());
        edit.apply();
        ui.app.changed();
    }

    private Switch option(LinearLayout parent, int title, String key, boolean fallback) {
        Switch control = ui.switchControl(parent, ui.text(title));
        control.setChecked(prefs.flag(key, fallback));
        control.setOnCheckedChangeListener((view, checked) -> {
            prefs.putFlag(key, checked);
            update();
            ui.app.changed();
        });
        return control;
    }

    private void pickMode() {
        Mode[] modes = Mode.values();
        Plan current = plan(ui.app);
        String[] labels = Arrays.stream(modes).map(mode -> ui.text(mode.label)).toArray(String[]::new);
        ui.choose(ui.text(R.string.speech_mode), labels, current.mode().ordinal(), index -> {
            Mode mode = modes[index];
            if (mode == current.mode()) return;
            save(mode == Mode.CUSTOM
                ? customPlan(prefs, current)
                : preset(ui.app, mode));
        });
    }

    private static List<String> modelOptions(LensApplication app, boolean speech, String selected) {
        ArrayList<String> options = new ArrayList<>();
        if (!speech && app.manualReady()) options.add(ACTIVE);
        if (SpeechApi.available(app, ApiProvider.OPENAI)) {
            options.add(speech ? TRANSCRIBE : MINI);
            options.add(ASTRA);
        }
        if (speech) {
            for (ApiProvider provider : ApiProvider.values()) {
                List<String> supported = SpeechApi.speechModels(provider);
                if (!supported.isEmpty() && SpeechApi.available(app, provider)) options.addAll(supported);
            }
        }
        if (SpeechApi.available(app, ApiProvider.GEMINI)) {
            options.add(GEMINI_FLASH);
            options.add(GEMINI_LITE);
            options.add(GEMINI_PRO);
            // If the current Gemini model is known to accept audio, expose that exact ID too.
            String current = app.provider() == ApiProvider.GEMINI ? app.prefs.model() : "";
            if (SpeechApi.geminiModel(current) && !options.contains(current)) options.add(current);
        }
        // A saved Gemini choice can remain available even after switching the active text provider.
        if (!options.contains(selected) && (speech ? recognitionReady(app, selected) : translationReady(app, selected)))
            options.add(selected);
        return options;
    }

    private void pickSpeechModel() {
        Plan current = plan(ui.app);
        List<String> options = modelOptions(ui.app, true, current.model());
        if (options.isEmpty()) return;
        String[] labels = options.stream().map(this::modelLabel).toArray(String[]::new);
        ui.choose(ui.text(R.string.speech_recognition_model), labels, options.indexOf(current.model()), index -> {
            String model = options.get(index);
            if (!model.equals(current.model()) && recognitionReady(ui.app, model)) save(new Plan(Mode.CUSTOM, model, current.textModel()));
        });
    }

    private String modelLabel(String model) {
        return ACTIVE.equals(model) ? ui.text(R.string.speech_active_model)
            : ui.text(R.string.speech_choice, SpeechApi.provider(model).label, model);
    }

    private void pickTextModel() {
        Plan current = plan(ui.app);
        List<String> options = modelOptions(ui.app, false, current.textModel());
        if (options.isEmpty()) return;
        String[] labels = options.stream().map(this::modelLabel).toArray(String[]::new);
        ui.choose(ui.text(R.string.speech_translation_model), labels, options.indexOf(current.textModel()), index -> {
            String model = options.get(index);
            if (!model.equals(current.textModel()) && translationReady(ui.app, model)) save(new Plan(Mode.CUSTOM, current.model(), model));
        });
    }

    static boolean recognitionReady(LensApplication app, String model) {
        return SpeechApi.speechModel(model) && SpeechApi.available(app, SpeechApi.provider(model));
    }

    private static boolean translationReady(LensApplication app, String model) {
        if (ACTIVE.equals(model)) return app.manualReady();
        return model != null && (TEXT_MODELS.contains(model) || SpeechApi.geminiModel(model))
            && SpeechApi.available(app, SpeechApi.provider(model));
    }

    static boolean ready(LensApplication app, String model, String textModel) {
        return recognitionReady(app, model) && translationReady(app, textModel);
    }

    private AccountProtection.ApiAccount blockedAccount(Plan plan) {
        ApiProvider recognition = SpeechApi.provider(plan.model());
        ApiProvider translation = ACTIVE.equals(plan.textModel()) ? recognition : SpeechApi.provider(plan.textModel());
        for (ApiProvider provider : recognition == translation ? List.of(recognition) : List.of(recognition, translation)) {
            if (SpeechApi.isActiveAccount(ui.app, provider)) continue;
            AccountProtection.ApiAccount account = SpeechApi.account(ui.app, provider);
            if (account != null && !"normal".equals(ui.app.translator.protection.status(account))) return account;
        }
        return null;
    }

    void update() {
        Plan plan = plan(ui.app);
        modeButton.setText(choice(R.string.speech_mode, ui.text(plan.mode().label)));
        boolean recognition = recognitionReady(ui.app, plan.model());
        boolean translation = translationReady(ui.app, plan.textModel());
        String unavailable = ui.text(R.string.speech_unavailable);
        modelButton.setText(choice(R.string.speech_recognition_model, recognition ? modelLabel(plan.model()) : unavailable));
        textModelButton.setText(choice(R.string.speech_translation_model, translation ? modelLabel(plan.textModel()) : unavailable));
        modelButton.setEnabled(!modelOptions(ui.app, true, plan.model()).isEmpty());
        textModelButton.setEnabled(!modelOptions(ui.app, false, plan.textModel()).isEmpty());
        boolean supportsCompression = recognition && SpeechApi.speechModels(SpeechApi.provider(plan.model())).isEmpty();
        uncompressedAudio.setVisibility(plan.mode() == Mode.QUALITY && supportsCompression ? View.VISIBLE : View.GONE);
        int setup = !recognition ? R.string.speech_connect_provider : R.string.speech_need_text;
        connectionNotice.setText(ui.text(setup));
        connectionNotice.setVisibility(recognition && translation ? View.GONE : View.VISIBLE);
        AccountProtection.ApiAccount account = blockedAccount(plan);
        String code = account == null ? "normal" : ui.app.translator.protection.status(account);
        protectionStatus.setVisibility("normal".equals(code) ? View.GONE : View.VISIBLE);
        if (account != null) protectionStatus.setText(ui.text(R.string.speech_choice, account.provider().label,
            ui.text(AppSettings.protectionMessage(code))));
        int held = AccountProtection.held(code) ? View.VISIBLE : View.GONE;
        protectionReview.setVisibility(held);
        protectionResume.setVisibility(held);
        delayChat.setEnabled(delayVideo.isChecked());
    }

    private String choice(int title, String value) {
        return ui.text(R.string.speech_choice, ui.text(title), value);
    }
}

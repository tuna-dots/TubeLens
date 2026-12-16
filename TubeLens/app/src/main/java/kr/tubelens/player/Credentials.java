package kr.tubelens.player;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.List;
import java.util.UUID;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import org.json.*;

/** All registrations are encrypted together, using an app-specific Android Keystore key. */
public final class Credentials {
    private static final String ALIAS="tubelens_login_v1";
    private final AtomicFile file;
    private JSONObject value;
    private volatile int apiRevision;
    public Credentials(Context context){file=new AtomicFile(new File(context.getNoBackupFilesDir(),"accounts.enc"));}
    private javax.crypto.SecretKey key() throws Exception{
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        if(!ks.containsAlias(ALIAS)){KeyGenerator g=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");g.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());g.generateKey();}
        return (javax.crypto.SecretKey)ks.getKey(ALIAS,null);
    }
    public synchronized JSONObject state() throws Exception{
        if(value!=null)return value;
        if(!file.getBaseFile().exists()){value=new JSONObject().put("host","urn:uuid:"+UUID.randomUUID()).put("accounts",new JSONArray()).put("active","");save();return value;}
        byte[] blob=file.readFully();if(blob.length<29)throw new IOException("계정 저장 파일을 읽을 수 없습니다.");
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,java.util.Arrays.copyOf(blob,12)));
        value=new JSONObject(new String(cipher.doFinal(java.util.Arrays.copyOfRange(blob,12,blob.length)),StandardCharsets.UTF_8));return value;
    }
    public synchronized void save() throws Exception{
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,key());byte[] ciphertext=cipher.doFinal(value.toString().getBytes(StandardCharsets.UTF_8));
        FileOutputStream stream=null;try{stream=file.startWrite();stream.write(cipher.getIV());stream.write(ciphertext);file.finishWrite(stream);}catch(Exception e){if(stream!=null)file.failWrite(stream);throw e;}
    }
    public synchronized JSONArray accounts() throws Exception{return new JSONArray(state().getJSONArray("accounts").toString());}
    synchronized ApiEndpoint apiEndpoint() throws Exception {
        return ApiCredentials.active(state());
    }
    synchronized List<ApiEndpoint> savedApiEndpoints() throws Exception {
        return ApiCredentials.saved(state());
    }
    synchronized String apiKey(ApiEndpoint expected) throws Exception {
        if (expected == null || !expected.equals(apiEndpoint())) throw new TranslationCancelled();
        return ApiCredentials.key(state(), expected);
    }
    synchronized String savedApiKey(ApiEndpoint endpoint) throws Exception {
        return ApiCredentials.key(state(), endpoint);
    }
    synchronized void setApiConnection(ApiEndpoint endpoint, String key, boolean erase) throws Exception {
        JSONObject old = state();
        saveApiState(old, ApiCredentials.change(old, endpoint, key, erase));
    }
    synchronized void removeInactiveApiConnection(ApiEndpoint endpoint) throws Exception {
        JSONObject old = state();
        saveApiState(old, ApiCredentials.removeInactive(old, endpoint));
    }
    int apiRevision() { return apiRevision; }
    private void saveApiState(JSONObject old, JSONObject next) throws Exception {
        value = next;
        try {
            save();
            apiRevision++;
        } catch (Exception e) {
            value = old;
            throw e;
        }
    }
    public synchronized JSONObject active() throws Exception{return account(state().optString("active"));}
    public synchronized JSONObject account(String id) throws Exception{JSONArray list=state().getJSONArray("accounts");for(int i=0;i<list.length();i++)if(id.equals(list.getJSONObject(i).optString("id")))return list.getJSONObject(i);return null;}
    public synchronized void activate(String id) throws Exception{if(account(id)==null)throw new IOException("계정을 찾을 수 없습니다.");state().put("active",id);save();}
    public synchronized void put(JSONObject account) throws Exception{JSONArray list=state().getJSONArray("accounts");int found=-1;for(int i=0;i<list.length();i++)if(list.getJSONObject(i).getString("id").equals(account.getString("id")))found=i;if(found>=0)list.put(found,account);else list.put(account);state().put("active",account.getString("id"));state().remove("pending");save();}
    public synchronized void savePending(String id) throws Exception {state().put("pending",id);save();}
    public synchronized void clearTokens(String id) throws Exception{JSONObject a=account(id);if(a==null)return;for(String k:new String[]{"access_token","refresh_token","id_token","scope"})a.remove(k);if(id.equals(state().optString("active")))state().put("active","");save();}
}

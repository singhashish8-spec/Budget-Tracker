package com.budgettracker.app;

import android.content.*;
import android.provider.Settings;
import android.security.keystore.*;
import android.util.Base64;
import org.json.*;
import java.security.*;
import java.util.*;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;

// Single-process serialization for system callbacks and Capacitor calls.
// XML backup allowlists exclude all SharedPreferences.
final class CaptureStore {
    static final ExecutorService IO = Executors.newSingleThreadExecutor();
    static volatile boolean connected;
    private static final String KEY = "bt.capture.v2";
    private final SharedPreferences prefs;
    final Set<String> sources;
    final boolean granted;
    final JSONArray queue = new JSONArray();
    int dropped;
    boolean decided;
    final JSONArray history;
    final JSONObject last;
    void record(String action,String source) throws Exception {
        history.put(new JSONObject().put("at",System.currentTimeMillis()).put("action",action).put("source",source));
        while(history.length()>100) history.remove(0);
    }
    static boolean granted(Context context) {
        String raw = Settings.Secure.getString(context.getContentResolver(), "enabled_notification_listeners");
        ComponentName ours = new ComponentName(context, BankNotificationListenerService.class);
        if (raw != null) for (String s : raw.split(":"))
            if (ours.equals(ComponentName.unflattenFromString(s))) return true;
        return false;
    }
    CaptureStore(Context context) throws Exception {
        prefs = context.getSharedPreferences("bt_notification_capture", Context.MODE_PRIVATE);
        granted = granted(context);
        history=new JSONArray(prefs.getString("history","[]"));
        last=new JSONObject(prefs.getString("last","{}"));
        decided=prefs.getBoolean("consentV4",false);
        sources=new HashSet<>();
        if(decided) sources.addAll(prefs.getStringSet("chosenV4",Collections.emptySet()));
        boolean observed=!prefs.contains("grantObserved") || prefs.getBoolean("grantObserved",false)!=granted;
        if(observed) record(granted?"Access observed on":"Access observed off","Android");
        if(!granted && !sources.isEmpty()) {
            for(String source:sources) record("Disconnected",source);
            sources.clear();
            decided=false;
        }
        dropped = prefs.getInt("dropped",0);
        JSONArray rows = new JSONArray(prefs.getString("v2","[]"));
        for (int i=0; i<rows.length(); i++) {
            JSONObject row = rows.getJSONObject(i);
            if (!CapturePolicy.active(row.getLong("postedAt"),System.currentTimeMillis())) dropped++;
            else queue.put(row);
        }
        if (observed || rows.length()!=queue.length() || prefs.contains("sources")) save();
    }
    void save() throws Exception {
        if (!prefs.edit().remove("sources").putStringSet("chosenV4",new HashSet<>(sources))
                .putBoolean("consentV4",decided).putBoolean("grantObserved",granted)
                .putString("history",history.toString()).putString("last",last.toString()).putString("v2",queue.toString())
                .putInt("dropped",dropped).commit()) throw new java.io.IOException();
    }
    void select(Set<String> selected) throws Exception {
        if (!CapturePolicy.available().containsAll(selected) || (!granted && !selected.isEmpty()))
            throw new IllegalArgumentException();
        for(String source:sources) if(!selected.contains(source)) record("Disconnected",source);
        for(String source:selected) if(!sources.contains(source)) record("Allowed",source);
        if(selected.isEmpty()) record("Capture off","All sources");
        decided=true;
        sources.clear();
        sources.addAll(selected);
        save();
    }
    void forget(String source) throws Exception {
        if(!CapturePolicy.available().contains(source)) throw new IllegalArgumentException();
        sources.remove(source);
        last.remove(source);
        record("Disconnected and cleared",source);
        for (int i=queue.length()-1;i>=0;i--)
            if (source.equals(sourceOf(queue.getJSONObject(i)))) queue.remove(i);
        save();
    }
    static void eraseKey() throws Exception {
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if(ks.containsAlias(KEY))ks.deleteEntry(KEY);
    }
    private SecretKey key(boolean create) throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(KEY)) return (SecretKey)ks.getKey(KEY,null);
        if (!create || queue.length()>0) throw new InvalidKeyException();
        KeyGenerator gen = KeyGenerator.getInstance("AES","AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(KEY,KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return gen.generateKey();
    }
    private String sourceOf(JSONObject row) throws Exception{
        return row.optString("channel",CapturePolicy.SOURCES.get(row.getString("package")));
    }
    private byte[] aad(JSONObject row) throws Exception {
        return (row.getString("id")+"|"+row.getString("package")+"|"+row.getLong("postedAt")+(row.has("channel")?"|"+row.getString("channel"):"")).getBytes("UTF-8");
    }
    void append(String pkg,long time,String identity,String title,String body) throws Exception {
        if (!CapturePolicy.allowed(pkg,sources) || !CapturePolicy.active(time,System.currentTimeMillis())
            || !CapturePolicy.accepts(pkg,title+" "+body)) return;
        String channel=CapturePolicy.source(pkg,title+" "+body);
        if(!sources.contains(channel))return;
        String id = UUID.nameUUIDFromBytes((pkg+"|"+identity+"|"+time).getBytes("UTF-8")).toString();
        for (int i=0;i<queue.length();i++) if (id.equals(queue.getJSONObject(i).getString("id"))) return;
        JSONObject row = new JSONObject().put("package",pkg).put("postedAt",time).put("id",id).put("channel",channel);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,key(true));
        cipher.updateAAD(aad(row));
        byte[] bytes = new JSONObject().put("title",title).put("text",body).toString().getBytes("UTF-8");
        row.put("iv",Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP));
        row.put("data",Base64.encodeToString(cipher.doFinal(bytes),Base64.NO_WRAP));
        if (queue.length()>=CapturePolicy.LIMIT) { queue.remove(0); dropped++; }
        queue.put(row);
        last.put(channel,System.currentTimeMillis());
        save();
    }
    JSONArray read() throws Exception {
        JSONArray result = new JSONArray();
        if (queue.length()==0) return result;
        SecretKey secret = null;
        for (int i=0;i<queue.length();i++) {
            JSONObject row = queue.getJSONObject(i);
            if(!sources.contains(sourceOf(row))) continue;
            if(secret==null) secret=key(false);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE,secret,new GCMParameterSpec(128,Base64.decode(row.getString("iv"),0)));
            cipher.updateAAD(aad(row));
            JSONObject item = new JSONObject(new String(cipher.doFinal(Base64.decode(row.getString("data"),0)),"UTF-8"));
            result.put(item.put("channel",sourceOf(row)).put("eventId",row.getString("id")).put("package",row.getString("package"))
                .put("postedAt",row.getLong("postedAt")));
        }
        return result;
    }
    void ack(Set<String> ids) throws Exception {
        for (int i=queue.length()-1;i>=0;i--)
            if (ids.contains(queue.getJSONObject(i).getString("id"))) queue.remove(i);
        save();
    }
}

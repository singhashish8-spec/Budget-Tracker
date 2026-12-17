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
        sources = new HashSet<>(prefs.getStringSet("sources", Collections.emptySet()));
        if (!granted) sources.clear();
        dropped = prefs.getInt("dropped",0);
        JSONArray rows = new JSONArray(prefs.getString("v2","[]"));
        for (int i=0; i<rows.length(); i++) {
            JSONObject row = rows.getJSONObject(i);
            if (!CapturePolicy.active(row.getLong("postedAt"),System.currentTimeMillis())) dropped++;
            else if (CapturePolicy.allowed(row.getString("package"),sources)) queue.put(row);
        }
        if (rows.length()!=queue.length() || !granted) save();
    }
    void save() throws Exception {
        if (!prefs.edit().putStringSet("sources",new HashSet<>(sources)).putString("v2",queue.toString())
                .putInt("dropped",dropped).commit()) throw new java.io.IOException();
    }
    void select(Set<String> selected) throws Exception {
        if (!CapturePolicy.SOURCES.values().containsAll(selected) || (!granted && !selected.isEmpty()))
            throw new IllegalArgumentException();
        sources.clear();
        sources.addAll(selected);
        for (int i=queue.length()-1;i>=0;i--)
            if (!CapturePolicy.allowed(queue.getJSONObject(i).getString("package"),sources)) queue.remove(i);
        save();
    }
    private SecretKey key(boolean create) throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(KEY)) return (SecretKey)ks.getKey(KEY,null);
        if (!create) throw new InvalidKeyException();
        KeyGenerator gen = KeyGenerator.getInstance("AES","AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(KEY,KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return gen.generateKey();
    }
    private byte[] aad(JSONObject row) throws Exception {
        return (row.getString("id")+"|"+row.getString("package")+"|"+row.getLong("postedAt")).getBytes("UTF-8");
    }
    void append(String pkg,long time,String identity,String title,String body) throws Exception {
        if (!CapturePolicy.allowed(pkg,sources) || !CapturePolicy.active(time,System.currentTimeMillis())
            || !CapturePolicy.accepts(pkg,title+" "+body)) return;
        String id = UUID.nameUUIDFromBytes((pkg+"|"+identity+"|"+time).getBytes("UTF-8")).toString();
        for (int i=0;i<queue.length();i++) if (id.equals(queue.getJSONObject(i).getString("id"))) return;
        JSONObject row = new JSONObject().put("package",pkg).put("postedAt",time).put("id",id);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,key(true));
        cipher.updateAAD(aad(row));
        byte[] bytes = new JSONObject().put("title",title).put("text",body).toString().getBytes("UTF-8");
        row.put("iv",Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP));
        row.put("data",Base64.encodeToString(cipher.doFinal(bytes),Base64.NO_WRAP));
        if (queue.length()>=CapturePolicy.LIMIT) { queue.remove(0); dropped++; }
        queue.put(row);
        save();
    }
    JSONArray read() throws Exception {
        JSONArray result = new JSONArray();
        if (queue.length()==0) return result;
        SecretKey secret = key(false);
        for (int i=0;i<queue.length();i++) {
            JSONObject row = queue.getJSONObject(i);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE,secret,new GCMParameterSpec(128,Base64.decode(row.getString("iv"),0)));
            cipher.updateAAD(aad(row));
            JSONObject item = new JSONObject(new String(cipher.doFinal(Base64.decode(row.getString("data"),0)),"UTF-8"));
            result.put(item.put("eventId",row.getString("id")).put("package",row.getString("package"))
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

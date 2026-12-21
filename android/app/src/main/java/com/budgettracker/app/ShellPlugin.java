package com.budgettracker.app;

import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.*;
import org.json.JSONArray;

@CapacitorPlugin(name="BudgetShell")
public class ShellPlugin extends Plugin {
    private Set<String> strings(PluginCall call,String name) throws Exception {
        JSArray values=call.getArray(name);
        if (values==null || values.length()>CapturePolicy.LIMIT) throw new IllegalArgumentException();
        Set<String> result=new HashSet<>();
        for(int i=0;i<values.length();i++) result.add(values.getString(i));
        return result;
    }
    private void run(PluginCall call,String action) {
        CaptureStore.IO.execute(()->{
            try {
                android.content.Context ctx=getContext();
                android.content.SharedPreferences prefs=ctx.getSharedPreferences("bt_notification_capture",0);
                if (action.equals("reset")) {
                    if (!prefs.edit().clear().commit()) throw new java.io.IOException();
                    CaptureStore.eraseKey();
                    BankNotificationListenerService.failed=false;
                    call.resolve();
                    return;
                }
                CaptureStore store=new CaptureStore(ctx);
                JSObject out=new JSObject();
                switch(action) {
                    case "select":
                        if(!Boolean.TRUE.equals(call.getBoolean("confirmed"))) throw new SecurityException();
                        store.select(strings(call,"sources")); break;
                    case "forget": store.forget(call.getString("source")); break;
                    case "ack": store.ack(strings(call,"ids")); break;
                    case "read":
                        if (!store.granted) throw new SecurityException();
                        out.put("items",store.read());
                        break;
                    case "reconnect":
                        if(!store.granted) throw new SecurityException();
                        if(!CaptureStore.connected) android.service.notification.NotificationListenerService.requestRebind(
                            new android.content.ComponentName(ctx,BankNotificationListenerService.class));
                        break;
                    case "status":
                        android.content.pm.PackageInfo info=ctx.getPackageManager().getPackageInfo(ctx.getPackageName(),0);
                        JSONArray installed=new JSONArray();
                        for(Map.Entry<String,String> entry:CapturePolicy.SOURCES.entrySet()) {
                            try {
                                if(ctx.getPackageManager().getApplicationInfo(entry.getKey(),0).enabled){
                                    installed.put(entry.getValue());
                                    if(CapturePolicy.AMAZON.equals(entry.getKey()))installed.put("Amazon").put("Amazon Prime");
                                }
                            } catch(android.content.pm.PackageManager.NameNotFoundException ignored) {}
                        }
                        out.put("installed",installed);
                        out.put("history",store.history);
                        out.put("last",store.last);
                        out.put("decided",store.decided);
                        out.put("bridge",2);
                        out.put("version",info.versionName);
                        out.put("code",info.versionCode);
                        out.put("sources",new JSONArray(store.sources));
                        out.put("available",new JSONArray(CapturePolicy.available()));
                        out.put("granted",store.granted);
                        out.put("connected",CaptureStore.connected);
                        out.put("failed",BankNotificationListenerService.failed);
                        out.put("pending",store.queue.length());
                        out.put("legacy",!"[]".equals(prefs.getString("items","[]")));
                        out.put("dropped",store.dropped);
                        break;
                }
                call.resolve(out);
            } catch(Exception e) {
                BankNotificationListenerService.failed=true;
                call.reject("Shell operation unavailable");
            }
        });
    }
    @PluginMethod public void reconnect(PluginCall c){ run(c,"reconnect"); }
    @PluginMethod public void getCapabilities(PluginCall c){ run(c,"status"); }
    @PluginMethod public void selectSources(PluginCall c){ run(c,"select"); }
    @PluginMethod public void forgetSource(PluginCall c){ run(c,"forget"); }
    @PluginMethod public void readBatch(PluginCall c){ run(c,"read"); }
    @PluginMethod public void acknowledge(PluginCall c){ run(c,"ack"); }
    @PluginMethod public void resetCapture(PluginCall c){ run(c,"reset"); }
}

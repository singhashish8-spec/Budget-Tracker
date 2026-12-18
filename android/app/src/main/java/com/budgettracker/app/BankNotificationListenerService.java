package com.budgettracker.app;

import android.app.Notification;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

public class BankNotificationListenerService extends NotificationListenerService {
    static volatile boolean failed;
    @Override public void onListenerConnected() { CaptureStore.connected=true; }
    @Override public void onListenerDisconnected() {
        CaptureStore.connected=false;
        CaptureStore.IO.execute(()->{
            try {
                CaptureStore store=new CaptureStore(this);
                if(store.granted&&!store.sources.isEmpty())requestRebind(
                    new android.content.ComponentName(this,BankNotificationListenerService.class));
            } catch (Exception e) { failed=true; }
        });
    }
    @Override public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn==null || !CapturePolicy.SOURCES.containsKey(sbn.getPackageName())) return;
        CaptureStore.IO.execute(()->{
            try {
                CaptureStore store = new CaptureStore(this);
                String pkg=sbn.getPackageName();
                if (!CapturePolicy.allowed(pkg,store.sources)) return;
                Notification n=sbn.getNotification();
                if (n==null || n.extras==null || (n.flags & Notification.FLAG_GROUP_SUMMARY)!=0) return;
                CharSequence title=n.extras.getCharSequence(Notification.EXTRA_TITLE,"");
                CharSequence body=n.extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
                if (body==null) body=n.extras.getCharSequence(Notification.EXTRA_TEXT,"");
                if (body.length()>0) store.append(pkg,sbn.getPostTime(),sbn.getKey(),title.toString(),body.toString());
            } catch (Exception e) { failed=true; }
        });
    }
}
